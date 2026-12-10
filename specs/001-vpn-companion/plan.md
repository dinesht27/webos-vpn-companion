# Implementation Plan: Single-Profile VPN Companion

**Branch**: `001-vpn-companion` (feature identifier; no branch created by this workflow) | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-vpn-companion/spec.md`

## Summary

Deliver a secret-free webOS control client, a home Linux gateway on the trusted home LAN that enforces routing and authenticates to the cloud, and a South India VM hosting the control API, gateway agent, PostgreSQL, and WireGuard exit. Confirm a working tunnel and South India egress before displaying connected; independently expire the confirmation lease within 30 seconds. Both lease enforcement and region verification are prerequisites for any connected state or real TV traffic through the tunnel. Default-deny routing prevents unprotected TV traffic during uncertainty.

## Technical Context

**Language/Version**: TypeScript, Node.js LTS pinned by project at implementation; webOS-compatible client build.

**Primary Dependencies**: Fastify, Zod, Pino, PostgreSQL, WireGuard, Caddy; npm workspace lockfile with pinned versions.

**Storage**: PostgreSQL for state and audit records; managed root- or service-owned mode-0600 secret files on trusted hosts for NUC/VM API tokens, WireGuard keys and MaxMind download key. Never commit secrets or place them in the TV app.

**Testing**: Vitest, Testcontainers, Docker Compose, fake gateway and command runner; controlled network-namespace and staging tests for actual forwarding and WireGuard.

**Target Platform**: LG webOS TV, dedicated home Linux gateway, Ubuntu 24.04 South India VM.

**Project Type**: TypeScript monorepo with control client, local gateway service, cloud API and agent.

**Performance Goals**: Observation lease expires at 30 seconds; active probes every 10 seconds, 5-second timeout; operations time out after 20 seconds and enter error pending reconciliation.

**Constraints**: Zero-cost local tests and free-tier eligible private deployment; no paid managed database, load balancer, or DNS/TLS add-on. Geographic lookup uses the free MaxMind GeoLite2 City database with a free account and twice-weekly updates; it is fallible and must be available without paid service, and must use a database at most 7 days old, measured from its embedded build/publish timestamp or, when unavailable, verified download metadata. Before activation, its SHA-256 checksum must match the upstream release manifest obtained from a trusted source; stale, missing or unverifiable data fails closed. A trusted private home LAN or dedicated NUC attachment with explicit static IP/MAC TV admission is mandatory. Timed IPv4 leases match the approved TV IP; IPv6 leases match the approved TV MAC and permit egress only through WireGuard while connected. MAC spoofability remains within the trusted-LAN threat-model tradeoff. Local hardware and internet are assumed available; cloud availability and quotas are not guaranteed.

**Scale/Scope**: One installation, one approved TV, one profile and one region.

**Control and accessibility**: TV-to-NUC uses local-CA HTTPS trusted by the TV; Caddy and Let’s Encrypt provide NUC-to-cloud HTTPS. Reject non-allowlisted LAN devices; limit state-changing endpoints to 10 requests/minute and status endpoints to 30 requests/minute per admitted client. The owner removes the old TV IP/MAC entry before adding a replacement, with immediate rejection of the old entry. All TV controls require remote D-pad support, visible focus rings and 10-foot readable text. Failed or interrupted routing and deployment changes automatically roll back WireGuard/firewall rules to a known safe configuration and remain fail closed pending verification.

## Constitution Check

**Before research: PASS, conditional on validation.** Domain/application use ports, never shell; local and cloud adapters isolate execution. No TV secrets; local gateway holds rotatable credentials in a managed secret store. HTTPS protects control traffic. Default-deny networking, independent expiry, idempotency, confirmation and error states cover fail-closed requirements. Structured allowlisted logs, audit, health, pinned dependencies, scans, review and rollback are required. Unit, integration and end-to-end gates are defined below. One profile only.

**After design: PASS subject to implementation and staging gates.** The MVP trusts the private home LAN or dedicated NUC attachment and admits the TV using a static IP/MAC allowlist; IP/MAC can be spoofed and does not provide cryptographic identity. The TV contains no secrets. If the trusted attachment, local TLS trust, managed secret storage, region lookup, or fail-closed routing cannot be demonstrated, do not release or claim compliance. A single VM is private staging, not production; production retains separate environments and review requirements.

## Project Structure

### Documentation (this feature)

```text
specs/001-vpn-companion/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── interfaces.md
```

### Source Code (repository root)

```text
apps/
  webos-tv/             # UI and local gateway client
  local-gateway/        # TV admission, local routing and control proxy
  control-api/          # authenticated API and state coordination
  gateway-agent/        # cloud WireGuard observation and control
packages/
  domain/               # state machine, policies
  application/          # use cases and ports; no process execution
  contracts/            # schemas and shared types
  config/               # validated configuration
infra/
  docker/               # local compose and fake gateway
  wireguard/            # reviewed local/cloud gateway configuration
  terraform/            # reviewed optional staging infrastructure
  caddy/                # TLS configuration
tests/
  unit/
  integration/
  e2e/
```

**Structure Decision**: npm workspaces preserve inward dependencies and separate the local routing trust boundary from the cloud exit. No application directories are created during planning.

## Complexity Tracking

No constitutional exceptions are proposed. The extra local gateway is required because the cloud cannot block plaintext traffic that bypasses the home tunnel.
