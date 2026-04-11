# Sprint 1 Plan (10 Working Days)

## Sprint Goal

Deliver a usable MVP slice where a user can connect one VPS, discover Docker services, view health, and restart a service safely.

## Deliverables

1. VPS connection wizard (UI + API)
2. Docker discovery pipeline
3. Home dashboard with health cards
4. Service detail view with logs
5. Restart action with confirmation and audit log
6. Telegram alert integration for critical failures

## Work Breakdown

### Day 1 to 2

- Create backend project skeleton
- Create frontend project skeleton
- Set up PostgreSQL schema baseline
- Implement auth stub and local admin user

### Day 3 to 4

- Build SSH connection verification endpoint
- Add Docker discovery command execution
- Persist discovered services

### Day 5 to 6

- Implement health checks and status calculation
- Build Home screen summary cards
- Build Service list and detail pages

### Day 7 to 8

- Implement restart flow with pre-check and post-check
- Add action confirmation modal and warnings
- Save immutable action audit entries

### Day 9

- Implement live logs stream endpoint and UI
- Add basic filter controls

### Day 10

- Telegram alerts wiring
- End-to-end testing
- Demo and backlog review

## Acceptance Criteria

1. New VPS can be connected in under 10 minutes.
2. Dashboard status refresh works at 30-second intervals.
3. Restart action is available and audited.
4. One critical alert rule sends Telegram message.
5. No direct edits to protected core services without admin role.

## Risks and Mitigations

1. SSH command variability across hosts
- Mitigation: strict command wrapper and retries

2. Log stream performance
- Mitigation: cap stream window and paginate historical logs

3. Unsafe controls
- Mitigation: role checks, confirmations, protection tags
