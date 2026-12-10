# LG VPN Constitution

## Core Principles

### I. Honest, Fail-Closed State

The TV application MUST act as a control client; a compatible network gateway is responsible for
routing traffic through WireGuard. Connect and disconnect operations MUST be idempotent. Desired
and observed state MUST remain distinct, and the interface MUST report connection success only
when the gateway confirms it. Unknown or unverifiable tunnel state MUST fail closed and surface
an actionable error.

### II. Security and Privacy by Design

Control traffic MUST use HTTPS and authenticated requests. Credentials MUST be short-lived or
rotatable, secrets MUST be stored in a managed secret store, and the webOS application MUST NOT
contain secrets. Private keys MUST NOT appear in source code, tests, logs, or screenshots. State-changing endpoints MUST be rate limited and
security-relevant events MUST be recorded as audit events. Structured logs MUST use an explicit field allowlist and redact sensitive
values before storage or telemetry; keys, tokens, cookies, and full database URLs MUST NOT be logged.

### III. Clean Architecture and Explicit Boundaries

Clean Architecture and dependency inversion MUST be enforced: dependencies MUST point inward,
and high-level policies MUST depend on abstractions rather than infrastructure implementations.
Domain code MUST NOT import infrastructure libraries or execute
WireGuard commands. Controllers MUST use application ports, and WireGuard operations MUST be
isolated behind an application interface. The gateway agent MUST verify actual tunnel state and
report failures and degraded operation. The control API and gateway MUST expose health checks
that report their availability and failures to the status interface.

### IV. Risk-Based Verification

Every new state transition MUST have tests. Unit tests MUST run without a database, network, or
WireGuard installation. API integration tests MUST cover authentication, persistence, invalid and
unauthorized requests, rate limiting, and concurrent state changes. Gateway tests MUST cover
configuration validation, command failures and timeouts, state verification, and key redaction.
End-to-end tests MUST cover the client-to-gateway path and relevant failure and rollback
scenarios. Run focused tests during development and the complete CI suite before merging.

### V. Minimal, Defined Product Scope

The MVP MUST support one VPN profile, connect and disconnect, confirmed status, gateway health,
selected region, and configuration and connection errors through a simple webOS interface.
Multiple regions, accounts, billing, traffic inspection, advertising, and arbitrary proxying are
out of scope unless the project scope is explicitly amended. This boundary keeps the initial
solution small and avoids implying that the TV app routes all traffic itself.

## Security and Operational Constraints

- Use synthetic personal identifiers, IP addresses, and filesystem paths in tests and examples.
  Do not expose secrets, credentials, personal usernames, or local absolute paths in artifacts.
- Do not commit credentials, private keys, local environment files, logs, Terraform state, or
  build output; do not weaken ignore rules for local convenience. Example configuration MUST
  contain placeholders only, and missing required configuration MUST fail clearly.
- Stop and report suspected secret exposure. Rotate exposed credentials and follow the documented
  incident procedure rather than merely deleting a committed file.
- Restrict cloud firewall rules. Maintain separate local, staging, and production environments;
  infrastructure changes and their rollback procedures MUST be reviewed before deployment, and
  changes MUST be tested outside production.
- Dependencies MUST be pinned to exact resolved versions in committed lockfiles, which MUST be
  updated and validated when dependencies change.
- Run secret scanning before declaring a task complete. CI MUST include secret scanning,
  dependency vulnerability scanning, static analysis, lockfile validation, and checks for tracked
  sensitive files.

## Development Workflow

Before changing code, read this constitution and the applicable specification, identify the
architecture layer affected, and plan verification. Changes MUST run lint, type checking, and
focused tests relevant to the work. Reviews MUST check the applicable principles, test evidence,
security impact, and rollback instructions for infrastructure changes. Any exception MUST be
documented with its rationale, scope, owner, and remediation or amendment plan before acceptance.

## Governance

This constitution governs project specifications, plans, implementation, and reviews. Amendments
MUST document the proposed change, rationale, impact on existing work, and any migration plan, and
MUST be approved by the project maintainers before adoption. Reviewers MUST assess each change
against this constitution and record justified exceptions. Amendments use semantic versioning:
MAJOR for incompatible principle removal or redefinition, MINOR for new principles or materially
expanded guidance, and PATCH for clarifications and other non-semantic corrections. Record the
ratification date and the date of the latest amendment in ISO format.

**Version**: 1.2.0 | **Ratified**: 2026-12-09 | **Last Amended**: 2026-12-09
