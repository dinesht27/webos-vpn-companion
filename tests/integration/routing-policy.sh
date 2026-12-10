#!/usr/bin/env bash
# Opt-in Linux kernel test. Requires root, iproute2, nftables, ping, and bash.
set -Eeuo pipefail
if [[ ${EUID} -ne 0 ]]; then echo 'Run as root.' >&2; exit 2; fi
for tool in ip nft ping sed; do command -v "$tool" >/dev/null || { echo "Missing required tool: $tool" >&2; exit 2; }; done

suffix="$$"
tv="vpn-tv-${suffix}"; gw="vpn-gw-${suffix}"; exitns="vpn-exit-${suffix}"; wan="vpn-wan-${suffix}"
namespaces=()
cleanup() { for ns in "${namespaces[@]}"; do ip netns del "$ns" 2>/dev/null || true; done; }
trap cleanup EXIT INT TERM
for ns in "$tv" "$gw" "$exitns" "$wan"; do ip netns add "$ns"; namespaces+=("$ns"); ip -n "$ns" link set lo up; done
ip link add tv0 type veth peer name lan0
ip link set tv0 netns "$tv"; ip link set lan0 netns "$gw"
ip link add wg0 type veth peer name wgpeer
ip link set wg0 netns "$gw"; ip link set wgpeer netns "$exitns"
ip link add wan0 type veth peer name wanpeer
ip link set wan0 netns "$gw"; ip link set wanpeer netns "$wan"

ip -n "$tv" link set tv0 address 02:00:00:00:00:21
ip -n "$tv" link set tv0 up
ip -n "$gw" link set lan0 up
ip -n "$gw" link set wg0 up
ip -n "$exitns" link set wgpeer up
ip -n "$gw" link set wan0 up
ip -n "$wan" link set wanpeer up
ip -n "$tv" addr add 192.0.2.2/24 dev tv0; ip -n "$gw" addr add 192.0.2.1/24 dev lan0
ip -n "$gw" addr add 10.77.0.1/24 dev wg0; ip -n "$exitns" addr add 10.77.0.2/24 dev wgpeer
ip -n "$exitns" addr add 203.0.113.2/24 dev wgpeer; ip -n "$gw" addr add 198.51.100.1/24 dev wan0
ip -n "$wan" addr add 198.51.100.2/24 dev wanpeer; ip -n "$wan" route add 192.0.2.0/24 via 198.51.100.1
ip -n "$exitns" route add 192.0.2.0/24 via 10.77.0.1
ip -n "$tv" route add default via 192.0.2.1
ip -n "$gw" route add 203.0.113.0/24 dev wg0
ip -n "$gw" route add default via 198.51.100.2
ip netns exec "$gw" sysctl -q -w net.ipv4.ip_forward=1
ip netns exec "$gw" sysctl -q -w net.ipv6.conf.all.forwarding=1

# Prove IPv6 and DNS are blocked when policy is unknown, even when a WAN route exists.
ip -n "$tv" -6 addr add fd00:1::2/64 dev tv0; ip -n "$gw" -6 addr add fd00:1::1/64 dev lan0
ip -n "$gw" -6 addr add 2001:db8::1/64 dev wan0; ip -n "$wan" -6 addr add 2001:db8::2/64 dev wanpeer
ip -n "$gw" -6 route add 2001:db8::/32 dev wan0; ip -n "$tv" -6 route add default via fd00:1::1
ip -n "$gw" -6 addr add fd00:77::1/64 dev wg0; ip -n "$exitns" -6 addr add fd00:77::2/64 dev wgpeer
ip -n "$gw" -6 route add fd00:77::/64 dev wg0; ip -n "$exitns" -6 route add fd00:1::/64 via fd00:77::1
ip -n "$wan" -6 route add fd00:1::/64 via 2001:db8::1
rendered=$(mktemp); trap 'rm -f "$rendered"; cleanup' EXIT INT TERM
sed -e 's/@TV_INTERFACE@/lan0/g' -e 's/@WG_INTERFACE@/wg0/g' "$(dirname "$0")/../../infra/wireguard/local-firewall.nft" > "$rendered"
ip netns exec "$gw" nft -c -f "$rendered"
ip netns exec "$gw" nft -f "$rendered"
ip netns exec "$wan" nft -f - <<'EOF'
table inet test_probe {
  chain wan_in {
    type filter hook prerouting priority 0; policy accept;
    ip saddr 192.0.2.2 counter name "tv_v4"
    ip6 saddr fd00:1::2 counter name "tv_v6"
  }
  counter tv_v4 {}
  counter tv_v6 {}
}
EOF

ip netns exec "$exitns" nft -f - <<'EOF'
table inet test_wg_probe {
  chain wg_in {
    type filter hook prerouting priority 0; policy accept;
    ip saddr 192.0.2.2 counter name "tv_v4"
    ip6 saddr fd00:1::2 counter name "tv_v6"
  }
  counter tv_v4 {}
  counter tv_v6 {}
}
EOF

