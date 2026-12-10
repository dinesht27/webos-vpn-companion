# Data Model: Single-Profile VPN Companion

## Profile

**Singleton identifier**, configured South India location, desired state (`connected` or `disconnected`), monotonically increasing desired revision, and update time. Validate exactly one profile and allowed region; no keys or credentials are persisted in the profile.

## Observation

Profile ID, revision, observed state (`disconnected`, `connecting`, `connected`, `disconnecting`, `degraded`, `error`), gateway health, tunnel probe result, configured region, geolocation result, **verified database version**, **update time**, and observation time. The update time is the database embedded build/publish timestamp, or verified download metadata when unavailable. The verified geolocation database must be no more than 7 days old; missing, unverifiable or stale data makes the observation unverified. Observations must match current desired revision to complete an operation. Connection requires successful tunnel probe, matching configured and looked-up region, and a live local 30-second monotonic lease. Never persist raw secrets; treat public IP as sensitive and omit it from logs.

## Control operation

Operation ID, profile ID, desired revision, action, idempotency key, accepted time, completion status and safe error code. Repeating the same key and payload returns the same operation; reuse with a different payload is rejected. Transactionally increment revision for an accepted conflicting intent; ignore stale completions and reconcile to the latest revision. Time out pending operations after 20 seconds without assuming their effects did not occur.

## TV admission and local routing

An operator-approved TV on a trusted private home LAN or dedicated NUC attachment is admitted using a **static LAN IP/MAC allowlist**. Timed IPv4 leases match its static IP; timed IPv6 leases match its MAC and allow forwarding only through WireGuard in tunnel-only mode. IP and MAC addresses are spoofable and do not provide cryptographic device identity; malicious local peers are outside the MVP trust model. The TV stores no secrets. **Local policy mode** is blocked, tunnel-only or normal. On startup and unknown state, blocked. Connect installs block before changes; only a valid lease permits tunnel-only. Explicit disconnect remains blocked until teardown confirmed, then switches to normal. A crash or expired lease returns to blocked independently of the cloud API.

## Audit event

Event ID, timestamp, operation ID where applicable, sanitized actor class, event type and outcome. Record accepted and rejected control actions and authorization failures with allowlisted fields; exclude addresses, credentials and keys.

## State transitions

- `disconnected → connecting → connected` only after a matching current observation and region checks; failure → `error`.
- `connected → disconnecting → disconnected` only on confirmed teardown; failure → `error` and blocked routing.
- `connected → degraded` on known impaired health; unknown or expired confirmation → `error` or `degraded` and blocked routing.
- Opposing requests during transitions update desired revision; stale acknowledgements cannot declare a final state. Recovery begins blocked and reconciles the latest desired revision.
