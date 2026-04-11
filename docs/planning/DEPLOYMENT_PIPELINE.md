# Watchify Deployment Pipeline

This project deploys automatically to the VPS whenever code is pushed to the main branch.

## Workflow file

.github/workflows/deploy-vps.yml

## Trigger

1. push to main
2. manual run from GitHub Actions (workflow_dispatch)

## Pipeline flow

1. Checkout repository
2. Install dependencies
3. Build API and web
4. Create release archive
5. Upload archive to VPS over SSH
6. Extract archive into app directory
7. Rebuild and restart Watchify with Docker Compose

## Required GitHub repository secrets

Create these secrets in GitHub:

1. VPS_HOST
   Example: your.vps.host

2. VPS_USER
   Example: root

3. VPS_SSH_KEY
   Private key content used to SSH into VPS

4. VPS_PORT
   Example: 22

## Optional GitHub repository variable

Create this variable in GitHub Variables:

1. VPS_APP_DIR
   Default used if not set: /opt/apps/watchify

## One-time VPS prerequisites

1. Docker and Docker Compose installed
2. External Docker network exists:
   docker network ls | grep nextjs_web
3. Project compose file present:
   /opt/apps/watchify/docker-compose.watchify.yml
4. Caddy route (or equivalent reverse proxy) points to Watchify web service on nextjs_web network

## Deploy command executed on VPS

The pipeline runs:

docker compose -f docker-compose.watchify.yml up -d --build --remove-orphans

## Rollback approach

1. Revert commit in GitHub
2. Push revert to main
3. Pipeline redeploys previous stable code

## Notes

1. The deploy step preserves .env in app directory.
2. Everything else in app directory is replaced by the new release archive.
