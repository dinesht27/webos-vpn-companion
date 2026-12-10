# 5. Testing Strategy

## Unit tests

Unit tests must not require a database, network, or WireGuard installation.

Cover:

- VPN state transitions.
- Connect and disconnect idempotency.
- Invalid transitions.
- Timeouts and retries.
- Authorization decisions.
- Request validation.
- Configuration validation.
- Fail-closed behavior (including missing or stale geolocation DB > 7 days).
- TV admission allowlist (approved TV IP/MAC accepted; unapproved LAN device rejected).

Core flow:

```text
disconnected -> connecting -> connected
connected -> disconnecting -> disconnected
connecting -> error
connected -> degraded
```

## API integration tests

Run the API against a temporary PostgreSQL database.

Cover:

- Authentication.
- Connect, disconnect, and status endpoints.
- Persistence.
- Audit events.
- Invalid payloads.
- Unauthorized requests.
- Rate limiting.
- Concurrent state changes.

Testcontainers is appropriate for the temporary database.

## Gateway adapter tests

Initially use a fake command runner. Verify:

- Expected WireGuard configuration generation.
- Malformed configuration rejection.
- Command failures.
- Command timeouts.
- Actual tunnel-state verification.
- No private-key logging.

Use a controlled staging gateway for tests that require real WireGuard.

## End-to-end tests

Test the complete path:

```text
client -> API -> gateway agent -> tunnel state
```

Include successful connect/disconnect, unavailable API, unavailable gateway, network loss, expired credentials, incorrect region, stale geolocation DB, unapproved LAN device rejection, health failure, and rollback behavior.

### Personal TV usability & smoke protocol

Run 5 consecutive timed connect/disconnect trials from the LG TV on the home LAN after staging deployment, verifying that each transition confirms `connected` (South India exit) and `disconnected` within target latency without leaks.

## Test order

Run focused tests during development:

```bash
npm test -- domain
npm run test:integration
npm run test:e2e
```

Run the complete CI suite before merging.
