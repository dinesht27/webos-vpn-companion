#!/bin/sh
# Install or block the reviewed local TV firewall. Run as root on the gateway.
set -eu

valid_interface() { printf '%s' "$1" | grep -Eq '^[a-zA-Z0-9_.-]{1,15}$'; }
: "${VPN_TV_INTERFACE:?Set VPN_TV_INTERFACE in the root-owned firewall environment file}"
: "${VPN_WG_INTERFACE:?Set VPN_WG_INTERFACE in the root-owned firewall environment file}"
valid_interface "$VPN_TV_INTERFACE" || { echo 'Invalid TV interface name.' >&2; exit 2; }
valid_interface "$VPN_WG_INTERFACE" || { echo 'Invalid WireGuard interface name.' >&2; exit 2; }

nft_bin=${NFT_BIN:-/usr/sbin/nft}
template=${VPN_FIREWALL_TEMPLATE:-"$(dirname "$0")/../infra/wireguard/local-firewall.nft"}
[ -x "$nft_bin" ] || { echo 'nft executable not found.' >&2; exit 1; }
mode=${1:-install}
if [ "$mode" = block ]; then
  printf '%s\n' 'flush set inet lg_vpn tunnel_v4' 'flush set inet lg_vpn normal_v4' 'flush set inet lg_vpn tunnel_tv_mac' 'flush set inet lg_vpn normal_tv_mac' | "$nft_bin" -f -
elif [ "$mode" = install ]; then
  if "$nft_bin" list table inet lg_vpn >/dev/null 2>&1; then
    printf '%s\n' 'flush set inet lg_vpn tunnel_v4' 'flush set inet lg_vpn normal_v4' 'flush set inet lg_vpn tunnel_tv_mac' 'flush set inet lg_vpn normal_tv_mac' | "$nft_bin" -f -
  else
    [ -r "$template" ] || { echo 'Firewall template unavailable.' >&2; exit 1; }
    rendered=$(mktemp)
    trap 'rm -f "$rendered"' EXIT HUP INT TERM
    sed -e "s/@TV_INTERFACE@/$VPN_TV_INTERFACE/g" -e "s/@WG_INTERFACE@/$VPN_WG_INTERFACE/g" "$template" > "$rendered"
    "$nft_bin" -c -f "$rendered"
    "$nft_bin" -f "$rendered"
  fi
else
  echo 'Usage: install-local-firewall.sh [install|block]' >&2
  exit 2
fi
