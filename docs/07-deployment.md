# 7. Deployment

## Prototype & free personal-testing cloud layout

For free private testing and staging:

- **One free-tier Ubuntu 24.04 VM** in a South India region.
- **WireGuard gateway** on the VM.
- **Control API** on the same VM.
- **PostgreSQL** co-located on the same VM (via Docker Compose or local service) to avoid paid managed-database costs.
- **Caddy** for automatic, free Let's Encrypt HTTPS certificates.
- **Cloudflare Free** or **DuckDNS** for free DNS.
- **Cloud firewall** restricting SSH to your IP, HTTPS publicly, and WireGuard UDP to your home IP if known.

### Free personal-testing prerequisite

OCI Always Free in Hyderabad is one candidate if it is the tenancy home region and eligible
capacity is available. Verify the current resource limits, image eligibility, outbound-data
allowances, provider terms, and tenancy usage before creating resources. Free-tier availability
and zero charges are not guaranteed. See the [OCI Always Free documentation](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).

## Staging readiness and rollback

The Terraform and Compose files are review-only drafts. The staging command now takes a private
PostgreSQL custom-format snapshot before candidate startup. On failure it stops candidate API/agent
services, recreates the database from that snapshot, and starts the prior services only after a
successful restore. It first stops API/agent renewers and waits 31 seconds for the local 30-second
kernel route lease to expire. Keep the gateway blocked and retain the mode-0600 snapshot if restore or prior
service startup fails. Candidate and previous configurations must use the same immutable PostgreSQL
image. This software path has unit and database integration coverage; execute the staging, firewall,
local certificate trust, and real-device checks below before using it as a working VPN.

1. On a trusted private home LAN or optional dedicated NUC attachment, enroll the TV's static
   LAN IP and MAC in the gateway allowlist. To replace it, remove the old entry first; confirm
   the old TV is rejected before approving the new entry. IP/MAC addresses are spoofable and
   do not authenticate a device cryptographically.
2. Provision NUC/VM API tokens, WireGuard keys, and the MaxMind account and license key in
   root- or service-owned managed secret files with mode `0600`. Never place them in Git,
   example configuration, logs, screenshots, or the TV application. Use a trusted local CA
   for TV-to-NUC HTTPS and Caddy/Let's Encrypt for NUC-to-cloud HTTPS; verify TV trust.
3. Review the infrastructure plan, restricted administrator and WireGuard ingress, DNS, ACME
   reachability, data allowances, and a known-good prior firewall and service configuration.
   Review both the change and its rollback before applying; test outside production first.
4. On an interrupted change, retain default-deny TV forwarding. Restore the reviewed last-known
   safe firewall and service configuration, then verify tunnel state, egress region, DNS,
   IPv4 and IPv6 leak prevention, and health. Restore normal routing only following confirmed
   disconnect. Automatic rollback is implemented for failed tunnel connection and staged deployment,
   but host verification remains a release prerequisite.
5. Rotate compromised credentials immediately and follow the incident process in the security
   baseline. Do not delete Terraform state or other evidence as a substitute for remediation.

## Deployment stages

### Local

Run the API, PostgreSQL, and fake gateway. Complete unit and integration tests.

### Staging

Provision infrastructure with Terraform:

```bash
cd infra/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan
terraform apply
```

Review the plan before applying it.

### Production

Before production:

- Rotate staging credentials.
- Configure backups and alerts.
- Verify the disconnect path.
- Verify rollback.
- Confirm no secrets appear in logs.
- Confirm provider and streaming-service compliance.

Use this release flow:

```text
build -> scan -> publish -> deploy staging -> test -> approve -> deploy production
```

## CI checks

GitHub Actions should run:

```text
npm ci
npm run lint
npm run typecheck
npm test -- --coverage
npm run test:integration
terraform fmt -check
terraform validate
dependency vulnerability scan
secret scan
container image scan
```

Require these checks and code review through branch protection.
