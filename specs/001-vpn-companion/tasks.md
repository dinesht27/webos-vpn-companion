---
description: "Implementation tasks for the single-profile VPN companion"
---

# Tasks: Single-Profile VPN Companion

**Input**: `specs/001-vpn-companion/` design documents
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts](contracts/interfaces.md)
**Tests**: Required by the specification and constitution. Use synthetic data and fake command runners; never include private keys in tests or artifacts.
**Format**: `[P]` marks tasks that can proceed concurrently after their stated prerequisites; `[USn]` maps to a story.

## Phase 1: Setup

- [X] T001 Initialize npm workspaces, pin Node LTS and dependencies, and add lint, typecheck, unit, integration, E2E and build scripts in `package.json`, `package-lock.json`, and `.nvmrc`.
- [X] T002 [P] After T001, Configure TypeScript project references and strict boundaries in `tsconfig.json` and workspace `tsconfig.json` files.
- [X] T003 [P] After T001, Configure Vitest and synthetic test fixtures in `vitest.config.ts` and `tests/fixtures/README.md`.
- [X] T004 [P] After T001, Configure zero-cost local PostgreSQL and fake gateway Compose services in `infra/docker/compose.yml`.
- [X] T005 [P] After T001, Configure lint, static analysis, dependency and secret scans plus lockfile and sensitive-file checks in `.github/workflows/ci.yml` and `eslint.config.js`.

## Phase 2: Foundational prerequisites

**Purpose**: Shared contracts, secure boundaries, and state storage required by all stories. Complete before story integration.

- [X] T006 Define validated request, response, error and state schemas for the interfaces in `packages/contracts/src/index.ts` and `specs/001-vpn-companion/contracts/interfaces.md`.
- [X] T007 [P] Implement validated configuration and safe missing-value errors without committed secrets in `packages/config/src/index.ts` and `.env.example`.
- [X] T008 [P] Define tunnel, route policy, probe, region, persistence and audit ports without process execution in `packages/application/src/ports.ts`.
- [X] T009 Define profile, observation and operation domain types and validation in `packages/domain/src/model.ts`, citing [data-model.md](data-model.md): `Profile.configured South India location`, `Profile.desired state`, `Profile.desired revision`, `Observation.observed state`, `Observation.revision`, `Control operation.action`, `Control operation.idempotency key`, and `Control operation.completion status`.
- [X] T010 Implement PostgreSQL migrations and transactional stores for singleton profile, operations, observations and audit in `apps/control-api/src/infrastructure/store.ts` and `apps/control-api/migrations/001_initial.sql`, citing [data-model.md](data-model.md): `Profile.Singleton identifier`, `Profile.desired revision`, `Observation.revision`, `Control operation.idempotency key`, and `Audit event.actor class`.
- [X] T011 [P] Implement allowlisted Pino logging, redaction and audit event serialization in `packages/config/src/logging.ts`, citing [data-model.md](data-model.md): `Audit event.actor class`, `Audit event.event type`, and `Audit event.outcome`.
- [X] T012 [P] Implement provisioning, retrieval and rotation of NUC/VM API tokens, WireGuard keys and MaxMind download key using managed root- or service-owned mode-0600 secret files, excluding Git and the TV app, and cloud HTTPS authentication in `apps/local-gateway/src/infrastructure/credentials.ts`.
- [X] T013 Implement cloud API authentication, authorization, per-client rate limits of 10 state-changing and 30 status requests per minute, schema validation and safe error mapping in `apps/control-api/src/adapters/security.ts`.
- [X] T014 Implement approved-TV static LAN IP/MAC allowlist admission on a trusted private home LAN or dedicated NUC attachment, immediate rejection after owner removal and replacement enrollment, rejection of non-allowlisted devices, and local-CA HTTPS host, origin and method protections in `apps/local-gateway/src/adapters/admission.ts`, citing [data-model.md](data-model.md): `TV admission and local routing.static LAN IP/MAC allowlist`.
- [X] T015 [P] Add Testcontainers integration coverage for migrations, singleton enforcement, audit persistence, authorization and rate limits in `tests/integration/foundation.test.ts`.
- [X] T016 [P] Add synthetic redaction, credential and local admission security tests in `tests/unit/security.test.ts` and `tests/integration/admission.test.ts`.

## Phase 3: User Story 1 — Connect and disconnect (P1)

