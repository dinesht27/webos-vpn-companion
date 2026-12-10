export interface QueryResult { rows: Record<string, unknown>[] }
export interface Client {
  query(sql: string, values?: unknown[]): Promise<QueryResult>;
  release(): void;
}
export interface Pool { connect(): Promise<Client> }
export type Action = 'connect' | 'disconnect';
export type State = 'disconnected' | 'connecting' | 'connected' | 'disconnecting' | 'degraded' | 'error';
export interface ObservationInput {
  revision: number; state: State; health: 'healthy' | 'degraded' | 'unavailable';
  probeOk: boolean; region: string | null; databaseVersion: string | null;
  databaseUpdatedAt: Date | null; observedAt: Date;
}
export interface AuditInput { operationId?: string; actorClass: string; eventType: string; outcome: string }
const token = /^[a-z0-9][a-z0-9_.-]{0,63}$/;

async function transaction<T>(pool: Pool, action: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
    throw error;
  } finally { client.release(); }
}
function revisionOf(value: unknown): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw new Error('Invalid revision');
  return number;
}

/** Serialize intents under the profile row, including new keys for an already-current action. */
export async function acceptOperation(pool: Pool, input: { id: string; key: string; action: Action }): Promise<{ id: string; revision: number }> {
  if (!input.id || !input.key || input.key.length > 128 || !['connect', 'disconnect'].includes(input.action)) throw new Error('Invalid operation');
  return transaction(pool, async (client) => {
    const profile = await client.query("SELECT revision, desired_state FROM profiles WHERE id = 'single' FOR UPDATE");
    const current = profile.rows[0];
    if (!current) throw new Error('Profile not configured');
    const existing = await client.query('SELECT o.id, o.revision, k.action FROM operation_keys k JOIN operations o ON o.id = k.operation_id WHERE k.idempotency_key = $1', [input.key]);
    if (existing.rows[0]) {
      if (existing.rows[0].action !== input.action) throw new Error('Idempotency conflict');
      return { id: String(existing.rows[0].id), revision: revisionOf(existing.rows[0].revision) };
    }
    const desired = input.action === 'connect' ? 'connected' : 'disconnected';
    if (current.desired_state === desired) {
      const same = await client.query("SELECT id, revision FROM operations WHERE profile_id = 'single' AND revision = $1 AND action = $2 AND status IN ('pending', 'completed') ORDER BY accepted_at DESC LIMIT 1", [current.revision, input.action]);
      if (same.rows[0]) {
        const id = String(same.rows[0].id);
        await client.query('INSERT INTO operation_keys (idempotency_key, operation_id, action) VALUES ($1, $2, $3)', [input.key, id, input.action]);
        return { id, revision: revisionOf(same.rows[0].revision) };
      }
    }
    const next = await client.query("UPDATE profiles SET desired_state = $1, revision = revision + 1, updated_at = now() WHERE id = 'single' RETURNING revision", [desired]);
    const revision = revisionOf(next.rows[0]?.revision);
    await client.query("INSERT INTO operations (id, profile_id, revision, action, idempotency_key, status) VALUES ($1, 'single', $2, $3, $4, 'pending')", [input.id, revision, input.action, input.key]);
    await client.query('INSERT INTO operation_keys (idempotency_key, operation_id, action) VALUES ($1, $2, $3)', [input.key, input.id, input.action]);
    return { id: input.id, revision };
  });
}

