# Implementation Blueprint

## Build Sequence

1. Core platform setup
2. VPS connection workflow
3. Service discovery and registry
4. Monitoring pipeline
5. Safe control actions
6. Logs and alerts

## Module Map

### Backend Modules

1. auth
2. vps
3. projects
4. services
5. monitoring
6. controls
7. logs
8. alerts
9. audit

### Frontend Modules

1. onboarding wizard
2. home status board
3. projects and services table
4. service detail and logs
5. alerts center
6. settings and access

## Data Contracts

### vps node

- id
- name
- host
- auth_method
- runtime_types
- status
- last_seen_at

### service

- id
- project_id
- vps_node_id
- runtime
- runtime_service_id
- display_name
- status
- protected

### check result

- id
- check_id
- service_id
- state
- latency_ms
- message
- created_at

### action log

- id
- user_id
- service_id
- action
- result
- requested_at
- completed_at

## Definition of Done for V1

1. Connect one VPS and discover Docker services.
2. Render global health board with healthy, warning, critical states.
3. Run restart action with audit record.
4. View live logs for a selected service.
5. Trigger Telegram alert for critical state.
