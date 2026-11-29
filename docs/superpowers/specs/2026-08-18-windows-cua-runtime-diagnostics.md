# Windows CUA Run-time diagnostics and "old installation" trap

Date: 2026-08-18 status: landed `docs/cua/windows-product-runtime.md`(publishing the contract itself)

## 1. Causes and conclusions

The initial judgment of this mission is "pin to 72a8487d, producer deletes the Windows host."** This judgement is wrong**, the correct conclusion is:

> `node_modules/@pixcode/pixcode-cua` The old submission that stopped before the pin is not a problem in itself. Press lockfile reload without change of source code `tsc` Zero error. `prepare:windows-cua-helper` Normal out.

It's written down because this trap will happen again: `@pixcode/pixcode-cua` is the guit dependent, ** changed pin will not automatically reload**.

## 2. How the miscarriage of justice occurred

The audit read: `node_modules/@pixcode/pixcode-cua` It's a "pin pointer."The two were not consistent at the time:

```
pnpm-workspace.yaml catalog: ...pixcode-cua.git#72a8487d ← Statement
pnpm-lock.yaml resolution: {commit: 72a8487d} ← lock (consistent)
node_modules/... ← Actual installation: old commit installed in 8/10 (inconsistent)
```

So the same symbol leads to the opposite:

| The facts.                       | Node_modules (old) | Producer Main@72a8487d                |
| -------------------------------- | ------------------ | ------------------------------------- |
| `package.json.pixcodeCuaRuntime` | None               | ** Yes**                              |
| `dist/windows-helper.js`         | None               | ** Yes (entered)**                    |
| `WINDOWS_DEV_CONTROL_PROTOCOL`   | No Export          | ** Yes**`windowsDevHelperMain.ts:17`) |
| `ports.ts` Controller port       | None               | ** Yes**`CuaController*` + take/stop) |

That eight TS mistakes all came from this, not producer returns. Change based on the wrong premise has been made by `b99a74dbdf` The whole retreat (both the deleted constreller port and the protocol constant single source have been introduced).

### Discretionary method (the next step first)

```sh
# Whether the installation and pin are consistent: choose one of the files field, version, and key artifact to verify the falsification
node -e "console.log(JSON.stringify(require('./node_modules/@pixcode/pixcode-cua/package.json').pixcodeCuaRuntime))"
ls node_modules/@pixcode/pixcode-cua/dist/windows-helper.js
```

Any item with producer repository SHA It's not right, first. `pnpm install --frozen-lockfile`** Don't ** just delete the interface at the consumer end to move it. CI has been clean from lockfile each time, so this kind of illusion only occurs locally - changing the warehouse by image is tantamount to solidifying the local environmental problem into a code.

## 3. Two improvements actually retained in the current period

Both are unrelated to the above miscalculation and are independently established diagnostic gaps.

### 3.1 Run-time resolve failed logs

`resolveWindowsCuaRuntime` There are 13 causes of stabilization failure. `missing-native-addon` / `artifact-integrity-mismatch` / `incompatible-runtime-manifest` ♪ All before ♪ `createWindowsCuaHelperHost` As it is, the caller is swallowed: only the settings page "unloaded" is seen.

```
start() ──▶ getHost ──▶ resolveRuntime() ──✗ reject
                             │                 │
                             │ └─▶ logger.error(reason, artifact, …) ← New
                             ▼
                        (cache rejection)
Call start() again ──▶ Reuse the same promise ──▶ Do not log repeatedly
```

- `catch` Just wrap it up. `resolveRuntime()` By itself. After `then` Lee. `assertActive` Throw it. `stop()` The competition, not the failure of the resolution, is misleading to mix into the same log.
- Load only `reason / artifact / errorName / message`. The load does not have a key of its nature until it is in the mint token and the name conduit; This time-series guarantee, for example, is used to crucify the claim of return.
- `createWindowsCuaHelperHost` Therefore, the export (for testing loggers and stakes) is required.

### 3.2 Misrepresentation of self-identified build-period contracts

`readProducerRuntimeContract` So it's all 11 conditions. `if` Lee, just throw out one sentence. `invalid pixcodeCuaRuntime Windows artifact path contract`. Dismantled to article by article, with misstatement ** package name ** version @, source directory, specific non-compliant items\*\* (no) `pixcodeCuaRuntime` / `schema` Invalid / path.

The value is just as proven by the accident: if you're wrong, say it."`@pixcode/pixcode-cua@0.5.2` on `<path>`:`pixcodeCuaRuntime is missing` The old installation will be exposed on the spot and will not be misread as producer return.

### 3.3 Standard dev starts filling with runtime root on Windows side

`scripts/dev-desktop-env.mjs` ♪ Always for ♪ macOS Injection `PIXCODE_CUA_BUNDLED_HELPER_APP_PATH` (Build checkout constructed by Helper.app Windows doesn't inject anything. So, host, drop into the branch of the product and read. `process.resourcesPath`– Dev, that's what it is. `node_modules/electron/dist/resources` It's just a theory. `default_app.asar`:

```
                     ┌ macOS: PIXCODE_CUA_BUNDLED_HELPER_APP_PATH → checkout Helper.app OK
pnpm dev:desktop ────┤
                     └ Windows: No injection → resourcesPath = electron/dist/resources
                                        → None tools/cua-helper → invalid-runtime-manifest FAIL
```

The result standard dev starts with Windows user use which is not always available, but only by the developers themselves. `PIXCODE_CUA_DEV_ROOT`(`docs/cua/windows-source-development.md` It's written, but it's the source development manual, not every time someone runs dev reads it.

Add `scripts/dev-desktop-cua-env.mjs` I'm sorry. I'm sorry. `PIXCODE_CUA_DEV_ROOT` Tie it to `<repo>/node_modules/@pixcode/pixcode-cua`, which is the version of the catalog pin that points to, which is the same source as the product statging. Boundary:

- Developer 's visible settings** always** respect their extraction (the scene that points to their producer checkout remains the same); Pure blank is considered unconfigured with runtime side.
- Filling defaults for starting scripts only, do not move runtime side 'only `PIXCODE_CUA_DEV_ROOT`"I am not looking for the existing borders of the neighbouring directory, or returning to the installation of the package."
- Reliance on repository `.npmrc` It's... `node-linker=hoisted` Let the path be a physical directory. This is symlink, resolve press `development-root-not-found` Fair closed and explained by a log in 3.1.

## 4. Items reviewed and confirmed as "not gaps "

- **orphan reaper only runs in darwin**: Correct. Windows subprocesses have `--parent-pid` Watchdog underside, no need to turn on the scanner to scan the residue.
- **instarler only darwin**: Correct. Windows, go inside the installation bag. `resources/tools/cua-helper`, no download source.
- **Windows settings have only one switch**: by `2026-08-17-cua-settings-surface-minimization.md` Locked. Sending runtime reason to UI belongs to overturning the spec, subject to separate evaluation, and this is still the case.
