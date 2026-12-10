# Feature Specification: Single-Profile VPN Companion

**Feature Branch**: Not assigned

**Created**: 2026-12-09

**Status**: Draft

**Input**: Single-profile, zero-cost LG webOS VPN companion with South India egress, authenticated control, gateway verification, and fail-closed behavior.

## Clarifications

### Session 2026-12-09

- Q: After you select Disconnect and the gateway confirms it, what should happen to the TV’s internet traffic? → A: Restore normal internet access after confirmed disconnection.
- Q: How long may the app continue to show “connected” without a new gateway confirmation? → A: At most 30 seconds.
- Q: How should the TV user authorize Connect and Disconnect without storing credentials in the TV app? → A: A trusted local gateway authenticates the TV’s requests.
- Q: What evidence should the system require before showing that the VPN exits through South India? → A: Require both the configured South India location and a geographic lookup of the public exit address.
- Q: Which devices should the trusted local gateway accept TV control requests from? → A: Only a TV explicitly approved during setup.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Connect and disconnect (Priority: P1)

As a TV user, I want to connect or disconnect the single South India profile so that I can control the VPN gateway from my TV.

**Why this priority**: These actions provide the core value of the companion.

**Independent Test**: With a configured gateway and authorized client, request a connection and a disconnection and verify the displayed states against gateway observations.

**Acceptance Scenarios**:

1. **Given** a confirmed disconnected gateway, **When** Connect is selected, **Then** the app shows connecting until the gateway confirms the tunnel and only then shows connected.
2. **Given** a confirmed connected gateway, **When** Disconnect is selected, **Then** the app shows disconnecting until the gateway confirms disconnection and then shows disconnected and the TV’s normal internet route is restored.
3. **Given** an operation is pending or already complete, **When** the same action is repeated, **Then** it has the same intended result and does not create duplicate state changes.
4. **Given** a connected tunnel and a correctly configured TV network route, **When** the user checks external egress, **Then** traffic exits through the South India gateway.

### User Story 2 - Understand status and recover (Priority: P1)

As a TV user, I want to see the region, gateway health, and trustworthy connection status so that I can recognize and respond to failures.

**Why this priority**: An inaccurate success indication can mislead users about their traffic.

**Independent Test**: Inject gateway, network, and configuration failures and compare the displayed status and guidance with the observed conditions.

**Acceptance Scenarios**:

1. **Given** current confirmed state and health information, **When** Status is opened, **Then** the app shows the state, South India region, and gateway health.
2. **Given** gateway confirmation is missing, stale, or cannot be obtained, **When** status is shown, **Then** the app does not show connected, indicates an unverified state, and gives a next action.
3. **Given** a confirmed tunnel with impaired health, **When** degradation is detected, **Then** the app shows degraded and explains the issue and a recovery action.
4. **Given** the control service is unavailable, **When** the user requests status or an action, **Then** the app shows an actionable service-unavailable error without claiming connected.

### User Story 3 - Operate securely and affordably (Priority: P2)

As the operator, I want a protected control path and a no-cost testing profile so that I can evaluate the system privately without exposing credentials or requiring paid services.

**Why this priority**: Security and affordability are prerequisites for private testing.

**Independent Test**: Exercise authorized and unauthorized requests, inspect representative artifacts for sensitive data, and run the documented local test setup and private deployment profile.

**Acceptance Scenarios**:

1. **Given** missing, invalid, or expired authorization, **When** a control request is made, **Then** it is rejected and gateway state is unchanged.
2. **Given** logs, screenshots, source, and test artifacts, **When** checked using representative synthetic sensitive values, **Then** private keys and credentials are absent and sensitive data is redacted.
3. **Given** the documented local setup, **When** development and automated tests run with a simulated gateway, **Then** no paid service is required and the cost is $0.
4. **Given** access to eligible free-tier resources in South India, **When** the private testing profile is deployed, **Then** it requires no paid managed database, load balancer, or commercial DNS or TLS add-on.

