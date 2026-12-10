# 1. Scope and Constraints

## Product goal

Build a small, fast, zero-cost, single-profile VPN companion solution for an LG webOS TV environment. The initial profile targets a South India egress location for lawful personal use and free-tier private testing.

## MVP capabilities

- Connect to one VPN profile.
- Disconnect from the profile.
- Show connection status.
- Show gateway health.
- Show the selected region.
- Report connection and configuration errors.
- Provide one simple webOS control interface.

## Explicitly out of scope

- Multiple regions.
- Multiple user accounts.
- Billing or subscriptions.
- Traffic inspection.
- Advertising.
- Arbitrary proxying.
- Storing VPN private keys in the TV application.
- Assuming the TV application can route all TV traffic by itself.

## Important platform constraint

The webOS application should be treated as a control client. For TV traffic to use the VPN, configure a Linux host on your home network (such as an Intel NUC), a compatible router, or an OpenWrt/Raspberry Pi gateway as the WireGuard client and set it as the TV's network gateway.

Confirm that the proposed use complies with applicable law, cloud-provider rules, and the streaming provider's terms.

## Cost constraint (free personal testing)

- Local development and automated testing must cost **$0** using Docker Compose and a fake gateway adapter.
- Initial private cloud testing must support a **zero-cost deployment profile**: no paid managed databases, load balancers, or commercial DNS/TLS add-ons required.