wan_count() {
  ip netns exec "$wan" nft list counter inet test_probe "$1" | sed -n 's/.*packets \([0-9]*\).*/\1/p'
}
wg_count() {
  ip netns exec "$exitns" nft list counter inet test_wg_probe "$1" | sed -n 's/.*packets \([0-9]*\).*/\1/p'
}

[[ "$(wan_count tv_v4)" == "0" && "$(wan_count tv_v6)" == "0" ]] || { echo 'Initial WAN probe counter non-zero.' >&2; exit 1; }
ip netns exec "$tv" ping -n -c 1 -W 1 198.51.100.2 >/dev/null 2>&1 && { echo 'Unknown-state IPv4 traffic escaped.' >&2; exit 1; } || true
ip netns exec "$tv" ping -6 -n -c 1 -W 1 2001:db8::2 >/dev/null 2>&1 && { echo 'Unknown-state IPv6 traffic escaped.' >&2; exit 1; } || true
ip netns exec "$tv" bash -c 'echo x >/dev/udp/198.51.100.2/53' 2>/dev/null || true
[[ "$(wan_count tv_v4)" == "0" && "$(wan_count tv_v6)" == "0" ]] || { echo 'Unknown-state DNS or other traffic reached WAN.' >&2; exit 1; }

# A five-second test lease models kernel expiry; production uses a bounded 30-second lease.
ip netns exec "$gw" nft add element inet lg_vpn tunnel_v4 '{ 192.0.2.2 timeout 5s }'
ip netns exec "$gw" nft add element inet lg_vpn tunnel_tv_mac '{ 02:00:00:00:00:21 timeout 5s }'
wg_v4_before=$(wg_count tv_v4); wg_v6_before=$(wg_count tv_v6)
ip netns exec "$tv" ping -n -c 1 -W 1 203.0.113.2 >/dev/null
ip netns exec "$tv" ping -6 -n -c 1 -W 1 fd00:77::2 >/dev/null
ip netns exec "$tv" bash -c 'echo x >/dev/udp/203.0.113.53/53' 2>/dev/null || true
wg_v4_after=$(wg_count tv_v4); wg_v6_after=$(wg_count tv_v6)
[[ "$wg_v4_after" -gt "$wg_v4_before" && "$wg_v6_after" -gt "$wg_v6_before" ]] || { echo 'Confirmed tunnel policy did not forward.' >&2; exit 1; }
[[ "$(wan_count tv_v4)" == "0" && "$(wan_count tv_v6)" == "0" ]] || { echo 'Confirmed tunnel traffic leaked to WAN.' >&2; exit 1; }
sleep 6
wg_v4_before=$wg_v4_after; wg_v6_before=$wg_v6_after
ip netns exec "$tv" ping -n -c 1 -W 1 203.0.113.2 >/dev/null 2>&1 && { echo 'Expired tunnel lease still forwarded.' >&2; exit 1; } || true
ip netns exec "$tv" ping -6 -n -c 1 -W 1 fd00:77::2 >/dev/null 2>&1 && { echo 'Expired IPv6 tunnel lease still forwarded.' >&2; exit 1; } || true
[[ "$(wg_count tv_v4)" == "$wg_v4_before" && "$(wg_count tv_v6)" == "$wg_v6_before" ]] || { echo 'Traffic passed after tunnel lease expiry.' >&2; exit 1; }

ip netns exec "$gw" nft add element inet lg_vpn normal_v4 '{ 192.0.2.2 timeout 5s }'
ip netns exec "$gw" nft add element inet lg_vpn normal_tv_mac '{ 02:00:00:00:00:21 timeout 5s }'
ip netns exec "$tv" ping -n -c 1 -W 1 198.51.100.2 >/dev/null
ip netns exec "$tv" ping -6 -n -c 1 -W 1 2001:db8::2 >/dev/null
sleep 6
v4_before=$(wan_count tv_v4); v6_before=$(wan_count tv_v6)
ip netns exec "$tv" ping -n -c 1 -W 1 198.51.100.2 >/dev/null 2>&1 && { echo 'Expired normal-route lease still forwarded.' >&2; exit 1; } || true
ip netns exec "$tv" ping -6 -n -c 1 -W 1 2001:db8::2 >/dev/null 2>&1 && { echo 'Expired IPv6 normal-route lease still forwarded.' >&2; exit 1; } || true
[[ "$(wan_count tv_v4)" == "$v4_before" && "$(wan_count tv_v6)" == "$v6_before" ]] || { echo 'Traffic passed after normal-route lease expiry.' >&2; exit 1; }

echo 'PASS: unknown-state IPv4/IPv6/DNS blocked; tunnel lease forwarded only via WG and expired; normal-route lease expired.'