### Edge Cases

- API or gateway agent unavailable, unreachable, or restarting: reject or time out the operation, show an actionable error, and do not assert connected without fresh confirmation.
- Tunnel confirmation lost or stale after connection: mark the state unverified and enforce the traffic protection described in FR-009.
- Invalid or missing configuration, expired authorization, or rate limit exceeded: reject the request without changing gateway state and provide a safe corrective message.
- Concurrent opposing requests or retries: process them consistently, retain the latest accepted desired state, and show observed state separately until confirmed.
- Wrong egress region, an unavailable or inconclusive geographic lookup, or health failure: never label the profile healthy and connected; show degraded or error with corrective guidance.
- Network loss during a transition: stop claiming success, protect routed traffic, and reconcile with fresh gateway observations on recovery.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST provide one South India VPN profile and TV Connect, Disconnect, and Status screens; it MUST show the configured region and gateway health.
- **FR-002**: The webOS app MUST act only as a control and status client. A separately configured compatible network gateway MUST route TV traffic through the WireGuard tunnel; the app MUST NOT claim to route it by itself.
- **FR-003**: The system MUST provide a separate authenticated HTTPS Control API and Gateway Agent to manage and observe the WireGuard gateway.
- **FR-004**: The system MUST represent disconnected, connecting, connected, disconnecting, degraded, and error states and distinguish desired state from observed state.
- **FR-005**: Connect and disconnect MUST be idempotent, including retries while pending and repeated requests after completion.
- **FR-006**: The app MUST show connected only after a fresh gateway confirmation of an active tunnel and a South India gateway configuration, and a geographic lookup identifying the observed public exit address as South India; confirmation MUST expire 30 seconds after the last successful confirmation.
- **FR-007**: The system MUST show connecting or disconnecting during the respective pending operation and only show disconnected after gateway confirmation.
- **FR-008**: On failed, missing, or stale confirmation, the system MUST NOT show connected; it MUST show error or degraded with an actionable explanation and recovery step.
- **FR-009**: When tunnel state is unknown, the gateway MUST block TV traffic assigned to the VPN profile from leaving outside the tunnel until a verified safe state is restored; explicit disconnection MUST restore the normal route only after confirmed completion.
- **FR-010**: The system MUST reconcile desired and observed state after service or network recovery, and serialize conflicting state changes so the latest accepted request determines the desired state.
- **FR-011**: The API and gateway MUST expose health checks; the app MUST present gateway health and indicate when health information is unavailable or stale.
- **FR-012**: The system MUST identify configuration errors, unavailable components, invalid credentials, network loss, gateway failures, timeouts, and incorrect region with safe, actionable messages.
- **FR-013**: Local development and automated tests MUST run at $0 with a simulated gateway; the initial private cloud testing profile MUST require no paid managed database, load balancer, or commercial DNS or TLS add-on.
- **FR-014**: The MVP MUST exclude multiple regions, multiple accounts, billing, subscriptions, advertising, traffic inspection, and arbitrary proxying.

### Security Requirements