**Goal**: Safely control the single South India profile and restore the normal route only after confirmed disconnect.
**Independent test**: After T033 and T034 are complete, use a fake gateway and an admitted TV client to connect, repeat the request, disconnect and repeat; compare UI, desired and observed state. In controlled staging verify actual South India egress and normal-route restoration. No connected state or real tunneled TV traffic is permitted without both lease enforcement and region verification.

**Mandatory US1 prerequisites**: Complete T030, T033 and T034 alongside T025 before the US1 checkpoint, before reporting connected, and before allowing real tunneled TV traffic. T033 and T034 appear in Phase 4 for traceability but must be implemented before that checkpoint.

### Tests

- [X] T017 [P] [US1] Test all state transitions, idempotency, concurrent opposite intents, timeouts and stale revisions in `tests/unit/connection-state.test.ts`.
- [X] T018 [P] [US1] Test TV, cloud API and agent command contracts and idempotency conflicts in `tests/integration/control-contract.test.ts`.
- [X] T019 [P] [US1] Test connect/disconnect, repeated requests and fake-gateway reconciliation end to end in `tests/e2e/connect-disconnect.test.ts`.
- [X] T020 [P] [US1] Add an opt-in Linux namespace harness for IPv4, IPv6, DNS, tunnel-only forwarding, normal-route restoration, and kernel lease expiry in `tests/integration/routing-policy.test.ts` and `tests/integration/routing-policy.sh`; execution is documented for a privileged host in `validation/staging.md`.

### Implementation

- [X] T021 [US1] Implement state transitions and matching-revision confirmation in `packages/domain/src/connection-state.ts`, citing [data-model.md](data-model.md): `Profile.desired state`, `Observation.observed state`, and `Observation.revision`.
- [X] T022 [US1] Implement idempotent connect/disconnect orchestration, 20-second timeout, serialized conflicting intents and reconciliation in `packages/application/src/control-profile.ts`, citing [data-model.md](data-model.md): `Control operation.idempotency key`, `Control operation.desired revision`, and `Profile.desired revision`.
- [X] T023 [P] [US1] Implement fake tunnel, command runner and route adapters with injected failures in `packages/application/src/testing/fake-gateway.ts`.
- [X] T024 [US1] Implement bounded validated WireGuard execution behind tunnel ports for the home client and cloud exit in `apps/local-gateway/src/infrastructure/wireguard.ts` and `apps/gateway-agent/src/infrastructure/wireguard.ts`.
- [X] T025 [US1] Implement boot-persistent default-deny IPv4, IPv6 and DNS forwarding and atomic tunnel-only/normal policy changes with kernel-expiring leases, safe blocking on rule-update failure, and a reviewed installer in `infra/wireguard/local-firewall.nft`, `infra/wireguard/lg-vpn-firewall.service`, `scripts/install-local-firewall.sh`, and `apps/local-gateway/src/infrastructure/route-policy.ts`, citing [data-model.md](data-model.md): `TV admission and local routing.Local policy mode`; real kernel behavior remains a manual host check.
- [X] T026 [US1] Implement revisioned private agent command handling, retry deduplication, measured post-command observations, and API-side response validation in `apps/gateway-agent/src/adapters/agent-server.ts` and `apps/control-api/src/adapters/agent-client.ts`.
- [X] T027 [US1] Implement cloud operation endpoints and transaction-backed request handling in `apps/control-api/src/adapters/operations.ts`.
- [X] T028 [US1] Implement authenticated local proxy and connect/disconnect endpoints in `apps/local-gateway/src/adapters/control.ts`.
- [X] T029 [US1] Implement secret-free webOS Connect and Disconnect screens with pending and confirmed states, LG remote D-pad navigation, visible focus rings and 10-foot readable text in `apps/webos-tv/src/screens/connection.ts`.

## Phase 4: User Story 2 — Understand status and recover (P1)

**Goal**: Show verified status, region, health and actionable failures without stale connected claims.
**Independent test**: Supply fake observations and inject service loss, timeout, health failure, stale confirmation and wrong or unknown region; check displayed state and routing protection.

### Tests

- [X] T030 [P] [US2] Test probe scheduling, 5-second deadline, 30-second independent lease expiry and failure blocking in `tests/unit/observation-lease.test.ts`.
- [X] T031 [P] [US2] Test status and health contracts, stale observation, unknown region and safe error messages in `tests/integration/status-contract.test.ts`.
- [X] T032 [P] [US2] Exercise unavailable components, network loss, incorrect egress, degraded health and UI expiry in `tests/e2e/status-recovery.test.ts`.

