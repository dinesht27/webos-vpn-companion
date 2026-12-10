# 6. Guardrails

## Coding guardrails

Before changing code:

1. Read the constitution and current specification.
2. Identify the affected Clean Architecture layer.
3. Use application ports instead of bypassing them from controllers.
4. Add tests for every new state transition.
5. Do not add secrets to code, fixtures, logs, or screenshots.
6. Do not execute WireGuard commands from domain code.
7. Do not claim success until the gateway confirms both lease enforcement and South India region verification.
8. Fail closed when state cannot be verified or when the geolocation database is missing or stale (older than 7 days).
9. Run lint, type-check, and focused tests.
10. Document rollback behavior for infrastructure changes.

## Security guardrails

- Use HTTPS for control traffic.
- Use short-lived or rotatable credentials.
- Store secrets in a managed secret store.
- Restrict cloud firewall rules.
- Never expose the WireGuard private key to the TV.
- Redact tokens and keys from logs.
- Use synthetic usernames, IPs, and filesystem paths in tests and examples.
- Run secret scanning before completing a task.
- Keep `.venv/`, `.env`, keys, Terraform state, logs, and build output ignored.

See [Security and sensitive data baseline](09-security-and-sensitive-data.md)
for redaction patterns, Git checks, and incident handling.
- Apply rate limits to state-changing endpoints.
- Record security-relevant audit events.
- Enforce TV admission on the NUC via an explicit static LAN IP/MAC allowlist under a trusted private home LAN threat model (zero secrets on the TV).
- Keep the geolocation database updated from a checksum-verified source (e.g., MaxMind GeoLite2 / DB-IP) and reject lookups if older than 7 days.

## Environment guardrails

Maintain separate:

```text
local
staging
production
```

Never test infrastructure changes directly against production.
