# Desktop development runtime directory

## Rules and owner

- The macOS development launch script `packages/desktop/scripts/dev.mjs` designates `.pixcode-runtime/desktop-dev` under the repository root as the Electron development copy directory.
- `prepareDevElectronAppBundle` receives the directory through the existing `runtimeRoot` parameter and is responsible for creating, validating, and reusing `<Electron version>-<architecture>/PixCode Dev.app`.
- The copy retains the existing app identity and `pixcode` protocol declaration; the Windows, Linux, and packaged-build launch logic is unchanged.
- `.pixcode-runtime/` is a rebuildable local artifact and must be ignored by `.gitignore`.

## Switch and failure boundaries

The launch script uses only the new directory and does not automatically migrate or delete the old cache. When the new directory does not exist, the existing preparation function creates the copy; on creation failure it keeps the existing error-propagation behavior and does not fall back to the old directory.

## Acceptance

1. The directory passed by the launch script matches the directory in `.gitignore`.
2. Paths remain isolated by Electron version and architecture, and the preparation function's cache-reuse and protocol-declaration logic is unchanged.
3. The script syntax check, type check, Lint, and architecture check pass.
