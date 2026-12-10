# Manual Host Verification Index

Current host-only verification commands, prerequisites, and the TV evidence protocol are
maintained in [staging.md](staging.md). The namespace harness, firewall installer, and service
units are implemented, but have not been executed with kernel privileges or enabled on a gateway.
The user previously reported a passing Docker-backed integration run; newly added Testcontainers
security/audit coverage still needs a host run. No physical TV trial, live MaxMind download,
Terraform validation, actual staging deployment, or real VPN egress check is claimed.