- **SR-001**: Control requests MUST use authenticated HTTPS; unauthorized, expired, or invalid requests MUST be rejected without changing gateway state. State-changing endpoints MUST be limited to 10 requests per minute and status endpoints to 30 requests per minute per admitted client; requests exceeding the limit MUST be rejected.
- **SR-002**: The webOS application MUST contain no secrets, including VPN private keys or cloud credentials. A trusted local gateway MUST authenticate control requests on the TV’s behalf; on a trusted private home LAN or dedicated NUC attachment, the gateway MUST accept TV control requests only from the TV explicitly approved during setup using a static LAN IP and MAC allowlist, and the control service MUST reject requests not authenticated by that gateway. To replace a TV, the owner removes its old static IP/MAC allowlist entry and adds the new TV; removal immediately rejects the old entry. All non-allowlisted LAN devices MUST be rejected. Credentials MUST be short-lived or rotatable. Store NUC/VM API tokens, WireGuard keys, and the MaxMind download key in a managed, root- or service-owned secret file store with mode 0600; never place them in Git or the TV app.
- **SR-003**: Private keys MUST NOT appear in source, tests, logs, or screenshots. Test data MUST be synthetic, and sensitive fields MUST be redacted before logs or artifacts are produced.
- **SR-004**: Security-relevant actions and rejected authorization attempts MUST produce audit events; structured logs MUST use an allowlist and exclude tokens, cookies, private keys, and full database URLs.
- **SR-005**: Dependencies MUST be pinned and checked for vulnerabilities; secret scanning and checks for tracked sensitive files MUST be part of the verification process.
- **SR-006**: Infrastructure changes and rollback procedures MUST be reviewed and changes tested outside production before deployment. Failed or interrupted routing or deployment changes MUST automatically roll back WireGuard and firewall rules to a known safe configuration and remain fail closed until state is verified.

### Key Entities *(include if feature involves data)*

- **VPN profile**: The single configured South India destination and its desired connection state.
- **Gateway observation**: Confirmed tunnel state, egress region, health, and observation time; distinct from desired state.
- **Control request**: An authorized connect or disconnect intent and its processing outcome.
- **Audit event**: A security-relevant action or rejected authorization attempt recorded without sensitive values.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In a controlled acceptance run, 100% of successful connect and disconnect requests reach the corresponding gateway-confirmed state, and repeated identical requests cause no duplicate state changes.
- **SC-002**: In 100% of tested unknown or stale tunnel-state cases, including 30 seconds without confirmation, the interface avoids a connected claim and assigned TV traffic cannot escape outside the tunnel.
- **SC-003**: In tests of each listed failure scenario, 100% show a condition-specific error or degraded status with a recovery action.
- **SC-004**: The owner completes five consecutive timed connect/disconnect trials on the TV without assistance, finding the region and health in each trial; all five trials must succeed (100%, meeting the 90% target). Record each elapsed time.
- **SC-005**: Local development and automated testing incur $0 in service charges; the documented private testing profile has no required paid managed database, load balancer, or commercial DNS or TLS add-on.
- **SC-006**: All tested unauthorized requests leave the gateway state unchanged, and checks of representative artifacts find no private keys or credentials.

## Assumptions

- A compatible gateway and network configuration route the TV's traffic through the VPN; the TV app alone cannot establish that route.
- The operator supplies eligible free-tier South India resources, network access, and a compliant use case. Availability, quotas, and provider terms may change; zero-cost cloud operation depends on remaining within free-tier limits.
- The user operates a single personal installation; account management is outside scope. Authentication and secret provisioning must satisfy the no-secrets-on-TV constraint; the trusted local gateway supplies control authentication.
- The free MaxMind GeoLite2 City database, obtained using a free MaxMind account and normally updated twice weekly, must be no more than 7 days old, measured from its embedded build/publish timestamp or, when unavailable, verified download metadata. Before activation, its SHA-256 checksum must match the upstream release manifest obtained from a trusted source; missing, unverifiable, or older data makes region status unknown and fails closed.
- MVP admission assumes a trusted private home LAN or dedicated NUC attachment. Static IP/MAC allowlists are spoofable and do not authenticate a device cryptographically; protection against malicious local peers is outside this trust model. The TV stores no secrets.
- TV-to-NUC control uses local-CA HTTPS trusted by the TV. NUC-to-cloud control uses Caddy and Let’s Encrypt HTTPS; credentials are never sent to the TV.
- All TV controls MUST support LG remote D-pad navigation, visible focus rings, and text readable at typical 10-foot viewing distance.
- Operation timeouts are defined in the implementation plan.
- Unit, integration, and end-to-end testing will cover state transitions, authorization, gateway and API behavior, successful traffic routing, and the failure cases above.