### Implementation

- [X] T033 [US2] Implement tunneled active probes and independent expiring route leases, checked every 10 seconds and bounded to 30 seconds in the kernel, in `apps/local-gateway/src/application/confirmation-monitor.ts`, `apps/local-gateway/src/application/observation-lease.ts`, and `apps/local-gateway/src/infrastructure/route-policy.ts`, citing [data-model.md](data-model.md): `Observation.tunnel probe result`, `Observation.observation time`, and `TV admission and local routing.Local policy mode`.
- [X] T034 [P] [US2] Implement a MaxMind GeoLite2 City geolocation update procedure using a free account and twice-weekly updates and local lookup with South India allowlist; measure the 7-day maximum age from the embedded build/publish timestamp or, when unavailable, verified download metadata, and before activation compare its SHA-256 checksum with the upstream release manifest obtained from a trusted source; reject missing, unverifiable, stale or inconclusive data, in `apps/local-gateway/src/infrastructure/region-lookup.ts`, citing [data-model.md](data-model.md): `Observation.geolocation result`, `Observation.configured region`, `Observation.verified database version`, and `Observation.update time`.
- [X] T035 [US2] Implement status reconciliation, fresh region-verified observations, health endpoints and safe recovery codes in `apps/control-api/src/adapters/status.ts`, `apps/control-api/src/adapters/observations.ts`, and `apps/gateway-agent/src/adapters/agent-server.ts`, citing [data-model.md](data-model.md): `Observation.gateway health`, `Observation.observed state`, and `Observation.observation time`.
- [X] T036 [US2] Implement local status proxy and independent UI freshness expiration, region, health and actionable error rendering with LG remote D-pad navigation, visible focus rings and 10-foot readable text in `apps/local-gateway/src/adapters/status.ts` and `apps/webos-tv/src/screens/status.ts`.

## Phase 5: User Story 3 — Operate securely and affordably (P2)

**Goal**: Provide verifiable secure operation and a no-cost personal testing profile.
**Independent test**: Reject unauthenticated control, inspect synthetic artifacts for disclosure, run the local fake setup without paid services, and verify an eligible private staging profile has no required paid managed services.

### Tests

- [X] T037 [P] [US3] Run expired/rotated credential, authorization rejection, audit, and rate-limit tests against temporary PostgreSQL in `tests/integration/security-audit.test.ts`; host integration suite passed (31 passed, 2 opt-in files skipped).
- [X] T038 [P] [US3] Test generated log, screenshot-like SVG, and packaged client artifacts for synthetic sensitive values and verify no TV secrets in `tests/e2e/artifact-security.test.ts`.
- [X] T039 [P] [US3] Test HTTPS-origin admission, allowed host, TV removal, and unexpected clients before control reaches the local proxy in `tests/integration/local-tls.test.ts`.

### Implementation

- [X] T040 [US3] Implement the reviewable single-VM staging template with co-located services, localhost-only API/PostgreSQL interfaces, Caddy HTTPS, reduced container privileges, health ordering, and automatic rollback wrapper in `infra/docker/staging-compose.yml`, `infra/caddy/Caddyfile`, and `scripts/deploy-staging.sh`; Terraform and real deployment remain host verification.
- [X] T041 [US3] Document approved-TV IP/MAC enrollment on the trusted home LAN or optional dedicated NUC attachment, OS-managed secrets, free-tier prerequisites, DNS/TLS, cost limits, deployment review and rollback in `docs/07-deployment.md`.
- [X] T042 [US3] Implement reviewed local gateway and cloud service startup dependencies, least-privilege separation, blocked pre-start, safe systemd restart configuration, health-gated Compose startup, and private agent socket handling in `infra/wireguard/local-gateway.service`, `infra/wireguard/lg-vpn-firewall.service`, and `infra/docker/staging-compose.yml`; host enable/restart validation is documented.
- [X] T043 [US3] Add the exact owner-run procedure for local-CA HTTPS trust, D-pad focus/readability, and approved-TV removal/replacement on a trusted home LAN or optional dedicated NUC attachment in `specs/001-vpn-companion/validation/staging.md`; physical-device execution remains pending and is not represented as passed.

## Phase 6: Polish and cross-cutting validation

