# Local evaluation Computer Use Helper (dev build) — Runbook

> This note records key facts related to dev Helper builds. The dev Helper build scripts, SEA packaging, and TCC persistence flow all live in the z-code-toolset repository — for the complete flow, see `docs/refactor-port-specs/DEV-HELPER-TCC-RUNBOOK.md` and `docs/cua-permission-broker/` in z-code-toolset. This file registers only cross-repository-visible changes that affect evaluation.

## Stable TCC authorization (one-time setup, eliminating re-authorization on every rebuild)

**Problem**: after every dev Helper rebuild the CDHash changes, macOS treats it as a new app and demands Accessibility + Screen Recording again — manual authorization every round during development iteration, seriously slowing things down.

**Solution** (the PixCode repository's `scripts/ensure-cua-helper-dev-identity.mjs`): create the self-signed certificate `pixcode-cua-helper-dev` once and store it in the login keychain; thereafter every dev Helper is signed with it → the designated requirement anchors to the certificate public key (stable) rather than the CDHash → **TCC authorization persists across rebuilds**.

**Standard flow** (new machine / first time):

```bash
# ⚠️ Must run in a local GUI terminal (Terminal/ghostty); an SSH session is rejected by macOS
#    ("User interaction is not allowed" — keychain writes require a GUI audit session)
cd <PixCode repo> && node scripts/ensure-cua-helper-dev-identity.mjs
# When the trust dialog appears, click "Always Trust". After that, rebuilds never pop TCC authorization again.
```

**Collaboration flow for SSH/agent sessions** (solidified 2026-08-16):

1. Any session (including SSH) runs `node scripts/ensure-cua-helper-dev-identity.mjs` once — it generates the key and **persists** it to `~/.pixcode/cua-helper-dev-identity/`, then the import fails with precise guidance (`import_needs_gui_session`).
2. The user runs `node scripts/ensure-cua-helper-dev-identity.mjs --reimport` in a **local GUI terminal** — reusing the same key persisted in step 1 (without regenerating) to complete import + trust.
3. Afterwards `pnpm build:cua-helper` signs automatically with the stable identity; the build output no longer shows adhoc warnings.

**Safeguards** (solidified together):

- When the build script falls back to adhoc signing, it prints a prominent yellow warning (explaining the TCC consequence + the one-time fix command); tests can silence it with `PIXCODE_CUA_HELPER_QUIET_ADHOC=1`.
- `PIXCODE_CUA_ADDON_PATH=<producer>/build/Release/ax_native.node` lets the producer worktree's freshly-built addon enter the helper package directly — otherwise the build silently uses the **old addon** in the consumer `node_modules` (compiled at the pinned commit), the producer native fix never enters the package, and a TCC authorization round is burned before discovery (an actual pitfall hit on 2026-08-16).

## Native module: sharp is now correctly packaged into the dev Helper (wave-10)

The dev Helper now stages sharp's native prebuild into `PixCode Computer Use.app/Contents/Resources/node_modules/` (mirroring the product-side D-018 approach). `require('sharp')` returns a function; the RGBA→resize→JPEG functional pipeline has passed real-device verification.

- Fix script: `scripts/build-cua-helper-app.mjs` (z-code-toolset repository).
- Previous symptom: `require('sharp')` failed inside the dev Helper, and the screenshot backend could not run resize / encoding.
- Verification criterion: wave-10 real-device testing, with the functional RGBA→resize→JPEG pipeline passing.

> Historical background: product-side D-018 (commit `f811c910fd`, `fix(desktop): package sharp into PixCode.app for product CUA server`) already packaged sharp into the product Helper; wave-10 added the same staging logic to the dev Helper build script, eliminating the dev / product difference for sharp.
