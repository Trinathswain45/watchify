# Watchify

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933)
![Docker Ready](https://img.shields.io/badge/Docker-ready-2496ED)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6)
![GitHub stars](https://img.shields.io/github/stars/futureautomate/watchify)
![GitHub issues](https://img.shields.io/github/issues/futureautomate/watchify)
![GitHub forks](https://img.shields.io/github/forks/futureautomate/watchify)

Watchify is an open-source dashboard for monitoring and controlling servers, VPS nodes, and Docker containers.

It is built to be provider-agnostic, so you can run it on any VPS where Docker is available.

Watchify is aimed at operators who want one place to:

1. See server and container health quickly.
2. Register and track VPS nodes.
3. Discover Docker containers.
4. Trigger operational actions from a simple UI.

## Quick start

Choose one of these local paths:

1. Local development: `npm install`, `npm run dev:api`, `npm run dev:web`
2. Local Docker run: `docker compose -f docker-compose.watchify.yml -f docker-compose.local.yml up -d --build`

Default local login:

1. Username: `admin`
2. Password: `changeme`

## Features

1. Dashboard summary for service and container health.
2. VPS node registry and quick status checks.
3. Container discovery plus start, stop, and restart controls.
4. Server metrics (CPU/load/memory) and live alert generation.
5. Audit endpoint for control actions.

## Screenshots

**Login**
![Login screen](docs/media/login.png)

**Dashboard — VPS & container overview**
![Dashboard](docs/media/dashboard.png)

**Alerts — live critical alerts**
![Alerts](docs/media/alerts.png)

## Stack

1. API: Node.js + Express + TypeScript
2. Web: Vite + TypeScript
3. Deployment: Docker + Docker Compose

## Project structure

1. apps/api: API service
2. apps/web: dashboard frontend
3. docs: architecture and planning docs

## Prerequisites

1. Node.js 20+
2. npm 10+
3. Docker (for container control and discovery features)

## Quick start (local dev)

1. Install dependencies

```bash
npm install
```

2. Start API

```bash
npm run dev:api
```

3. Start web app in another terminal

```bash
npm run dev:web
```

4. Open dashboard

```text
http://localhost:5173
```

## Default login

By default, the dashboard uses:

1. Username: `admin`
2. Password: `changeme`

For your own deployment, override these in `apps/web/.env`:

```bash
VITE_LOGIN_USER=your_username
VITE_LOGIN_PASSWORD=your_strong_password
VITE_API_BASE_URL=
```

Notes:

1. Leave `VITE_API_BASE_URL` empty for local proxy mode.
2. Set `VITE_API_BASE_URL` when web and API are hosted on different domains.

## Build

```bash
npm run build
```

This builds both API and web workspaces.

## Run with Docker Compose

```bash
docker compose -f docker-compose.watchify.yml up -d --build
```

For local Docker testing with browser access on your machine, use the local override:

```bash
docker network create nextjs_web
docker compose -f docker-compose.watchify.yml -f docker-compose.local.yml up -d --build
```

Local URLs:

1. Web: http://localhost:8080
2. API health: http://localhost:8081/health

Stop local Docker stack:

```bash
docker compose -f docker-compose.watchify.yml -f docker-compose.local.yml down
```

## VPS deployment notes

1. Choose any app directory on your server, for example `/opt/apps/watchify`.
2. Ensure Docker and Docker Compose are installed.
3. If you use an external reverse-proxy network, create and attach it before starting services.

## Security warning

Watchify includes endpoints that can start/stop/restart containers and request host restart/shutdown.

For production usage, run behind proper authentication, TLS, and network restrictions.

## Documentation

1. docs/architecture/SYSTEM_DESIGN.md
2. docs/planning/V1_PRODUCT_SPEC.md
3. docs/planning/FEATURE_MATRIX.md
4. docs/planning/IMPLEMENTATION_BLUEPRINT.md
