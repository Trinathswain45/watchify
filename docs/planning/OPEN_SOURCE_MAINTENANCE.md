# Open Source Maintenance

## Current collaboration model

1. Contributors should work through pull requests.
2. The default branch is `main`.
3. CI should pass before merging.
4. Repository owner review is required for changes.

## Recommended branch protection settings

1. Require a pull request before merging.
2. Require at least 1 approval.
3. Dismiss stale approvals when new commits are pushed.
4. Require conversation resolution before merging.
5. Require status checks to pass before merging.
6. Restrict force pushes.
7. Restrict branch deletions.

## Current CI checks

1. `build` job in `.github/workflows/ci.yml`

## Maintainer checklist for releases

1. Verify `npm run build` passes locally.
2. Review open pull requests and issues.
3. Confirm no secrets or personal environment details are committed.
4. Update documentation for any behavior or configuration changes.
