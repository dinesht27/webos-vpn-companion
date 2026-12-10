# 10. Cloud VM and Intel NUC Provisioning Guide

This guide documents the complete, reproducible provisioning steps for the two
machines in the system:

1. **South India Cloud VM** (Oracle Cloud Always Free — Hyderabad)
2. **Home Intel NUC** (Ubuntu Linux local gateway + WireGuard client)

Automated setup scripts (`scripts/setup-nuc-gateway.sh` and
`scripts/setup-cloud-vm.sh`) replace manual command-by-command setup.

---

## Part 1: Oracle Cloud (OCI) Always Free VM Setup ($0)

### 1.1 Account and Home Region
- Sign up at `cloud.oracle.com/free`.
- **Critical:** Select **India South (Hyderabad) (`ap-hyderabad-1`)** as your
  **Home Region** during signup. OCI locks Home Region permanently, and Always
  Free VMs only run in your Home Region.
- Stay on the Free Tier (Always Free includes `VM.Standard.E2.1.Micro` or
  `VM.Standard.A1.Flex`, 46.6 GB default boot volume, and **10 TB/month**
  outbound bandwidth).

### 1.2 Virtual Cloud Network (VCN)
Create the VCN *before* launching the instance so public IP assignment is enabled:

1. Open **Networking -> Virtual cloud networks -> Start VCN Wizard**.
2. Choose **Create VCN with Internet Connectivity**.
3. Name it `lg-vpn-vcn` and click **Next -> Create**.
4. Open `lg-vpn-vcn` -> **Security Lists** -> **default security list** ->
   **Add Ingress Rules**:
   - `0.0.0.0/0` | **TCP** | Destination Port `443` (Caddy HTTPS / Control API)
   - `0.0.0.0/0` | **UDP** | Destination Port `51820` (WireGuard)
   - Keep `22/tcp` for SSH (restrict to your home IP if desired).

### 1.3 Compute Instance
1. Open **Compute -> Instances -> Create Instance** (e.g., `vpn-gw-hyd-01`).
2. **Image:** `Canonical Ubuntu 24.04`.
3. **Shape:** Always Free-eligible (`VM.Standard.A1.Flex` or `VM.Standard.E2.1.Micro`).
4. **Networking:** Select existing VCN `lg-vpn-vcn` and `public subnet-lg-vpn-vcn`,
   and enable **Automatically assign public IPv4 address**.
5. **SSH Keys:** Paste one single line from `~/.ssh/id_ed25519.pub` on your NUC.
6. Leave Shielded Instance, Confidential Computing, and extra block volumes off.

### 1.4 Important OCI Ubuntu Gotchas
- **Host `iptables` blocks non-SSH ports by default:** OCI Ubuntu images include
  a `REJECT` rule in `INPUT` and `FORWARD`. Always insert rules at **position 1**
  (`iptables -I INPUT 1 ...` and `iptables -I FORWARD 1 ...`), never append with `-A`.
- **1 GB RAM micro VMs:** Add a 2 GB `/swapfile` before running `docker build`.
- **Jumbo MTU:** Set `MTU = 1420` in `wg-cloud.conf` to avoid fragmentation.

---

## Part 2: Free DNS and HTTPS (No DuckDNS Signup Needed)

Caddy automatically obtains free Let's Encrypt HTTPS certificates when given a
hostname pointing to the VM's public IP:

- **Zero-signup option:** `<VM_PUBLIC_IP>.sslip.io` (resolves automatically to
  `<VM_PUBLIC_IP>`).
- **Custom subdomain option:** DuckDNS (`duckdns.org`) or Cloudflare Free.

---

## Part 3: Free MaxMind GeoLite2 City Setup ($0)

GeoLite2 City is required to verify **South India** subdivision/state egress
locally without external per-request API calls:

1. Create a free account at MaxMind and generate a **GeoLite2 License Key**.
2. Save your **Account ID** and **License Key** encrypted at rest on the NUC
   using `systemd-creds` (prompted hidden, never echoed to terminal history):

```bash
sudo install -d -o root -g root -m 0700 /etc/credstore.encrypted
read -rsp "MaxMind Account ID: " v && echo && printf '%s' "$v" | sudo systemd-creds encrypt - /etc/credstore.encrypted/maxmind-account-id && unset v
read -rsp "MaxMind License Key: " v && echo && printf '%s' "$v" | sudo systemd-creds encrypt - /etc/credstore.encrypted/maxmind-license-key && unset v
```

`systemd` decrypts `LoadCredentialEncrypted=` files **only into RAM**
(`$CREDENTIALS_DIRECTORY`) with `0400` permissions.

