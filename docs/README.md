# LG VPN Project Guide

This documentation describes a staged, Spec Kit-driven project for an LG webOS companion application and a separate WireGuard gateway.

## Read in this order

1. [Project scope and constraints](01-scope-and-constraints.md)
2. [Architecture](02-architecture.md)
3. [Spec Kit setup](03-spec-kit-setup.md)
4. [Development environment](04-development-environment.md)
5. [Testing strategy](05-testing-strategy.md)
6. [Guardrails](06-guardrails.md)
7. [Deployment](07-deployment.md)
8. [Implementation roadmap](08-implementation-roadmap.md)
9. [Security and sensitive data](09-security-and-sensitive-data.md)
10. [Cloud VM and Intel NUC provisioning](10-cloud-and-nuc-provisioning.md)
11. [LG webOS TV specs and setup](11-lg-tv-setup-and-specs.md)

## Key architectural decision

The LG webOS application is a control and status client. The actual VPN tunnel is managed by a router, local gateway, or cloud gateway. The TV application should not assume it can create a device-wide VPN tunnel or modify the TV routing table.

Use the guides one stage at a time. Do not begin cloud deployment until the local API, fake gateway, and automated tests are working.
