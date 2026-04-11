# Security Policy

## Reporting a vulnerability

Please do not open a public issue for security-sensitive problems.

Instead, report the issue privately to the project maintainer with:

1. A clear description of the issue
2. Steps to reproduce it
3. Impact assessment
4. Any suggested mitigation

## Scope

Watchify can monitor infrastructure and trigger operational actions such as container restarts and host-level requests. Treat all production deployments as sensitive.

## Production guidance

1. Run behind HTTPS.
2. Restrict access to trusted operators only.
3. Change default credentials before exposing the app.
4. Review control endpoints before enabling public network access.
5. Use network and firewall restrictions around the API.

## Supported versions

Security fixes are applied to the latest maintained version in the default branch.
