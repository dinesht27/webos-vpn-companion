#!/usr/bin/env bash
set -euo pipefail

# Automates first-time setup of the home Intel NUC Ubuntu gateway.
# Usage:
#   ./scripts/setup-nuc-gateway.sh \
#     [--server-pub <VM_SERVER_PUB>] \
#     [--endpoint <VM_PUBLIC_IP:51820>] \
#     [--cloud-url <https://DOMAIN>] \
#     [--tv-ip <TV_IP>] \
#     [--tv-mac <TV_MAC>] \
#     [--install-systemd]

SERVER_PUB=""
ENDPOINT=""
CLOUD_URL=""
TV_IP="${VPN_TV_IP:-192.168.1.250}"
TV_MAC="${VPN_TV_MAC:-02:00:00:00:00:01}"
WG_IFACE="${VPN_WG_INTERFACE:-wg-home}"
INSTALL_SYSTEMD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --server-pub) SERVER_PUB="${2:?Missing --server-pub value}"; shift 2 ;;
    --endpoint) ENDPOINT="${2:?Missing --endpoint value}"; shift 2 ;;
    --cloud-url) CLOUD_URL="${2:?Missing --cloud-url value}"; shift 2 ;;
    --tv-ip) TV_IP="${2:?Missing --tv-ip value}"; shift 2 ;;
    --tv-mac) TV_MAC="${2:?Missing --tv-mac value}"; shift 2 ;;
    --install-systemd) INSTALL_SYSTEMD=1; shift ;;
    -h|--help)
      echo "Usage: $0 [--server-pub <KEY>] [--endpoint <IP:51820>] [--cloud-url <HTTPS_URL>] [--tv-ip <IP>] [--tv-mac <MAC>] [--install-systemd]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

echo "==> 1. Installing Node.js 24 LTS, iproute2, nftables, and WireGuard"
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) === 24 ? 0 : 1)'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iproute2 nftables wireguard wireguard-tools openssl

echo "==> 2. Installing dependencies, building workspace, and packaging webOS IPK"
npm ci --ignore-scripts
npm run build
npm run package:webos

echo "==> 3. Generating NUC WireGuard client keypair"
sudo install -d -o root -g root -m 0700 /etc/wireguard
if [[ ! -f /etc/wireguard/client.key ]]; then
  wg genkey | sudo tee /etc/wireguard/client.key | wg pubkey | sudo tee /etc/wireguard/client.pub >/dev/null
  sudo chmod 600 /etc/wireguard/client.key
fi

if [[ -n "$SERVER_PUB" && -n "$ENDPOINT" ]]; then
  echo "==> 4. Writing /etc/wireguard/${WG_IFACE}.conf"
  CLIENT_KEY=$(sudo cat /etc/wireguard/client.key)
  sudo tee "/etc/wireguard/${WG_IFACE}.conf" >/dev/null <<EOF
[Interface]
Address = 10.77.0.2/24
PrivateKey = $CLIENT_KEY
DNS = 1.1.1.1

[Peer]
PublicKey = $SERVER_PUB
Endpoint = $ENDPOINT
AllowedIPs = 0.0.0.0/0
PersistentKeepalive = 25
EOF
  sudo chmod 600 "/etc/wireguard/${WG_IFACE}.conf"
  unset CLIENT_KEY
fi

echo "==> 5. Encrypting credentials with systemd-creds (optional)"
sudo install -d -o root -g root -m 0700 /etc/credstore.encrypted
if [[ ! -f /etc/credstore.encrypted/maxmind-account-id || ! -f /etc/credstore.encrypted/maxmind-license-key ]]; then
  read -rp "Configure encrypted MaxMind credentials now? [y/N]: " CONFIG_MM
  if [[ "$CONFIG_MM" =~ ^[Yy]$ ]]; then
    read -rsp "MaxMind Account ID (hidden): " MM_ID && echo
    printf '%s' "$MM_ID" | sudo systemd-creds encrypt - /etc/credstore.encrypted/maxmind-account-id
    unset MM_ID
    read -rsp "MaxMind License Key (hidden): " MM_KEY && echo
    printf '%s' "$MM_KEY" | sudo systemd-creds encrypt - /etc/credstore.encrypted/maxmind-license-key
    unset MM_KEY
  fi
fi

if [[ ! -f /etc/credstore.encrypted/cloud-api-token && -n "$ENDPOINT" ]]; then
  VM_IP="${ENDPOINT%%:*}"
  read -rp "Fetch and encrypt cloud API token from ubuntu@${VM_IP} now? [y/N]: " FETCH_TOK
  if [[ "$FETCH_TOK" =~ ^[Yy]$ ]]; then
    ssh "ubuntu@${VM_IP}" "sudo cat /etc/lg-vpn/secrets/api-token" | \
      sudo systemd-creds encrypt - /etc/credstore.encrypted/cloud-api-token
  fi
