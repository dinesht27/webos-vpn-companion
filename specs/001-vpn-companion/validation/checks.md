# Validation Record

Date: 2026-12-10

- Current sandbox run: `npm run lint`, `npm run typecheck`, `npm run build`, and `npm test` passed;
  unit suite: 53 tests across 19 files.
- Current sandbox run: `npm run test:e2e` passed, 12 tests across 4 files.
- Current non-Docker integration run passed 17 tests across the agent protocol, admission,
  control contract, local HTTPS-origin admission, status/health, and TV asset files. The
  privileged routing test is opt-in and was skipped (2 cases).
- Host `npm run test:integration`: **8 files, 31 tests passed; 2 opt-in files skipped**
  (`geo-live.test.ts` and `routing-policy.test.ts`). This includes the PostgreSQL
  credential-rotation, authorization, audit, and rate-limit tests for T037.
- `npm ls --depth=0` passed and confirmed exact workspace dependency versions. Local
  `npm audit --offline --audit-level=high` reported 0 vulnerabilities from cached metadata only;
  a current online `npm audit --audit-level=high` in CI/host remains required.
- `node scripts/check-sensitive-files.mjs` passed using its workspace-scan fallback because Git
  metadata is not exposed in this sandbox. The CI gitleaks action is configured but was not run
  locally.
- Staging Compose syntax validation passed with synthetic immutable image digests and placeholder
  paths; Docker containers were not started. The rollback wrapper's unit test uses a fake Docker
  executable. Firewall/namespace shell syntax passed; privileged routing behavior was not run.
- Terraform validation, privileged namespace tests, live GeoLite2 update, actual staging rollback
  and egress verification, and physical-TV trials remain pending. Exact host commands and
  evidence procedures are in [staging.md](staging.md). No real VPN or cloud deployment was
  performed.
