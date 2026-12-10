# 2. Architecture

## High-level flow

There are **three runtime locations** in this system:

```text
1. LG webOS TV (apps/webos-tv)
        |  LAN HTTP/HTTPS (no secrets on TV)
        v
2. Home Linux Gateway / Intel NUC (local gateway + WireGuard client)
        |  Authenticated HTTPS control + WireGuard UDP tunnel
        v
3. South India Cloud VM (Control API / Gateway Agent + WireGuard exit)
        |
        v
   Internet (South India IP)
```

For TV traffic (such as Hotstar) to flow through the tunnel, the LG TV's network
gateway is pointed to the Intel NUC's LAN IP. The NUC forwards TV traffic into
the WireGuard tunnel to the South India VM.

## Components

### webOS application

Responsibilities:

- Display Connect, Disconnect, and Status screens.
- Call the authenticated control API.
- Display confirmed state only.
- Show useful errors without exposing secrets.

The application must not contain private keys or cloud credentials.

### Control API

Recommended technologies:

- TypeScript
- Fastify
- Zod
- PostgreSQL
- OpenAPI
- Pino structured logging

Responsibilities:

- Authenticate the client or local gateway.
- Accept idempotent connect and disconnect requests.
- Track desired and observed state separately.
- Expose health and status endpoints.
- Record audit events.

### Gateway agent

Responsibilities:

- Apply WireGuard configuration.
- Verify the actual tunnel state.
- Report failures and degraded state.
- Never log private keys or full tokens.

The WireGuard adapter belongs behind an application interface. The domain must not execute shell commands directly.

## Clean Architecture

```text
Domain
  State machine, entities, value objects, business rules

Application
  Connect, disconnect, status, health, and authorization use cases

Adapters
  HTTP controllers, database repositories, gateway adapter

Infrastructure
  Fastify, PostgreSQL, WireGuard, cloud SDKs, logging, configuration
```

Dependencies point inward. Domain code must not import Fastify, PostgreSQL, WireGuard, or cloud-provider libraries.

## Suggested repository structure

```text
apps/
  webos-tv/
  control-api/
  gateway-agent/
packages/
  domain/
  contracts/
  config/
infra/
  terraform/
  wireguard/
  docker/
tests/
  integration/
  e2e/
specs/
```
