# 11. LG webOS TV Specifications and Setup Guide

This guide covers LG TV compatibility, network settings, installing the webOS
`.ipk` application, and running the final 5-trial acceptance check (`T055`).

---

## 1. LG TV Requirements & Specs

| Requirement | Supported / Expected |
|---|---|
| **OS** | LG webOS TV (webOS 4.0 through webOS 24+) |
| **Network** | Same home LAN / subnet as your Intel NUC |
| **IP Assignment** | Static DHCP reservation on your home router (so the TV IP never changes) |
| **Default Gateway** | Set to the Intel NUC's LAN IP (in **Advanced Network Settings**) |
| **App Package** | `build/webos/org.example.vpncompanion_0.1.0_all.ipk` (built by `npm run package:webos`) |
| **Secrets on TV** | **None.** Zero keys, passwords, or tokens are stored on the TV |
| **Navigation** | Standard LG Magic Remote / IR D-pad (`Up`, `Down`, `Left`, `Right`, `OK/Enter`, `Back`) |

### Why the TV routes through the NUC
LG webOS sandboxes third-party apps and does not allow them to open a
system-wide WireGuard tunnel. Pointing the TV's **Gateway** IP to the Intel NUC
lets the NUC enforce fail-closed `nftables` rules and route Hotstar / TV
traffic through the South India WireGuard tunnel when connected.

---

## 2. Check Your LG TV Details (One Time)

On your LG TV:
1. Open **Settings -> All Settings -> General -> Network -> Wi-Fi Connection** (or **Wired Connection**).
2. Open **Advanced Wi-Fi Settings** (or **Edit**).
3. Note the **IP Address** and **MAC Address**.
4. *(Recommended)* In your home router admin page, add a **DHCP Static Lease**
   binding that MAC Address to that IP Address.
5. Update the NUC in one command:
   ```bash
   ./scripts/vpn-ops.sh update-tv <TV_IP> <TV_MAC>
   ```

---

## 3. Install the webOS App (`.ipk`) onto the LG TV

1. **Enable Developer Mode on the LG TV:**
   - Open the **LG Content Store / Apps** on the TV and install **Developer Mode**.
   - Sign in with a free LG Developer account, turn **Dev Mode Status: ON**, and
     turn **Key Server: ON**.
2. **Install webOS CLI (`@webos-tools/cli`) on your NUC or laptop:**
   ```bash
   npm install -g @webos-tools/cli
   ```
3. **Register your TV once:**
   ```bash
   ares-setup-device
   # Choose "add", name it e.g. "lgtv", enter <TV_IP>, port 9922, user "prisoner"
   ares-novacom --device lgtv --getkey
   # Enter the 6-character passphrase shown in the TV's Developer Mode app
   ```
4. **Install & launch the `.ipk`:**
   ```bash
   ares-install --device lgtv build/webos/org.example.vpncompanion_0.1.0_all.ipk
   ares-launch --device lgtv org.example.vpncompanion
   ```

---

## 4. Point the TV's Gateway to the NUC

On the TV's **Advanced Network Settings**, uncheck **Set Automatically**, keep
the TV's IP and Subnet Mask (`255.255.255.0`), and set:
- **Gateway:** `<NUC_LAN_IP>`
- **DNS Server:** `1.1.1.1` (or your NUC IP if forwarding DNS)

*(When `lg-vpn-local.service` is stopped or in an unknown state, the NUC blocks
TV forwarding by design—fail closed. When you press **Connect** in the app and
it confirms `connected` + `South India`, TV traffic flows through the tunnel;
when you press **Disconnect**, normal routing resumes.)*

---

## 5. Final 5-Trial Acceptance Check (`T055`)

Run 5 consecutive timed trials from the TV using the remote:
1. Press **Connect** -> confirm UI shows `connected`, region `South India`, and
   `healthy`. Record elapsed seconds.
2. Open **Hotstar / JioHotstar** on the TV and verify playback works.
3. Press **Disconnect** -> confirm UI shows `disconnected` and normal routing
   resumes. Record elapsed seconds.
4. Repeat 5 times cleanly. Record sanitized results in
   `specs/001-vpn-companion/validation/staging.md`.
