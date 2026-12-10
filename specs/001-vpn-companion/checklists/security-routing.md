# Security and Routing Requirements Checklist: Single-Profile VPN Companion

**Purpose**: Review the completeness, clarity, and consistency of security and fail-closed routing requirements before implementation.
**Created**: 2026-12-09
**Feature**: [Specification](../spec.md)

**Note**: This custom checklist is generated from the feature context and requirements.
**Review Ownership**: This is a reviewer-owned requirements-quality artifact. Mark an item `[x]` only when the reviewer determines its criterion is satisfied.
**Marker Semantics**: `[x]` indicates requirements-quality approval, not implementation completion.

## Requirement Completeness

- [x] CHK001 Are the authorized actors and trust boundaries for the TV, local gateway, control service, and agent defined? [Completeness, Spec §SR-001, Spec §SR-002] — Spec SR-001–002; plan Constitution Check.
- [x] CHK002 Are admission, removal, and replacement requirements for the approved TV documented? [Completeness, Gap, Spec §SR-002] — Spec SR-002; tasks T014, T043.
- [x] CHK003 Are requirements for credentials, rotation, provisioning, and secret storage specified for each trusted component? [Completeness, Spec §SR-002] — Spec SR-002; plan Storage; tasks T012.
- [x] CHK004 Are traffic protection requirements specified for IPv4, IPv6, DNS, startup, and shutdown? [Completeness, Spec §FR-009, Plan §Technical Context] — Tasks T020, T025.
- [x] CHK005 Are audit event categories and the fields prohibited from logs and artifacts specified? [Completeness, Spec §SR-003, Spec §SR-004] — Spec SR-003–004.

## Requirement Clarity

- [x] CHK006 Is the trusted-LAN threat model explicit about spoofable IP/MAC admission and excluded malicious local peers? [Clarity, Spec §Assumptions] — Spec Assumptions.
- [x] CHK007 Are the evidence and timing required for a confirmed connection defined independently of desired state? [Clarity, Spec §FR-004, Spec §FR-006] — Spec FR-004, FR-006.
- [x] CHK008 Are observation expiry, probe deadline, and operation timeout requirements quantified and their distinct purposes clear? [Clarity, Spec §FR-006, Plan §Technical Context] — Plan Performance Goals.
- [x] CHK009 Is the age of the geolocation database defined in terms of an unambiguous timestamp and verification source? [Clarity, Ambiguity, Spec §Assumptions] — Spec Assumptions; data model Observation.
- [x] CHK010 Are authorization, request throttling, and local access boundaries stated precisely enough to distinguish permitted and rejected requests? [Clarity, Spec §SR-001, Spec §SR-002] — Spec SR-001–002; tasks T013–T014.

## Requirement Consistency

- [x] CHK011 Are trusted-LAN and dedicated-attachment assumptions consistent across the specification, plan, research, contracts, and tasks? [Consistency, Conflict, Spec §SR-002] — Spec SR-002; plan Constraints; tasks T014, T041, T043.
- [x] CHK012 Are the rules for unknown tunnel state and confirmed disconnection consistent across connection, routing, and recovery requirements? [Consistency, Spec §FR-007, Spec §FR-009] — Spec FR-007–009; data model State transitions.
- [x] CHK013 Are the prerequisites for a connected state and protected traffic consistent between the specification and US1 task dependencies? [Consistency, Spec §FR-006, Spec §FR-009] — Tasks US1 prerequisites; spec FR-006, FR-009.
- [x] CHK014 Are no-secrets-on-TV requirements consistent with the stated local admission and upstream authentication model? [Consistency, Spec §SR-002] — Spec SR-002; plan Constitution Check.

## Acceptance Criteria Quality

- [x] CHK015 Are safety outcomes for stale or missing confirmation objectively measurable, including the 30-second limit? [Measurability, Spec §SC-002] — Spec SC-002.
- [x] CHK016 Are the traffic and status outcomes for idempotent and conflicting requests independently distinguishable? [Measurability, Spec §FR-005, Spec §FR-010] — Spec FR-005, FR-010; tasks T017.
- [x] CHK017 Are the five owner trials, success threshold, and recorded timing requirements unambiguous? [Measurability, Spec §SC-004] — Spec SC-004.
- [x] CHK018 Are the scope and limits of the zero-cost acceptance criterion explicit, including external free-tier eligibility? [Measurability, Assumption, Spec §SC-005] — Spec SC-005 and Assumptions.

## Scenario and Edge Case Coverage

- [x] CHK019 Are requirements for failed, delayed, stale, and conflicting observations complete across transition and recovery states? [Coverage, Spec §FR-008, Spec §FR-010] — Spec FR-008, FR-010; tasks T017, T030.
- [x] CHK020 Are requirements for network loss, gateway restart, rule-application failure, and unavailable control services documented? [Coverage, Gap, Spec §Edge Cases] — Spec Edge Cases; tasks T020, T032.
- [x] CHK021 Are missing, stale, unverifiable, inconclusive, and conflicting region evidence addressed consistently? [Edge Case, Spec §FR-006, Spec §Assumptions] — Spec Edge Cases and Assumptions.
- [x] CHK022 Are rollback and recovery requirements defined for interrupted routing changes and failed deployment? [Coverage, Gap, Spec §FR-009, Spec §SR-006] — Spec SR-006; tasks T025, T040.

## Non-Functional Requirements and Dependencies

- [x] CHK023 Are TLS trust and credential management prerequisites defined for both local and cloud control paths? [Dependency, Spec §SR-001, Spec §SR-002] — Spec Assumptions; plan Control and accessibility; tasks T012, T014, T040.
- [x] CHK024 Are the source, integrity verification, update cadence, and availability assumptions for geographic data documented? [Dependency, Gap, Spec §Assumptions] — Spec Assumptions; plan Constraints; tasks T034.
- [x] CHK025 Are the security limitations of an allowlist expressed without implying cryptographic device authentication? [Consistency, Spec §SR-002, Spec §Assumptions] — Spec Assumptions; data model TV admission.
- [x] CHK026 Are accessibility and remote-control interaction requirements for error and status information defined or explicitly deferred? [Coverage, Gap, Spec §FR-001] — Spec Assumptions; tasks T029, T036, T043.

## Notes

- Mark items `[x]` only after review confirms the requirements-quality criterion is satisfied.
- Leave items unchecked while they require clarification, correction, or reviewer evaluation.
- `$speckit-implement` reads checklist state as a gate and must not modify markers.
- `checklists/requirements.md` has a separate built-in lifecycle.
