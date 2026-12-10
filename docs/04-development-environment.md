# 4. Development Environment

## Recommended tools

- Node.js LTS and npm.
- TypeScript.
- Fastify.
- PostgreSQL.
- Docker and Docker Compose.
- WireGuard tools for gateway development.
- Terraform.
- GitHub Actions.

## Recommended libraries

API:

```text
fastify
zod
@fastify/swagger
@fastify/jwt
@fastify/rate-limit
pino
pg
drizzle-orm or kysely
```

Testing:

```text
vitest
testcontainers
eslint
prettier
```

Choose one database library rather than adding both Drizzle and Kysely.

## Local services

Use Docker Compose for PostgreSQL and local supporting services. Use a fake gateway adapter during normal development. Do not require a real VPN tunnel for unit tests.

The local environment should support:

```text
API + PostgreSQL + fake gateway
```

The fake gateway must implement the same interface as the real WireGuard adapter:

```text
connect()
disconnect()
status()
```

## Development checks

The project should provide scripts equivalent to:

```bash
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
```

## Current local workspace

The npm workspace pins Node using `.nvmrc` and dependencies using `package-lock.json`. Run
`npm ci`, then use `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:integration`,
`npm run test:e2e`, and `npm run build`. Unit tests use synthetic data and do not require Docker.
Integration tests use Testcontainers and require access to a Docker daemon.

For the optional Compose development services, set a local-only `POSTGRES_PASSWORD` and run
`docker compose -f infra/docker/compose.yml up -d`. The `fake-gateway` service is a simulation;
it does not configure WireGuard or route traffic. Its `/health` and `/status` endpoints and
`/connect` and `/disconnect` operations are bound to loopback by Compose. Stop the services with
`docker compose -f infra/docker/compose.yml down`. Do not commit the password or use real secrets
in fixtures.

The local API, TV application, real gateway, GeoLite2 update, and firewall are still under
implementation. Passing simulated tests does not establish a working or leak-free VPN.