fi

if [[ "$INSTALL_SYSTEMD" -eq 1 ]]; then
  echo "==> 6. Installing /opt/lg-vpn, TLS cert, firewall.env, local.env, and systemd units"
  LAN_IF=$(ip route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++){if($i=="dev") dev=$(i+1)}} END{print dev}')
  NUC_IP=$(ip route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++){if($i=="src") ip=$(i+1)}} END{print ip}')
  [[ -n "$LAN_IF" && -n "$NUC_IP" ]] || { echo "Unable to detect LAN interface and NUC IP." >&2; exit 1; }
  if [[ -z "$CLOUD_URL" && -n "$ENDPOINT" ]]; then
    CLOUD_URL="https://${ENDPOINT%%:*}.sslip.io"
  fi
  [[ -n "$CLOUD_URL" ]] || { echo "--cloud-url is required with --install-systemd." >&2; exit 2; }

  sudo install -d -o root -g root -m 0700 /etc/lg-vpn /etc/lg-vpn/tls
  if [[ ! -f /etc/lg-vpn/tls/local.key || ! -f /etc/lg-vpn/tls/local.crt ]]; then
    sudo openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
      -keyout /etc/lg-vpn/tls/local.key \
      -out /etc/lg-vpn/tls/local.crt \
      -subj "/CN=${NUC_IP}" \
      -addext "subjectAltName=IP:${NUC_IP}"
    sudo chmod 0600 /etc/lg-vpn/tls/local.key
    sudo chmod 0644 /etc/lg-vpn/tls/local.crt
  fi

  sudo rm -rf /opt/lg-vpn
  sudo mkdir -p /opt/lg-vpn
  sudo cp -a . /opt/lg-vpn/
  sudo chown -R root:root /opt/lg-vpn
  sudo chmod -R a+rX /opt/lg-vpn

  sudo tee /etc/lg-vpn/firewall.env >/dev/null <<EOF
VPN_TV_INTERFACE=$LAN_IF
VPN_WG_INTERFACE=$WG_IFACE
EOF
  sudo chmod 0600 /etc/lg-vpn/firewall.env

  sudo tee /etc/lg-vpn/local.env >/dev/null <<EOF
VPN_TV_IP=$TV_IP
VPN_TV_MAC=$TV_MAC
VPN_LAN_INTERFACE=$LAN_IF
VPN_LOCAL_ADDRESS=$NUC_IP
VPN_LOCAL_PORT=8443
VPN_LOCAL_HOST=${NUC_IP}:8443
VPN_LOCAL_ORIGIN=https://${NUC_IP}:8443
VPN_WG_INTERFACE=$WG_IFACE
VPN_EGRESS_PROBE_URL=https://1.1.1.1/cdn-cgi/trace
VPN_CLOUD_URL=$CLOUD_URL
VPN_TLS_KEY_FILE=/etc/lg-vpn/tls/local.key
VPN_TLS_CERT_FILE=/etc/lg-vpn/tls/local.crt
VPN_TV_ASSET_DIRECTORY=/opt/lg-vpn/apps/webos-tv/dist
EOF
  sudo chmod 0600 /etc/lg-vpn/local.env

  sudo install -o root -g root -m 0644 /opt/lg-vpn/infra/wireguard/lg-vpn-firewall.service /etc/systemd/system/
  sudo install -o root -g root -m 0644 /opt/lg-vpn/infra/wireguard/local-gateway.service /etc/systemd/system/lg-vpn-local.service
  sudo install -d -o root -g root -m 0755 /etc/systemd/system/lg-vpn-local.service.d
  sudo tee /etc/systemd/system/lg-vpn-local.service.d/override.conf >/dev/null <<'EOF'
[Service]
User=root
Group=root
ProtectHome=false
LoadCredentialEncrypted=cloud-api-token:/etc/credstore.encrypted/cloud-api-token
LoadCredentialEncrypted=maxmind-account-id:/etc/credstore.encrypted/maxmind-account-id
LoadCredentialEncrypted=maxmind-license-key:/etc/credstore.encrypted/maxmind-license-key
Environment=VPN_API_TOKEN_FILE=%d/cloud-api-token
Environment=VPN_MAXMIND_ACCOUNT_FILE=%d/maxmind-account-id
Environment=VPN_MAXMIND_LICENSE_FILE=%d/maxmind-license-key
EOF

  sudo systemctl daemon-reload
  sudo systemctl enable --now lg-vpn-firewall.service lg-vpn-local.service
  sudo systemctl status lg-vpn-firewall.service lg-vpn-local.service --no-pager
fi

echo
echo "NUC gateway setup complete."
echo "NUC WireGuard client public key (for cloud VM setup):"
sudo cat /etc/wireguard/client.pub
echo "Packaged webOS IPK: $PWD/build/webos/org.example.vpncompanion_0.1.0_all.ipk"