/** Persist only current-revision observations, never treating a stale acknowledgement as current. */
export async function recordObservation(pool: Pool, input: ObservationInput): Promise<boolean> {
  return transaction(pool, async (client) => {
    const profile = await client.query("SELECT revision FROM profiles WHERE id = 'single' FOR UPDATE");
    if (!profile.rows[0]) throw new Error('Profile not configured');
    if (revisionOf(profile.rows[0].revision) !== input.revision) return false;
    if (input.state === 'connected' && (input.health !== 'healthy' || !input.probeOk || input.region !== 'South India' || !input.databaseVersion || !input.databaseUpdatedAt || input.databaseUpdatedAt.getTime() > input.observedAt.getTime() || input.observedAt.getTime() - input.databaseUpdatedAt.getTime() > 7 * 86400_000)) throw new Error('Unverified connected observation');
    await client.query("INSERT INTO observations (profile_id, revision, state, health, probe_ok, configured_region, region, database_version, database_updated_at, observed_at) VALUES ('single', $1, $2, $3, $4, 'South India', $5, $6, $7, $8)", [input.revision, input.state, input.health, input.probeOk, input.region, input.databaseVersion, input.databaseUpdatedAt, input.observedAt]);
    return true;
  });
}
/** Atomically persist evidence and reconcile the matching current operation. */
export async function recordOperationObservation(pool: Pool, operationId: string, input: ObservationInput): Promise<boolean> {
  return transaction(pool, async (client) => {
    const profile = await client.query("SELECT revision, desired_state FROM profiles WHERE id = 'single' FOR UPDATE");
    const current = profile.rows[0];
    if (!current) throw new Error('Profile not configured');
    if (revisionOf(current.revision) !== input.revision) return false;
    const operation = await client.query("SELECT id, action, revision FROM operations WHERE id = $1 AND profile_id = 'single'", [operationId]);
    const row = operation.rows[0];
    if (!row || revisionOf(row.revision) !== input.revision || (row.action !== 'connect' && row.action !== 'disconnect') || current.desired_state !== (row.action === 'connect' ? 'connected' : 'disconnected')) return false;
    const now = Date.now(); const observed = input.observedAt.getTime();
    if (!Number.isFinite(observed) || observed > now || now - observed >= 30_000) return false;
    if (input.state === 'connected' && (row.action !== 'connect' || input.health !== 'healthy' || !input.probeOk || input.region !== 'South India' || !input.databaseVersion || !input.databaseUpdatedAt || !Number.isFinite(input.databaseUpdatedAt.getTime()) || input.databaseUpdatedAt.getTime() > observed || now - input.databaseUpdatedAt.getTime() > 7 * 86400_000)) return false;
    if (input.state === 'disconnected' && (row.action !== 'disconnect' || input.health !== 'healthy')) return false;
    await client.query("INSERT INTO observations (profile_id, revision, state, health, probe_ok, configured_region, region, database_version, database_updated_at, observed_at) VALUES ('single', $1, $2, $3, $4, 'South India', $5, $6, $7, $8)", [input.revision, input.state, input.health, input.probeOk, input.region, input.databaseVersion, input.databaseUpdatedAt, input.observedAt]);
    if ((row.action === 'connect' && input.state === 'connected') || (row.action === 'disconnect' && input.state === 'disconnected')) {
      await client.query("UPDATE operations SET status = 'completed', error_code = NULL WHERE id = $1 AND revision = $2 AND status IN ('pending', 'error')", [operationId, input.revision]);
    }
    return true;
  });
}
export async function latestObservation(pool: Pool): Promise<Record<string, unknown> | null> {
  return transaction(pool, async (client) => {
    const result = await client.query("SELECT o.* FROM observations o JOIN profiles p ON p.id = o.profile_id AND p.revision = o.revision WHERE p.id = 'single' ORDER BY o.observed_at DESC, o.id DESC LIMIT 1");
    return result.rows[0] ?? null;
  });
}
/** Audit fields are restricted tokens, never arbitrary request data. */
export async function recordAudit(pool: Pool, input: AuditInput): Promise<void> {
  if (![input.actorClass, input.eventType, input.outcome].every((value) => token.test(value))) throw new Error('Invalid audit event');
  await transaction(pool, async (client) => {
    await client.query('INSERT INTO audit_events (operation_id, actor_class, event_type, outcome) VALUES ($1, $2, $3, $4)', [input.operationId ?? null, input.actorClass, input.eventType, input.outcome]);
  });
}
export async function getOperation(pool: Pool, id: string): Promise<Record<string, unknown> | null> {
  return transaction(pool, async (client) => {
    const result = await client.query('SELECT id, revision, action, status, error_code, accepted_at FROM operations WHERE id = $1', [id]);
    return result.rows[0] ?? null;
  });
}

/** Complete only a current operation whose matching observation confirms its requested state. */
export async function completeOperation(pool: Pool, id: string): Promise<boolean> {
  return transaction(pool, async (client) => {
    const profile = await client.query("SELECT revision FROM profiles WHERE id = 'single' FOR UPDATE");
    if (!profile.rows[0]) throw new Error('Profile not configured');
    const result = await client.query("UPDATE operations SET status = 'completed' WHERE id = $1 AND status = 'pending' AND revision = $2 AND (SELECT state FROM observations WHERE profile_id = 'single' AND revision = $2 AND observed_at <= now() AND observed_at >= now() - interval '30 seconds' ORDER BY observed_at DESC, id DESC LIMIT 1) = CASE operations.action WHEN 'connect' THEN 'connected' ELSE 'disconnected' END RETURNING id", [id, revisionOf(profile.rows[0].revision)]);
    return result.rows.length === 1;
  });
}
export async function failOperation(pool: Pool, id: string, errorCode: string): Promise<boolean> {
  if (!token.test(errorCode)) throw new Error('Invalid error code');
  return transaction(pool, async (client) => {
    const result = await client.query("UPDATE operations SET status = 'error', error_code = $2 WHERE id = $1 AND status = 'pending' RETURNING id", [id, errorCode]);
    return result.rows.length === 1;
  });
}

export async function readCurrentSnapshot(pool: Pool): Promise<Record<string, unknown> | null> {
  return transaction(pool, async (client) => {
    const result = await client.query("SELECT p.desired_state, p.revision AS desired_revision, (SELECT id FROM operations WHERE profile_id = p.id AND revision = p.revision ORDER BY accepted_at DESC LIMIT 1) AS operation_id, o.state, o.health, o.probe_ok, o.region, o.database_version, o.database_updated_at, o.observed_at FROM profiles p LEFT JOIN LATERAL (SELECT state, health, probe_ok, region, database_version, database_updated_at, observed_at FROM observations WHERE profile_id = p.id AND revision = p.revision ORDER BY observed_at DESC, id DESC LIMIT 1) o ON true WHERE p.id = 'single'");
    return result.rows[0] ?? null;
  });
}