---

## Part 4: Automated Setup Order

### Step A — Run on the Intel NUC (generate client key & build)
```bash
git clone <YOUR_PRIVATE_REPO_URL>
cd webos-vpn-companion
chmod +x scripts/setup-nuc-gateway.sh
./scripts/setup-nuc-gateway.sh
```

Copy the printed **NUC client public key** (`client.pub`).

### Step B — Run on the Hyderabad Cloud VM (one command)
Add a read-only GitHub Deploy Key from the VM (`~/.ssh/id_ed25519.pub`), clone
the repo, and run:

```bash
git clone <YOUR_PRIVATE_REPO_URL>
cd webos-vpn-companion
chmod +x scripts/setup-cloud-vm.sh
./scripts/setup-cloud-vm.sh --nuc-pub "<NUC_CLIENT_PUB>"
```

This single script creates swap, installs Docker/WireGuard, configures `iptables`
at position 1, writes `/etc/wireguard/wg-cloud.conf`, generates `/etc/lg-vpn/secrets/*`,
builds `lg-vpn-runtime:local`, and starts `infra/docker/staging-compose.yml`.

Copy the printed **VM WireGuard public key** (`server.pub`).

### Step C — Finish NUC WireGuard Config
Re-run the NUC script with the VM's `server.pub` and `<VM_PUBLIC_IP>:51820`:

```bash
./scripts/setup-nuc-gateway.sh \
  --server-pub "<VM_SERVER_PUB>" \
  --endpoint "<VM_PUBLIC_IP>:51820"
```

---

## Part 5: Verification Commands

1. **Test NUC kernel firewall & leak blocking (`T053`):**
   ```bash
   sudo env "PATH=$PATH" VPN_RUN_PRIVILEGED_ROUTING=1 \
     ./node_modules/.bin/vitest run tests/integration/routing-policy.test.ts
   ```

2. **Test live GeoLite2 City download using RAM-only `systemd-creds`:**
   ```bash
   sudo systemd-run --wait --pty \
     -p WorkingDirectory="$PWD" \
     -p LoadCredentialEncrypted=maxmind-account-id:/etc/credstore.encrypted/maxmind-account-id \
     -p LoadCredentialEncrypted=maxmind-license-key:/etc/credstore.encrypted/maxmind-license-key \
     -E VPN_GEO_LIVE_TEST=1 \
     /bin/bash -lc 'VPN_MAXMIND_ACCOUNT_FILE="$CREDENTIALS_DIRECTORY/maxmind-account-id" VPN_MAXMIND_LICENSE_FILE="$CREDENTIALS_DIRECTORY/maxmind-license-key" ./node_modules/.bin/vitest run tests/integration/geo-live.test.ts'
   ```

3. **Smoke-test the WireGuard tunnel (run `down` afterward):**
   ```bash
   # On VM:  sudo wg-quick up wg-cloud
   # On NUC: sudo wg-quick up wg-home && curl -4s https://1.1.1.1/cdn-cgi/trace | grep -E 'ip=|loc='
   # On NUC: sudo wg-quick down wg-home
   # On VM:  sudo wg-quick down wg-cloud
   ```

## Part 6: Should the Cloud VM Stay Running or Be Stopped?

- **Oracle Cloud Always Free is $0 whether it runs 24/7 or 1 hour/day** (up to 10 TB/month outbound bandwidth).
- Keeping the VM running 24/7 is **recommended** because it uses negligible resources and means your TV works immediately whenever you pick up the remote—without needing to SSH into the cloud first.
- If you ever want to stop or restart the services cleanly without remembering Docker commands, use the operations helper:

```bash
./scripts/vpn-ops.sh status <VM_PUBLIC_IP>
./scripts/vpn-ops.sh stop-cloud <VM_PUBLIC_IP>
./scripts/vpn-ops.sh start-cloud <VM_PUBLIC_IP>
./scripts/vpn-ops.sh stop-nuc
./scripts/vpn-ops.sh start-nuc
./scripts/vpn-ops.sh update-tv <TV_IP> <TV_MAC>
```

### Important `/opt/lg-vpn` & `systemd` Note
- Always **copy** the repository to `/opt/lg-vpn` (`root:root`, `a+rX`) rather than symlinking into `/home/<user>`—`systemd` services with `CAP_NET_ADMIN` drop `CAP_DAC_READ_SEARCH` and cannot traverse `0700` home directories.
- `scripts/setup-nuc-gateway.sh --install-systemd` automates this copy, TLS cert generation, `firewall.env`, `local.env`, `systemd-creds` wiring, and service startup in one command.
