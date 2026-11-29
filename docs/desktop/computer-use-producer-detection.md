# Computer Use producer detection

## Rules

The real Computer Use implementation comes from the workspace package `@pixcode/pixcode-cua` (the producer). The open-source export replaces it with the `packages/pixcode-cua` placeholder package, which declares `pixcodeCuaPlaceholder: true` in `package.json` and fails closed for every capability.

The placeholder package retains the shared `build` and `tsconfig.json` entry points, and its build checks only the type declarations shipped with the package. The log callback's traceId and parameter types match the real producer, so shared callers need no branching by distribution. The `vitest.config.ts` referenced by the root unit tests must also exist, running the placeholder execution entry and the broker unavailability contract tests.

Development, build, and packaging steps that serve only the real Computer Use must execute only after a real producer is detected; when none is detected they are skipped, so the open-source tree's entry points do not fail for lack of private artifacts:

| Step                                                                                                               | Location                                              |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Development startup builds the macOS Helper and injects Helper environment variables                               | `scripts/dev-desktop-env.mjs`                         |
| Development staging of the Computer Use plugin's native dependency (Sharp)                                         | `scripts/stage-dev-cua-plugin-runtime.mjs`            |
| Windows runtime asset preparation `prepare:windows-cua-helper`                                                     | `packages/desktop/scripts/prepare-runtime-assets.mjs` |
| Packaging bundles the macOS Helper and Windows Helper resources; post-packaging Helper validation and finalization | `packages/desktop/electron-builder.config.js`         |

Sharp staging and validation still follow "whether the producer declares a Sharp dependency" (`isSharpRequiredByComputerUse`), consistent with this detection: the real producer declares Sharp and the placeholder does not.

## Owner and interface

- Single determination: `readComputerUseProducer` / `isRealComputerUseProducerInstalled` in `packages/desktop/scripts/computer-use-producer.mjs`. From the desktop package directory it searches upward for the nearest installed `@pixcode/pixcode-cua` and reads the manifest's `pixcodeCuaPlaceholder` field.
- Build configuration is evaluated synchronously, and the determination performs only one small synchronous file read.

## Acceptance

1. Closed source (real producer): the steps above behave unchanged.
2. Placeholder package: the `pnpm dev:desktop` preparation scripts load, development plugin-runtime staging returns empty, Windows prepares no Helper, and packaging neither bundles nor validates a Helper.
3. Unit tests: `packages/desktop/test/placeholderProducerDetection.test.ts` covers the real, placeholder, and not-installed cases and staging skip.
