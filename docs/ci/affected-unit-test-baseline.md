# Architecture-check comparison baseline

The App affected unit-test entry point has been retired; the default-branch selection function formerly shared with the architecture check is retained in `scripts/architecture/default-branch.mjs`. On first push it prefers `origin/staging`, followed by `origin/HEAD`, `origin/main`, `origin/master`, `main`, and `master`.

For the architecture check's actual baseline selection and push gate, see the [pre-push notes](../testing/pre-push-hook.md). App unit-test selection and the full fallback are no longer provided.
