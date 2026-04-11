# Remote Dev Workflow (VPS First)

## Why this mode

Use this when you want design changes to reflect real VPS data and services in real time.

## Example target

- Host: your.vps.host
- App path: /opt/apps/watchify

## VS Code Remote SSH steps

1. Install VS Code extension: Remote - SSH
2. Add SSH host in local SSH config:

Host watchify-vps
  HostName your.vps.host
  User your-vps-user
  IdentityFile /path/to/your/private/key
  IdentitiesOnly yes

3. Use command palette: Remote-SSH: Connect to Host...
4. Select watchify-vps
5. Open folder: /opt/apps/watchify

## Run in remote terminal

npm install
npm run dev:api
npm run dev:web

## Open dashboard

- In VS Code remote, forward port 5173
- Open forwarded URL in browser

## Notes

- Web app proxies /v1 and /health to API on port 8081 in development.
- Optional env override for API target:
  - VITE_API_BASE_URL=https://your-domain-or-api
