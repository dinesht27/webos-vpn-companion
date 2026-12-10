# 8. Implementation Roadmap

Implement in this order:

1. Initialize Spec Kit with Codex.
2. Create and review the constitution.
3. Create and review the MVP specification.
4. Create the clean-architecture plan.
5. Generate and review implementation tasks.
6. Create the domain VPN state machine.
7. Create the fake gateway adapter.
8. Implement the control API.
9. Add PostgreSQL persistence and audit events.
10. Add unit and API integration tests.
11. Build the webOS status and control UI.
12. Implement the real WireGuard adapter.
13. Provision a staging gateway.
14. Run end-to-end tests.
15. Add CI security and quality gates.
16. Deploy to production only after staging is stable.

Do not begin with the real cloud gateway. The fake gateway and state-machine tests establish the behavior that the real adapter must satisfy.
