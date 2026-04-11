# Contributing to Watchify

Thanks for contributing.

## Local development

1. Install dependencies:

```bash
npm install
```

2. Run API:

```bash
npm run dev:api
```

3. Run web app in another terminal:

```bash
npm run dev:web
```

4. Open:

```text
http://localhost:5173
```

## Build and checks

1. Build all workspaces:

```bash
npm run build
```

2. Optional security check:

```bash
npm audit
```

## Pull request guidelines

1. Keep PRs focused and small.
2. Include a clear summary of changes and testing done.
3. Update docs when behavior or configuration changes.
4. Never commit secrets.
5. Open a pull request instead of pushing directly to `main`.

## Review and CI flow

1. Pull requests trigger the GitHub Actions CI workflow in `.github/workflows/ci.yml`.
2. The repository uses `CODEOWNERS` to route review responsibility.
3. Changes to `main` should be merged only after review and a passing build.

## Security and operations

Watchify can control containers and request host-level actions. Treat production use carefully:

1. Put Watchify behind authentication and TLS.
2. Restrict network access to trusted users.
3. Test risky actions in non-production first.
