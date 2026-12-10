#!/usr/bin/env bash
set -euo pipefail

# Automates first-time setup of the South India Ubuntu 24.04 cloud VM.
# Usage:
#   ./scripts/setup-cloud-vm.sh --nuc-pub "<NUC_WIREGUARD_PUBLIC_KEY>" [--domain "<DOMAIN>"]

NUC_PUB=""
DOMAIN=""
WG_IFACE="${VPN_CLOUD_WG_INTERFACE:-wg-cloud}"
POSTGRES_IMAGE="${VPN_POSTGRES_IMAGE:-postgres:17.4-alpine}"
CADDY_IMAGE="${VPN_CADDY_IMAGE:-caddy:2.9.1-alpine}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --nuc-pub) NUC_PUB="${2:?Missing --nuc-pub value}"; shift 2 ;;
    --domain) DOMAIN="${2:?Missing --domain value}"; shift 2 ;;
    -h|--help)
      echo "Usage: $0 --nuc-pub <NUC_CLIENT_PUB> [--domain <DOMAIN>]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$NUC_PUB" ]]; then
  read -rp "Enter NUC WireGuard client public key (client.pub): " NUC_PUB
fi
[[ -n "$NUC_PUB" ]] || { echo "NUC WireGuard public key is required." >&2; exit 2; }

