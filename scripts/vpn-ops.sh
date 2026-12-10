#!/usr/bin/env bash
set -euo pipefail

# Daily operations helper for the NUC and South India Cloud VM.
# Usage:
#   ./scripts/vpn-ops.sh status [<CLOUD_DOMAIN_OR_IP>]
#   ./scripts/vpn-ops.sh start-nuc | stop-nuc | restart-nuc | logs-nuc
#   ./scripts/vpn-ops.sh start-cloud <VM_IP> | stop-cloud <VM_IP> | status-cloud <VM_IP>
#   ./scripts/vpn-ops.sh update-tv <TV_IP> <TV_MAC>

cmd="${1:-status}"
shift || true

case "$cmd" in
  status)
    echo "=== NUC systemd services ==="
    sudo systemctl is-active lg-vpn-firewall.service lg-vpn-local.service || true
    echo "=== NUC WireGuard ==="
    sudo wg show || true
    if [[ -n "${1:-}" ]]; then
      target="$1"
      [[ "$target" == http* ]] || target="https://${target}.sslip.io"
      echo "=== Cloud HTTPS health ($target) ==="
      curl -sS -o /dev/null -w "HTTP %{http_code}\n" "${target}/health" || true
    fi
    ;;
  start-nuc)
    sudo systemctl start lg-vpn-firewall.service lg-vpn-local.service
    sudo systemctl status lg-vpn-local.service --no-pager
    ;;
  stop-nuc)
    sudo systemctl stop lg-vpn-local.service lg-vpn-firewall.service
    sudo wg-quick down wg-home 2>/dev/null || true
    ;;
  restart-nuc)
    sudo systemctl restart lg-vpn-firewall.service lg-vpn-local.service
    sudo systemctl status lg-vpn-local.service --no-pager
    ;;
  logs-nuc)
    sudo journalctl -u lg-vpn-local.service -n 50 --no-pager
    ;;
  start-cloud)
    vm_ip="${1:?Usage: $0 start-cloud <VM_IP>}"
    ssh "ubuntu@${vm_ip}" "cd ~/webos-vpn-companion && sudo docker compose --env-file /etc/lg-vpn/staging.env -f infra/docker/staging-compose.yml --profile staging up -d && sudo docker compose --env-file /etc/lg-vpn/staging.env -f infra/docker/staging-compose.yml --profile staging ps"
    ;;
  stop-cloud)
    vm_ip="${1:?Usage: $0 stop-cloud <VM_IP>}"
    ssh "ubuntu@${vm_ip}" "cd ~/webos-vpn-companion && sudo docker compose --env-file /etc/lg-vpn/staging.env -f infra/docker/staging-compose.yml --profile staging down && sudo wg-quick down wg-cloud 2>/dev/null || true"
    ;;
  status-cloud)
    vm_ip="${1:?Usage: $0 status-cloud <VM_IP>}"
    ssh "ubuntu@${vm_ip}" "cd ~/webos-vpn-companion && sudo docker compose --env-file /etc/lg-vpn/staging.env -f infra/docker/staging-compose.yml --profile staging ps && sudo wg show || true"
    ;;
  update-tv)
    tv_ip="${1:?Usage: $0 update-tv <TV_IP> <TV_MAC>}"
    tv_mac="${2:?Usage: $0 update-tv <TV_IP> <TV_MAC>}"
    sudo sed -i "s/^VPN_TV_IP=.*/VPN_TV_IP=${tv_ip}/" /etc/lg-vpn/local.env
    sudo sed -i "s/^VPN_TV_MAC=.*/VPN_TV_MAC=${tv_mac}/" /etc/lg-vpn/local.env
    sudo systemctl restart lg-vpn-local.service
    sudo systemctl status lg-vpn-local.service --no-pager
    ;;
  *)
    echo "Unknown command: $cmd" >&2
    exit 2
    ;;
esac
