#!/usr/bin/env bash
set -euo pipefail

# Helper to switch the Intel NUC between Ubuntu GNOME Remote Desktop (Windows)
# and xrdp + XFCE (experimental LG Remote PC), or check status.
# Usage:
#   ./scripts/remote-desktop.sh status
#   ./scripts/remote-desktop.sh gnome
#   ./scripts/remote-desktop.sh xrdp-tv

cmd="${1:-status}"

case "$cmd" in
  status)
    echo "=== NUC Wi-Fi IP ==="
    ip -4 addr show wlp0s20f3 2>/dev/null | awk '/inet /{print $2}' || true
    echo "=== Listening RDP ports (3389/3390) ==="
    sudo ss -tlnp | grep -E '3389|3390' || true
    echo "=== Service status ==="
    systemctl is-active gnome-remote-desktop.service xrdp.service || true
    ;;
  gnome)
    sudo systemctl stop xrdp 2>/dev/null || true
    sudo systemctl disable xrdp 2>/dev/null || true
    sudo systemctl enable --now gnome-remote-desktop.service
    echo "GNOME Remote Desktop active (3389 Remote Login / 3390 Desktop Sharing)."
    ;;
  xrdp-tv)
    sudo systemctl stop gnome-remote-desktop.service 2>/dev/null || true
    if ! command -v startxfce4 >/dev/null 2>&1; then
      sudo apt-get update && sudo apt-get install -y xfce4 xfce4-goodies
    fi
    cat > ~/.xsession <<'EOF'
unset DBUS_SESSION_BUS_ADDRESS
unset XDG_RUNTIME_DIR
exec startxfce4
EOF
    chmod +x ~/.xsession
    sudo sed -i 's/^port=3389$/port=tcp:\/\/0.0.0.0:3389/' /etc/xrdp/xrdp.ini
    sudo sed -i 's/^security_layer=.*/security_layer=rdp/' /etc/xrdp/xrdp.ini
    sudo sed -i 's/^crypt_level=.*/crypt_level=none/' /etc/xrdp/xrdp.ini
    sudo sed -i 's/^#\?max_bpp=.*/max_bpp=24/' /etc/xrdp/xrdp.ini
    sudo sed -i 's/^#\?use_compression=.*/use_compression=no/' /etc/xrdp/xrdp.ini
    sudo systemctl enable --now xrdp
    sudo systemctl restart xrdp
    echo "xrdp active on 3389."
    ;;
  *)
    echo "Usage: $0 [status|gnome|xrdp-tv]" >&2
    exit 2
    ;;
esac
