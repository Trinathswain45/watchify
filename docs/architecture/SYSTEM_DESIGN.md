# System Design

## Architecture Summary

Use an Agent + API model.

1. Dashboard API (central)
2. Web UI (simple-first)
3. VPS Agent (lightweight, installed per server)
4. Data store (PostgreSQL)
5. Metrics store (can begin in PostgreSQL; move to TSDB later)
6. Queue for async jobs (Redis optional in V1)

## Core Components

### Web UI

- Simple Mode and Advanced Mode
- Pages: Home, Projects, Service Detail, Alerts, Logs, Settings

### Dashboard API

- Auth and RBAC
- Project registry
- Health aggregation
- Control action orchestration
- Alerts engine
- Audit service

### VPS Agent

- Secure pull model or signed push model
- Collect metrics and service status
- Execute approved control commands
- Stream logs through bounded channels

## Data Model (V1)

### entities

- users
- roles
- vps_nodes
- projects
- services
- checks
- check_results
- alerts
- incidents
- action_logs

### key relationships

- one vps_node has many services
- one project has many services
- checks attach to services or endpoints
- alerts derive from check_results
- action_logs attach to users and services

## Runtime Adapter Interface

Each runtime adapter must implement:

1. list_services()
2. get_service_status(service_id)
3. start_service(service_id)
4. stop_service(service_id)
5. restart_service(service_id)
6. stream_logs(service_id, since)
7. get_service_metrics(service_id)

V1 adapter: DockerAdapter

## Security Model

- SSH key based trust bootstrap
- Agent token rotation
- RBAC:
  - Admin
  - Operator
  - Viewer
- Immutable audit logs for control actions

## Guardrails

- Critical service protection tags
- Confirmation for destructive actions
- Pre-action checks and post-action verification
- Automatic rollback suggestions on failed restarts

## Recommended Tech Stack

- Frontend: React + TypeScript
- Backend: Node.js + TypeScript (NestJS or Express)
- Database: PostgreSQL
- Realtime: WebSocket for status and logs
- Deployment: Docker Compose for dashboard stack

## API Surface (V1 Draft)

- POST /auth/login
- GET /vps
- POST /vps/connect
- GET /projects
- GET /services
- POST /services/:id/restart
- POST /services/:id/start
- POST /services/:id/stop
- GET /services/:id/logs
- GET /alerts
- POST /alerts/:id/ack
- GET /audit
