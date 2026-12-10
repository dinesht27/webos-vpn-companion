# Host and TV Verification Procedure

Status as of 2026-12-10: scripts and procedures are prepared. Kernel, cloud, geolocation-live,
and physical-TV steps below have not been executed. Do not interpret harness tests as proof of a
leak-free home gateway or a successful South India VPN deployment.

## Linux network-namespace firewall test (T020/T025)

Run from the repository root on a disposable Linux host with root privileges, `iproute2`,
`nftables`, `bash`, and `ping`. The harness creates and removes four temporary namespaces. It
loads the same rendered `local-firewall.nft` rules used by the installer, checks that unknown
state blocks IPv4/IPv6/DNS, checks IPv6 admission via the TV MAC, checks tunneled forwarding and
DNS use the WireGuard-side interface, and confirms both test tunnel and normal-route leases expire
in the kernel. Its test leases are
five seconds; production leases are capped at 30 seconds. It does not configure real WireGuard,
MaxMind data, a TV, or a public route.

```sh
sudo env "PATH=$PATH" VPN_RUN_PRIVILEGED_ROUTING=1 \
  ./node_modules/.bin/vitest run tests/integration/routing-policy.test.ts
```

The full integration suite leaves this test skipped unless the explicit variable above is set.
Expected output includes `PASS: unknown-state IPv4/IPv6/DNS blocked`. If the namespace, nftables,
or packet-counter assertions fail, retain the gateway in blocked mode and investigate before
enabling forwarding. Also inspect the rendered rules and test behavior with the exact installed
kernel and nftables versions.

## Firewall installation and restart/recovery review (T025/T042)

On the local gateway, create `/etc/lg-vpn/firewall.env` owned by root with mode `0600`; it contains
only reviewed interface names, for example `VPN_TV_INTERFACE=enp2s0` and
`VPN_WG_INTERFACE=wg-home`. Place the repository under `/opt/lg-vpn`, render/check the rules, and
review them before enabling the unit:

```sh
sudo install -d -o root -g root -m 0700 /etc/lg-vpn
sudo chmod 0600 /etc/lg-vpn/firewall.env
sudo /opt/lg-vpn/scripts/install-local-firewall.sh install
sudo nft list table inet lg_vpn
sudo nft list set inet lg_vpn tunnel_v4
sudo nft list set inet lg_vpn normal_v4
sudo install -o root -g root -m 0644 /opt/lg-vpn/infra/wireguard/lg-vpn-firewall.service /etc/systemd/system/
sudo install -o root -g root -m 0644 /opt/lg-vpn/infra/wireguard/local-gateway.service /etc/systemd/system/lg-vpn-local.service
sudo systemctl daemon-reload
sudo systemctl enable --now lg-vpn-firewall.service
sudo systemctl status lg-vpn-firewall.service
```

Before enabling forwarding, verify boot order, rule persistence after reboot, service-user secret
access, local-CA certificate paths, and nftables behavior. Exercise agent/application termination,
stale observations, invalid rule batches, restart, and confirmed disconnect. Confirm that a stale
or unknown state leaves both policy sets empty and that a failed rollback leaves the TV blocked.
Do not install the unit on the owner's working LAN until these tests pass on a disposable host.

## Terraform validation (T040)

Terraform is not installed in the current development sandbox. Run this in a temporary copy so
provider lock and cache files do not become accidental repository changes:

```sh
tfdir=$(mktemp -d)
cp infra/terraform/*.tf "$tfdir/"
terraform -chdir="$tfdir" init -backend=false -input=false
terraform -chdir="$tfdir" fmt -check
terraform -chdir="$tfdir" validate
rm -rf "$tfdir"
```

Review the plan, quotas, firewall ingress, and rollback separately. Do not run `terraform apply`
as part of validation.

## Live GeoLite2 City update (T047)

Provision MaxMind account and license values into separate service-owned files with mode `0600`.
Do not put either value in a command argument, terminal transcript, fixture, or log. Supply file
paths only:

```sh
VPN_GEO_LIVE_TEST=1 \
VPN_MAXMIND_ACCOUNT_FILE=/etc/lg-vpn/maxmind-account-id \
VPN_MAXMIND_LICENSE_FILE=/etc/lg-vpn/maxmind-license-key \
  npm run test:integration -- tests/integration/geo-live.test.ts
```

Record the verified database build timestamp/version, manifest SHA-256 comparison result, and
lookup behavior using sanitized output. Verify stale, missing, invalid-checksum, and unavailable
data all fail closed. Never record the account or license value.

## Staging API, deployment rollback, and egress (T040/T047)

On an eligible disposable Ubuntu 24.04 staging VM, set all required `VPN_*` variables to local
secret-file paths and immutable image digests, then validate without starting services:

```sh
docker compose --project-name vpn-staging -f infra/docker/staging-compose.yml \
  --profile staging config -q
```

After independent infrastructure review, run the rollback wrapper with two different, reviewed
Compose files and verify API/agent health, Caddy HTTPS, DB non-exposure, actual South India egress,
rollback health, and fail-closed routing throughout. The rollback wrapper is:

```sh
scripts/deploy-staging.sh CANDIDATE_COMPOSE PREVIOUS_REVIEWED_COMPOSE
```

Use sanitized status, timestamps, HTTP result codes, and egress-region evidence only. Do not copy
public IPs, credentials, private keys, or sensitive screenshots into validation records.

Before using the staging rollback wrapper, run its disposable PostgreSQL restore test on a host with
Docker available:

```sh
npx vitest run tests/integration/migration-rollback.test.ts
```

The test snapshots an ephemeral PostgreSQL database, simulates a destructive candidate schema, and
verifies that the old profile schema and data are usable after restore. The wrapper also requires
matching immutable PostgreSQL image references and waits for local route leases to expire before
restoring the database. Then run the wrapper with reviewed candidate and previous Compose files as
shown above.

## Physical LG webOS TV admission and usability (T043/T047)

On the approved TV and trusted home LAN (or optional dedicated NUC attachment), verify local-CA
HTTPS trust, hostname/origin handling, D-pad-only navigation, visible focus, and readable text at
the normal viewing distance. Remove the old TV's IP/MAC allowlist entry and verify immediate
rejection; add the replacement TV and verify admission. Record firmware/model in a non-identifying
form and sanitized outcome only.

The owner then performs **five consecutive timed trials**. For each trial, start a stopwatch at
Connect; stop when the TV shows confirmed connected with South India region and healthy gateway.
Record the elapsed seconds, then time Disconnect through confirmed disconnected and verified
normal-route restoration. Any failed, unconfirmed, wrong-region, unhealthy, or timed-out trial
fails the sequence; restore blocked mode, investigate, and restart all five trials. No connected
claim is accepted without current gateway confirmation and region/lease evidence. Do not include
personal data or sensitive screenshots in the evidence.

## Evidence record template

Record date/time, host OS/kernel/nftables versions, command outcome, test counts, sanitized error
code, and pass/fail. For TV trials, include the five durations and region/health outcomes. State
explicitly which checks were not run. Keep secrets and identifying network details out of Git.
