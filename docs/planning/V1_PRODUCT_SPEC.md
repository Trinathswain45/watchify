# V1 Product Specification

## Goal

Build a dashboard that is easy for non-DevOps users while remaining flexible across different VPS providers and service runtimes.

## Primary User Stories

1. As an operator, I can connect a VPS in less than 10 minutes.
2. As an owner, I can see overall health in one screen.
3. As a responder, I can restart a failed service safely.
4. As a maintainer, I can inspect logs quickly by service.
5. As a lead, I can receive alerts before users complain.

## Information Architecture

1. Home
2. Projects
3. Services
4. Alerts
5. Logs
6. Settings

## V1 Features

### 1) Onboarding and Discovery

- SSH key based VPS connection
- Connectivity validation
- Docker service discovery
- Manual project mapping

### 2) Health Monitoring

- Service uptime status: healthy, warning, critical
- Host metrics: CPU, memory, disk
- Endpoint checks: HTTP status and response time
- SSL expiry countdown

### 3) Safe Controls

- Start/stop/restart service
- Two-step confirmation for risky actions
- Impact preview (related services)
- Action audit records

### 4) Logs and Diagnostics

- Live service logs (tail)
- Time range and keyword filters
- Error-first view

### 5) Alerts

- Rule thresholds for uptime and resources
- Notification channel: Telegram first
- Alert acknowledgement and timeline

## Simplicity Requirements

- Home screen should answer in under 60 seconds:
  - Is everything healthy?
  - What is broken?
  - What do I do now?
- Replace jargon in primary UI:
  - restart service instead of restart container
  - connect server instead of configure host runtime
- Keep advanced controls behind Advanced Mode toggle.

## Flexibility Requirements

- Provider neutral model for VPS metadata.
- Runtime adapter layer:
  - Docker adapter in V1
  - Systemd adapter in V1.1
  - Kubernetes adapter in later versions
- Config-driven checks and commands per project.

## Non-Functional Requirements

- Read-only monitor refresh target: 10 to 30 seconds
- Control command execution target: less than 5 seconds median
- Audit coverage: 100 percent of control actions
- Security baseline: RBAC, encrypted secrets, IP-safe defaults

## Out of Scope for V1

- Full CI/CD orchestration pipelines
- Multi-cloud billing analytics
- Auto-remediation bots
