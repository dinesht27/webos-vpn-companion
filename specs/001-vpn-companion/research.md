# Research: Single-Profile VPN Companion

## Trusted local control

**Decision**: The TV connects over HTTPS to a gateway on a trusted private home LAN or dedicated NUC attachment. The operator explicitly admits the TV using a static LAN IP and MAC allowlist; the gateway rejects requests that do not match the configured admission rules. The TV stores no secrets. The gateway authenticates to the cloud using a rotatable credential held in an OS-managed secret store. Local HTTPS uses a certificate trusted by the target TV; validate this on the actual webOS version before release. Lock down DNS rebinding, permitted origin/host, methods and cross-origin requests.

**Rationale**: The TV cannot contain credentials, so a MAC address or IP address cannot prove cryptographic device identity. The private home network and its operator are the MVP trust boundary. IP and MAC addresses are spoofable, so the allowlist does not establish cryptographic TV identity or protect against malicious local peers.

**Alternatives considered**: An isolated attachment would reduce exposure to local peers but is not required by the approved MVP; a secret in the app is prohibited; approval on another device for every action differs from the selected interaction. If the trusted LAN assumption or trusted local TLS cannot be established, stop and revise the design. The local gateway authenticates to the cloud independently of the TV allowlist.

## Routing and observation

**Decision**: Configure boot-persistent local default-deny forwarding for TV IPv4, IPv6 and DNS; allow TV egress via the VPN only while an independently enforced local 30-second confirmation lease is valid. The IPv4 lease matches the statically admitted TV address; the IPv6 lease matches its admitted MAC and permits only the WireGuard interface while connected. The normal-route lease is installed only after confirmed disconnect and is also bounded. Deny bypass and direct DNS. On explicit disconnect, retain block until the gateway confirms tunnel teardown, then atomically restore ordinary routing. On startup, crash, uncertain rules or state, enter blocked state. The cloud agent controls the exit via an application port; the local gateway controls the client tunnel and firewall via separate ports and privileged, narrowly scoped adapters.

**Rationale**: The cloud VM cannot prevent a local fallback. Interface-up or handshake alone does not demonstrate usable egress. Probe the actual tunneled path every 10 seconds with a 5-second timeout and apply an independently expiring monotonic local lease; the UI also expires displayed confirmation at 30 seconds. Fail immediately on explicit failure. Gate physical releases on crash, reboot, IPv6, DNS, policy and loss tests.

**Alternatives considered**: Routing rules installed only after tunnel activation (unsafe at boot); cloud-only kill switch (cannot protect local path); handshake-only health (insufficient evidence).

## Region verification

**Decision**: Compare configured gateway region with the observed public exit IP obtained through the tunnel and a locally installed, periodically updated free geolocation database, using an adapter. Match a documented South India state/territory allowlist: Andhra Pradesh, Telangana, Karnataka, Kerala, Tamil Nadu, Puducherry and Lakshadweep. Cache the signed/verified database update, not successful observations, and conduct a fresh lookup per observation. Treat absent, stale, inconclusive or conflicting data as unverified. Pin the database source/version and verify its current license, update policy and cost before deployment.

**Rationale**: Local lookup avoids requiring a paid API or leaking the exit IP to a lookup service; location databases are approximate and may reject a legitimate cloud IP. [MaxMind notes geolocation accuracy varies](https://support.maxmind.com/knowledge-base/articles/maxmind-geolocation-accuracy). Geolocation is evidence, not proof of physical location.

**Alternatives considered**: Trust configured location alone (fails clarification); commercial online lookup (cost and availability); silently treating unknown location as connected (unsafe).

## Cloud and TLS

**Decision**: A single eligible Ubuntu 24.04 free-tier VM in South India hosts API, agent, PostgreSQL, Caddy and WireGuard. Bind database and internal agent interfaces privately, restrict SSH, HTTPS and WireGuard ingress, and preserve local/staging separation. For example OCI Always Free compute requires the tenancy's home region and available capacity; check current quotas and terms before provisioning. Caddy uses public DNS plus an ACME challenge and free certificates; for HTTP/TLS-ALPN challenges arrange the required public ports.

**Rationale**: Co-location limits cost; [OCI's Always Free rules](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) and [Caddy's automatic HTTPS documentation](https://caddyserver.com/docs/automatic-https) set external prerequisites. No free capacity or absence of charges is guaranteed.

**Alternatives considered**: Paid managed services (contrary to scope); treating co-location as production resilience (not suitable). Rotate credentials, review infrastructure and rollback, and verify limits before deployment.

## Testing and timeouts

**Decision**: Use Vitest for isolated domain and application tests, Testcontainers for PostgreSQL integration, Compose with fake gateway for local E2E, and a Linux network-namespace suite plus controlled staging for real forwarding and tunnel checks. Use 20-second operation timeout; reconcile late results by revision, not by accepting stale completion. Local test paths cost $0. Pin all dependencies via lockfile and run lint, typecheck, unit, integration, E2E and secret/vulnerability scans in CI.

**Alternatives considered**: Real cloud for routine tests (cost and instability); fake-only leak tests (cannot establish real routing safety).