- [X] T044 [P] Document local $0 setup, fake gateway configuration and supported scripts in `docs/04-development-environment.md`.
- [X] T045 [P] Document verified failure modes, sensitive-data handling and incident response in `docs/09-security-and-sensitive-data.md`.
- [X] T046 Run lint, typecheck, unit, integration, E2E, lockfile, vulnerability and secret checks and record outcomes in `specs/001-vpn-companion/validation/checks.md`; host integration result includes the new PostgreSQL security/audit coverage.
- [X] T047 Add exact procedures and commands for kernel leak tests, South India egress, five consecutive timed owner TV trials, and staging rollback in `specs/001-vpn-companion/validation/staging.md`; execution and evidence remain manual host/TV verification.
- [X] T048 Reconcile current runtime commands, interface contracts, and validation status with `specs/001-vpn-companion/quickstart.md` and `specs/001-vpn-companion/contracts/interfaces.md`.

## Dependencies & Execution Order

- Setup T001–T005 → foundation T006–T016 → story implementation. T002–T005 are parallel after workspace initialization; T007, T008, T011, T012 and their independent tests may proceed after their prerequisites.
- US1 needs foundational security, storage and contracts, plus T033 and T034 as prerequisites to showing connected or enabling real tunneled TV traffic. Its test tasks may be authored in parallel; T021–T029 follow domain → use cases → adapters → UI. T025, T033 and T034 are mandatory before connected is displayed or real tunneled TV traffic is enabled.
- T030 and T033–T034 are mandatory US1 safety prerequisites and must be completed alongside US1 routing and observations before its checkpoint; remaining US2 status work follows. T033 and T034 may be developed against shared ports in parallel with US1 adapters, then integrated before T029 is demonstrated.
- US3 can develop tests and documentation independently after foundation; staging integration requires US1 and US2. Do not treat US3 security tasks as a reason to defer foundational access controls.
- Final validation requires all three stories. Physical staging tests require suitable hardware, eligible free-tier capacity and reviewed infrastructure; record unmet prerequisites rather than claiming success.

## Parallel Examples

- US1: T017, T018, T019 and T020 cover separate test files; T023 can proceed once ports exist.
- US2: T030, T031 and T032 cover separate test files; T034 can proceed independently of lease implementation.
- US3: T037, T038 and T039 cover separate test files; T041 can be drafted while staging configuration is designed.

## Implementation Strategy

Complete setup and foundation first, then deliver US1 with T033 and T034 as mandatory safety prerequisites before any connected state or real tunneled TV traffic; include authentication and fail-closed controls. Add US2 before presenting the system as a complete MVP; add US3 and execute final validation before private cloud release. Fake-gateway success alone is not proof of leak-free traffic or real-TV compatibility.

## Phase 7: Convergence

- [x] T049 Prevent route-lease activation unless the current GeoLite2 snapshot is checksum-verified and no more than 7 days old; invalidate stale snapshots after failed refreshes and add tests proving no traffic is permitted from stale or missing region data per FR-006, FR-009, and Constitution I. Verified lookup archive SHA-256 and embedded build timestamp gate lease lifetime; local runtime caps the nftables lease to expire before the 7-day freshness boundary. Covered by `tests/unit/geo-update.test.ts`, `tests/unit/confirmation-monitor.test.ts`, and `tests/e2e/connect-disconnect.test.ts`.
- [x] T050 Verify recent WireGuard peer handshake and tunnel health rather than treating interface presence and successful `wg show` as active; distinguish unavailable, inactive, and confirmed-active states and add adapter tests per FR-006, FR-011, and Constitution III. WireGuard observations now require a nonzero handshake no older than 180 seconds; unavailable observations remain errors and inactive peers cannot be acknowledged as connected. Covered by `tests/unit/agent-wireguard.test.ts`, `tests/integration/agent-protocol.test.ts`, and `tests/e2e/verified-control.test.ts`.
- [x] T051 Add a reproducible webOS application build/package target that emits a launchable install artifact with all referenced assets, and validate package contents and launch entrypoint in CI per FR-001 and the plan target-platform decision. `npm run package:webos` builds and creates a deterministic IPK with metadata, launch document, compiled screens, and CSS; CI runs the target. Covered by `tests/unit/webos-package.test.ts`, `tests/integration/webos-package.test.ts`, and `tests/e2e/webos-launch.test.ts`.
- [x] T052 Make staging rollback safe across database migration failures: define and enforce migration compatibility or a tested backup/restore gate, keep routed traffic blocked during recovery, and test that the previous application can use the recovered schema per SR-006 and the plan rollback decision. Staging snapshots PostgreSQL with mode 0600 before candidate startup, requires identical pinned database images, and restores before restarting prior services; failed restore retains the snapshot and leaves services stopped. Covered by `tests/unit/deploy-rollback.test.ts` and `tests/integration/migration-rollback.test.ts`.
- [ ] T053 Execute the opt-in namespace firewall harness and verify installed boot/restart behavior, IPv4/IPv6/DNS leak prevention, atomic update failure, and lease expiry on a disposable privileged Linux host; record sanitized results per SC-002 and FR-009 (partial).
- [ ] T054 Run Terraform format/init/validate and, after checking free-tier eligibility, perform a controlled staging deployment, live GeoLite2 verification, egress-region check, and deployment rollback; record costs and sanitized evidence per US3/AC4, SC-005, and SR-006 (partial).
- [ ] T055 Perform the five consecutive timed owner connect/disconnect trials on the LG TV, verifying region, health, local-CA trust, D-pad operation, and normal-route restoration each time; record sanitized durations and outcomes per SC-004 and US1/AC4 (partial).

