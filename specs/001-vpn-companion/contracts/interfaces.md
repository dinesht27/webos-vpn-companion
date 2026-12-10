# Interface Contracts

## TV ↔ local gateway

HTTPS on a trusted private home LAN or dedicated NUC attachment. The operator explicitly approves the TV using a static LAN IP and MAC allowlist; reject requests that do not match the configured allowlist, as well as unexpected hosts/origins and invalid methods. The TV stores no secret. `GET /status` returns the six-state status, configured region, health, confirmation age and safe error/recovery text. `POST /connect` and `POST /disconnect` accept an idempotency key and return an operation ID and current state. TV access relies on trust in the private home network. IP and MAC addresses are spoofable and do not provide cryptographic device identity; malicious local peers are outside the MVP threat model. CORS and DNS rebinding defenses are required. TLS server trust must be demonstrated on the target TV.

## Local gateway ↔ cloud control API

HTTPS with authenticated, rotatable gateway credentials, rate limiting, schema validation and allowlisted structured audit. `POST /v1/operations` accepts `{action, idempotencyKey}` with action `connect` or `disconnect`; returns `202` with operation ID and desired revision. `GET /v1/operations/{id}` returns status, revision and safe error; `GET /v1/status` returns desired and observed state, persisted `desiredRevision`, the current `operationId` (null before any operation), health, region and observation time; `GET /health` reports service health. Invalid input → 400, unauthenticated → 401, forbidden → 403, conflicting key → 409, throttled → 429, unavailable → 503. No sensitive fields in responses.

## Gateway observation reporting

Authenticated `POST /v1/observations` accepts the operation ID, desired revision, state, health,
probe result, South India region evidence, verified database version and build timestamp, and
observation time. It contains no public IP, credentials, or key material. Connected reports require
healthy active-probe evidence and a database no older than seven days; all reports must be less
than 30 seconds old. A current report returns 202, a stale revision returns 409, invalid or stale
evidence returns 400, and unavailable persistence returns 503. Fresh connected or disconnected
observations can complete only the matching current operation.

## Cloud control API ↔ agent

A service-owned mode-0600 Unix socket in a private directory on the VM; API and agent share the permitted service identity. Commands carry operation ID, action, and desired revision. Retries with the same operation ID/action/revision are deduplicated; reuse with different command data conflicts. For connect, the agent acknowledges peer preparation with `prepared: true` and `tunnelActive: null`, allowing the local peer to start. Before accepting a connected observation, the API requests a current-revision handshake confirmation from the agent; preparation alone never confirms connection. Disconnect acknowledgements require an inactive measured tunnel. Late or mismatched revisions do not complete current operations. Expose health independently of desired state. The API never accepts agent observations from the TV.

## Application ports

`TunnelPort.connect`, `disconnect`, and `observe`; `RoutePolicyPort.block`, `allowTunnel`, and `restoreNormal`; `EgressProbePort.observe`; `RegionLookupPort.lookup`; `ObservationStore`, `OperationStore`, and `AuditPort`. All return typed results and explicit timeouts. Fake and real adapters implement the same contract; only infrastructure adapters invoke privileged OS processes, with validated arguments, bounded time and redacted errors. No process execution in domain or application.

## Lease and error semantics

Probe every 10 seconds, with a 5-second probe deadline. A successful current-revision active tunnel probe plus correct region renews a local monotonic lease for at most 30 seconds; the UI independently expires displayed status. A failed, late or unavailable probe is unverified and blocks traffic. At 20 seconds an unconfirmed operation reports timeout; subsequent observations trigger reconciliation rather than an implicit success. A confirmation of explicit disconnect is required before normal routing is restored.