if [[ -z "$DOMAIN" ]]; then
  PUBLIC_IP=$(curl -4s --max-time 5 https://ifconfig.me || true)
  if [[ -n "$PUBLIC_IP" ]]; then
    DOMAIN="${PUBLIC_IP}.sslip.io"
  else
    read -rp "Enter public domain (e.g. <VM_PUBLIC_IP>.sslip.io): " DOMAIN
  fi
fi
[[ -n "$DOMAIN" ]] || { echo "Domain is required for Caddy TLS." >&2; exit 2; }

echo "==> 1. Ensuring 2 GB swapfile (safe on 1 GB Always Free VMs)"
if ! swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> 2. Installing Docker, WireGuard, and firewall persistence"
sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y \
  docker.io docker-compose-v2 wireguard wireguard-tools git iptables-persistent

echo "==> 3. Enabling IPv4 forwarding"
echo 'net.ipv4.ip_forward=1' | sudo tee /etc/sysctl.d/99-lg-vpn.conf >/dev/null
sudo sysctl --system >/dev/null

echo "==> 4. Opening 443/tcp and 51820/udp above OCI default REJECT rules"
sudo iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT
sudo iptables -C INPUT -p udp --dport 51820 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 1 -p udp --dport 51820 -j ACCEPT
sudo netfilter-persistent save || true

echo "==> 5. Generating WireGuard server keypair and $WG_IFACE.conf"
sudo install -d -o root -g root -m 0700 /etc/wireguard
if [[ ! -f /etc/wireguard/server.key ]]; then
  wg genkey | sudo tee /etc/wireguard/server.key | wg pubkey | sudo tee /etc/wireguard/server.pub >/dev/null
  sudo chmod 600 /etc/wireguard/server.key
fi
SERVER_KEY=$(sudo cat /etc/wireguard/server.key)
WAN_IF=$(ip route show default | awk '/default/{print $5; exit}')

sudo tee "/etc/wireguard/${WG_IFACE}.conf" >/dev/null <<EOF
[Interface]
Address = 10.77.0.1/24
ListenPort = 51820
MTU = 1420
PrivateKey = $SERVER_KEY
PostUp = iptables -t nat -A POSTROUTING -s 10.77.0.0/24 -o $WAN_IF -j MASQUERADE; iptables -I FORWARD 1 -i %i -j ACCEPT; iptables -I FORWARD 1 -o %i -j ACCEPT
PostDown = iptables -t nat -D POSTROUTING -s 10.77.0.0/24 -o $WAN_IF -j MASQUERADE; iptables -D FORWARD -i %i -j ACCEPT; iptables -D FORWARD -o %i -j ACCEPT

[Peer]
PublicKey = $NUC_PUB
AllowedIPs = 10.77.0.2/32
EOF
sudo chmod 600 "/etc/wireguard/${WG_IFACE}.conf"
unset SERVER_KEY

echo "==> 6. Generating VM secrets in /etc/lg-vpn/secrets"
sudo install -d -o root -g root -m 0700 /etc/lg-vpn /etc/lg-vpn/secrets /run/vpn-agent
if [[ ! -f /etc/lg-vpn/secrets/postgres-password ]]; then
  PG_PASS=$(openssl rand -hex 24)
  printf '%s' "$PG_PASS" | sudo tee /etc/lg-vpn/secrets/postgres-password >/dev/null
  printf 'postgresql://vpn_service:%s@127.0.0.1:5432/vpn_service' "$PG_PASS" | sudo tee /etc/lg-vpn/secrets/database-url >/dev/null
  unset PG_PASS
fi
if [[ ! -f /etc/lg-vpn/secrets/api-token ]]; then
  API_TOK=$(openssl rand -hex 32)
  printf '%s' "$API_TOK" | sudo tee /etc/lg-vpn/secrets/api-token >/dev/null
  unset API_TOK
fi
sudo chmod 0600 /etc/lg-vpn/secrets/*
sudo chown -R 0:0 /etc/lg-vpn/secrets /run/vpn-agent

echo "==> 7. Building pinned runtime container image"
NODE_IMG="node:24-bookworm-slim"
sudo docker pull "$NODE_IMG"
PKGS=$(sudo docker run --rm "$NODE_IMG" bash -lc 'apt-get update -qq && apt-cache policy wireguard-tools iproute2 nftables curl iptables | awk "/^[^ ]/{p=\$1} /Candidate:/{print p\"=\"\$2}"')
eval "$(echo "$PKGS" | awk -F'[=:]' '{gsub(/-/,"_",$1); printf "VER_%s=%s\n", toupper($1), $2"="$3}' | sed 's/==/=/')"

sudo docker build -f infra/docker/Dockerfile \
  --build-arg VPN_NODE_IMAGE="$NODE_IMG" \
  --build-arg VPN_WIREGUARD_TOOLS_VERSION="${VER_WIREGUARD_TOOLS#*=}" \
  --build-arg VPN_IPROUTE2_VERSION="${VER_IPROUTE2#*=}" \
  --build-arg VPN_NFTABLES_VERSION="${VER_NFTABLES#*=}" \
  --build-arg VPN_CURL_VERSION="${VER_CURL#*=}" \
  --build-arg VPN_IPTABLES_VERSION="${VER_IPTABLES#*=}" \
  -t lg-vpn-runtime:local .

echo "==> 8. Writing /etc/lg-vpn/staging.env and starting services"
sudo tee /etc/lg-vpn/staging.env >/dev/null <<EOF
VPN_POSTGRES_IMAGE=$POSTGRES_IMAGE
VPN_RUNTIME_IMAGE=lg-vpn-runtime:local
VPN_CADDY_IMAGE=$CADDY_IMAGE
VPN_SERVICE_USER=0:0
VPN_SECRET_DIRECTORY=/etc/lg-vpn/secrets
VPN_SOCKET_DIRECTORY=/run/vpn-agent
VPN_WG_DIRECTORY=/etc/wireguard
VPN_CLOUD_WG_INTERFACE=$WG_IFACE
VPN_DOMAIN=$DOMAIN
VPN_POSTGRES_PASSWORD_FILE=/etc/lg-vpn/secrets/postgres-password
EOF
sudo chmod 0600 /etc/lg-vpn/staging.env

sudo docker compose --env-file /etc/lg-vpn/staging.env -f infra/docker/staging-compose.yml --profile staging up -d
sudo docker compose --env-file /etc/lg-vpn/staging.env -f infra/docker/staging-compose.yml --profile staging ps

echo
echo "Cloud VM setup complete."
echo "VM WireGuard public key (for NUC wg-home.conf):"
sudo cat /etc/wireguard/server.pub
echo "Control API HTTPS domain: https://$DOMAIN"
echo "Health check (expect HTTP 401 without token):"
curl -sS -o /dev/null -w "HTTP %{http_code}\n" "https://$DOMAIN/health" || true