## Phase 8: Convergence

- [X] T056 CRITICAL Fix `scripts/deploy-staging.sh` Compose helper to forward all command arguments, and test actual deployment, snapshot, failure, and restore command execution including failure paths per SR-006 and Constitution IV (contradicts).
- [X] T057 CRITICAL Invert the local gateway application dependency on infrastructure `RoutePolicy` by defining an application port and injecting the implementation at the composition boundary; verify architecture boundaries per Constitution III (contradicts).
- [X] T058 Reconcile persisted desired state and revision after local gateway restart or network recovery, requiring fresh gateway and geographic confirmation before restoring routes, and test recovery and opposing intents per FR-010 and US2/AC2 (partial).

## Phase 9: Convergence

- [X] T059 CRITICAL Remove the cold-connect handshake deadlock between the cloud operation dispatcher, gateway agent, and local gateway: accept and coordinate the pending command so the local peer can initiate a handshake, then require a fresh current-revision gateway handshake, tunnel probe, and region verification before reporting connected or enabling routes; add end-to-end cold-start and failure tests per FR-006, US1/AC1, and Constitution I (contradicts).
- [X] T060 Coordinate or deduplicate cloud status reads across confirmation, recovery, and TV status polling so normal operation stays within the 30 requests per minute limit while retaining fresh revision checks and fail-closed behavior; add a sustained-rate integration test covering the real polling pattern per FR-010, SR-001, and US2/AC1 (partial).

## Phase 10: Convergence

- [X] T061 CRITICAL Preserve connecting and disconnecting states until the matching current operation is confirmed; invalidate or reject cached and in-flight status responses from before an accepted or pending action, and test that a prior connected observation cannot overwrite disconnecting per FR-007, US1/AC2, and Constitution I (contradicts).
- [X] T062 Retry reconciliation of the same persisted revision and operation after confirmation monitoring stops or a transient network/probe failure clears, with fresh gateway and geographic confirmation before restoring routes; test failure, blocked state, and successful same-operation recovery per FR-010, US2/AC2, and T058 (partial).

## Phase 11: Convergence

- [X] T063 CRITICAL Show actionable error or degraded status when a pending operation fails or loses confirmation, and prevent cached or in-flight pre-action connected observations from reappearing after a failed request until current state is verified; add unit and end-to-end failure and stale-response tests per FR-008, US2/AC3, and Constitution I (contradicts).
- [X] T064 Reconcile or invalidate cached local operation outcomes when recovery succeeds or fails so repeated requests for the same persisted operation reflect the current result without duplicating state changes; test failed confirmation, same-operation recovery, and retry per FR-005, FR-010, and T062 (partial).

## Phase 12: Convergence

- [X] T065 CRITICAL Preserve an in-flight operation's revision when identical connect or disconnect requests are retried during cloud acceptance; deduplicate same-intent retries without interrupting confirmation while opposing intents still block and supersede safely, and add concurrent unit and end-to-end tests per FR-005, US1/AC3, and Constitution I (contradicts).

## Phase 13: Convergence

- [X] T066 Reconcile the persisted outcome of a current operation after a prior dispatch error and subsequent verified recovery, so repeated requests using its original idempotency key reflect the recovered state without unnecessarily blocking or duplicating changes; ensure stale revisions and unverified observations cannot complete it, and add PostgreSQL integration and end-to-end retry coverage per FR-005, FR-010, US1/AC3, and T064; host integration suite passed (11 files, 37 tests; 2 opt-in files skipped).
