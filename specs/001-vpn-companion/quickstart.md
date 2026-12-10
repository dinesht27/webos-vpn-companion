# Quickstart and Validation Guide

These commands are the implemented workspace interface. Local application code and the fake gateway can be exercised without paid services; Linux routing, cloud staging, and webOS hardware checks are separate gates.

## Prerequisites

Node.js LTS, npm, Docker with Compose, and a Linux host for network-namespace tests. For real acceptance, use a trusted home LAN with approved-TV IP/MAC admission (or an optional dedicated NUC attachment) and an eligible South India VM. Confirm free-tier capacity, quotas, DNS, local TV TLS trust, and compliant use before provisioning. Never put real keys or addresses in fixtures or logs.

## Local, no-cost validation

From the repository root:

```bash
npm ci
docker compose -f infra/docker/compose.yml up -d
npm run lint
npm run typecheck
npm run build
npm test
npm run test:integration
npm run test:e2e
```

Expected: isolated unit tests require no network; integration uses temporary PostgreSQL; E2E uses the fake gateway and covers connect/disconnect, repeated and conflicting operations, 20-second timeout, 30-second expiry, rejected credentials, health and region failure. All complete without paid services. Stop services with `docker compose -f infra/docker/compose.yml down`.

## Network and staging validation

Run the opt-in Linux network-namespace suite using the root command in [staging validation](validation/staging.md). It checks unknown-state IPv4/IPv6/DNS blocking, TV-MAC keyed IPv6 routing, tunnel-only forwarding, normal-route leases, and kernel expiry. On the host, also verify startup, process crash, network loss, rule-application failure and reboot behavior. Confirm a fresh correct-region observation allows only tunneled traffic, and a confirmed explicit disconnect restores the normal route. Verify requests that do not match the approved TV IP/MAC allowlist are rejected; document that spoofed IP/MAC identities are outside the trusted-LAN threat model; attempt invalid host/origin requests and unauthorized cloud control. Use synthetic data.

On an approved staging gateway and South India VM, review infrastructure and rollback procedures, provision within verified free-tier quotas, configure DNS and trusted HTTPS, then run connect/status/disconnect from the approved TV. Independently verify external egress, displayed health and stale-observation behavior. Test absent or incorrect geolocation data, unavailable API, gateway restart, and teardown/rollback. Observe that unknown state blocks assigned TV traffic; no UI claim alone proves a leak-free route. Verify redacted audit/log artifacts and run the project's secret and dependency scans before completion.

The VM and local gateway require separate credentials and managed secret storage; never place them in the TV application or checked-in files. Use the exact operator commands and evidence protocol in [staging validation](validation/staging.md). Production deployment requires separate review and approval under the project workflow.

## Host-only verification status

Terraform checks, optional live GeoLite2 download, privileged firewall tests, and physical-TV trials are tracked in [staging validation](validation/staging.md). Integration tests using Testcontainers require a host Docker daemon. The firewall installer and namespace harness are implemented but still require host execution and review; do not route real TV traffic until the firewall and device gates pass.

## Runtime entrypoints

After building and provisioning the reviewed secret files and configuration, the workspace exposes
`npm run db:migrate`, `npm run start:agent`, `npm run start:control`, and `npm run start:local`.
The local systemd unit requires `lg-vpn-firewall.service` and starts blocked. Rendered rules are
syntax-checked before installation; kernel expiry drops traffic if lease renewal stops. These
entrypoints do not establish that the real firewall, images, certificates, or TV are safe. Follow
the staged host procedures before enabling forwarding or starting a real tunnel.
