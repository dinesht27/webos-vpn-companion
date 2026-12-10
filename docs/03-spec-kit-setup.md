# 3. Spec Kit Setup: Fresh, Sequential Guide

This guide is intentionally linear. Complete one step, verify it, and only
then continue to the next step.

The project keeps the system Python 3.10 unchanged. Spec Kit uses a separate
Python 3.11 environment managed by `uv`.

## Step 0: Understand the tools

| Tool | Purpose |
|---|---|
| Python 3.10 | Existing system Python; leave it unchanged |
| Python 3.11+ | Required by Spec Kit |
| `uv` | Creates environments and installs locked Python dependencies |
| `pyproject.toml` | Human-maintained Python project configuration |
| `uv.lock` | Exact resolved Python dependency versions |
| `specify` | Spec Kit project scaffolding CLI |
| Codex CLI | Runs the generated Spec Kit skills |
| Node.js/npm | Used later for the TypeScript API and webOS application |

`pyproject.toml` and `uv.lock` are Python setup files. The later TypeScript
application will have its own `package.json` and `package-lock.json`.

## Step 1: Check basic system tools

Run from `LG_VPN`:

```bash
pwd
command -v curl
command -v bash
python --version
python3.11 --version
node --version
npm --version
codex --version
```

Expected minimums:

- Python 3.11 or newer must be available as `python3.11`.
- Node.js should be an LTS release.
- npm must be available.
- Codex CLI must be installed and accessible.

If a command is missing, install that tool before continuing. Do not create
the Spec Kit project yet.

## Step 2: Install and verify uv

Check whether `uv` exists:

```bash
uv --version
```

If it is missing, install it:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
source ~/.bashrc
uv --version
```

If the command is still unavailable, open a new terminal and run:

```bash
uv --version
```

Do not continue until `uv --version` works.

## Step 3: Create the Python project metadata

Create `pyproject.toml` in the project root:

```toml
[project]
name = "lg-vpn-tools"
version = "0.1.0"
description = "Development tooling for the LG VPN project"
requires-python = ">=3.11,<3.14"
dependencies = [
  "specify-cli==1.4.9",
]

[tool.uv]
package = false
```

This file declares the Python version range and the direct Python dependency.
It does not contain every transitive package used by Spec Kit; `uv` resolves
those automatically.

## Step 4: Create the locked Python environment

Run:

```bash
uv lock
uv sync
```

These commands create:

```text
uv.lock
.venv/
```

`uv.lock` records exact versions for Spec Kit and its dependency tree.
Commit `pyproject.toml` and `uv.lock`; do not commit `.venv/`.

Verify the environment:

```bash
uv run python --version
uv run specify --version
```

The first command must report Python 3.11 or newer.

## Step 5: Use the environment

You can run tools without activating the environment:

```bash
uv run specify --version
```

Or activate it:

```bash
source .venv/bin/activate
python --version
specify --version
```

Leave it with:

```bash
deactivate
```

Use `uv sync` whenever `pyproject.toml` changes. Use `uv sync --locked` in CI
to fail if the lockfile is out of date.

## Step 6: Initialize Spec Kit for Codex

Only after Steps 1–5 pass, run:

```bash
uv run specify init . --integration codex
```

Verify the generated skills:

```bash
find .agents -maxdepth 3 -type f | sort
```

The Codex integration installs skills under:

```text
.agents/skills/
```

Start Codex from the same directory:

```bash
codex
```

## How Spec Kit reads your inputs

Spec Kit skills only guarantee reading:

- Your prompt text directly after the `$speckit-*` command.
- `.specify/` files (such as `.specify/memory/constitution.md`).
- `specs/` files created by earlier steps.

`docs/` is **not** loaded automatically by Spec Kit itself. If you want a
specific rule or document included, either state it directly in your prompt or
explicitly tell Codex to read the relevant `docs/` file. On a brand-new project
without `docs/`, put everything you want enforced directly in the prompt.

## Step 7: Create the constitution

In Codex, pass your engineering rules directly after `$speckit-constitution`:

```text
$speckit-constitution Create or update .specify/memory/constitution.md to enforce:
- Clean Architecture and dependency inversion (domain independent of frameworks/infra).
- No secrets in the webOS application.
- No private keys in source, tests, logs, or screenshots (see docs/09-security-and-sensitive-data.md).
- Idempotent connect and disconnect operations.
- Fail-closed behavior when tunnel state is unknown.
- Unit, integration, and end-to-end testing (see docs/05-testing-strategy.md).
- Structured logs, health checks, and audit events.
- Pinned dependencies and vulnerability scanning.
- Reviewed infrastructure and rollback procedures.
- Zero-cost local development and free-tier private testing support.
```

Review `.specify/memory/constitution.md` before continuing.

## Step 8: Create the specification

In Codex, describe **what** to build and **why** (not implementation libraries):

```text
$speckit-specify Read docs/01-scope-and-constraints.md and docs/09-security-and-sensitive-data.md.
Build the MVP specification for a zero-cost, single-profile VPN companion system for an LG webOS TV to route traffic via a South India WireGuard gateway:
- webOS TV app acts strictly as a control/status client (Connect, Disconnect, Status screens, South India region, gateway health, actionable errors).
- Separate WireGuard gateway + authenticated HTTPS Control API + Gateway Agent.
- Explicit states: disconnected, connecting, connected, disconnecting, degraded, error.
- Connect/disconnect must be idempotent; report connected only after gateway confirmation; fail closed when state is unknown.
- Out of scope: multiple regions, accounts, billing, ads, traffic inspection, arbitrary proxying, or storing VPN private keys on the TV.
- Include functional requirements, security requirements, failure scenarios, and testable acceptance criteria.
```

Review the generated `spec.md` under `specs/` before continuing. Optional:
run `$speckit-clarify` if any requirement is ambiguous.

## Step 9: Create the plan, tasks, and implementation

In Codex, run `$speckit-plan` with your **how** decisions (architecture, stack,
and free-tier hosting):

```text
$speckit-plan Read docs/02-architecture.md, docs/04-development-environment.md, docs/05-testing-strategy.md, and docs/07-deployment.md.
Use Clean Architecture (domain, application, adapters, infrastructure) in a TypeScript monorepo:
- Control API & Gateway Agent: TypeScript, Fastify, Zod, Pino, PostgreSQL.
- Local dev & tests: Docker Compose + fake gateway adapter ($0), Vitest, Testcontainers.
- Free personal cloud testing: single free-tier Ubuntu 24.04 VM (e.g., OCI Always Free Hyderabad) with co-located PostgreSQL, WireGuard, Caddy for free TLS, and DuckDNS/Cloudflare Free.
- Separate WireGuard execution behind an application port; never place shell execution in domain/application layers.
```

Then run the remaining steps one at a time, reviewing each output:

```text
$speckit-tasks
$speckit-checklist
$speckit-analyze
$speckit-implement
$speckit-converge
```

Use `$speckit-checklist` after tasks to generate quality/security checklists,
and `$speckit-analyze` to confirm zero critical or high issues before running
`$speckit-implement`.

## Fresh-machine checklist

On a completely fresh machine, install or verify these before Step 1:

```text
curl
bash
Python 3.11+
uv
Node.js LTS
npm
Codex CLI
Git
```

Docker and Terraform are not required for Spec Kit initialization. Install
them later, before local integration services and cloud infrastructure work.
