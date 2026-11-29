# Windows CUA Positive migration design based on upstream Main

> Date: 2026-08-04 state: confirmed Associated warehouse: `C:\Users\dev\pixcode-cua`,`C:\Users\dev\z-code`

## Objectives

Here. `pixcode-cua` Latest `origin/main` Mid-upstream achieved as the only baseline to transplant Windows already validated on branches UIA, WGC, pointers, clipboard, AUMID and Helper Runtime is moving to the baseline; Then let's go. `z-code` Current branch consumes new producer line by visible local producer path, restores clean consumer tree generating, verifying, storing and packing Windows CUA Product links. User requires this round not push, so far Git SHA Pin and any machine will close the rings after they are available from remote. This round shall not be submitted for unaccessible SHA or `file:` Local path.

This stage is only a P0 settlement. producer/consumer Shut up. Windows Settings Page, Top Operating Status Alert, Esc Interrupt, User Input Invalids, PiP and UIA-only The back-office model is a milestone in subsequent independence.

## 2. Confirmed warehouses and historical boundaries

- `z-code` Continue at present `feat/cua-helper-app` , no new functional branch is created.
- `pixcode-cua` The working baseline is the latest. `origin/main`; Local `main` This baseline is aligned and creates a new committee directly.
- Windows port current `codex/windows-cua-pointer-foundation` Branch retained as source of migration and secure backup.
- Windows port from a common baseline submitted for consolidation into a new line and placed in the latest `main` Top.
- No rewrite, no rebase, no coverage of any upstream pre-existing committee.
- Both warehouses only create local committees, not push.

```text
pixcode-cua

common baseline f285ccd8
      |\
      | +-- Upstream subsequent implementation -----------------------> latest origin/main
      |
      `---- Windows porting 49 commits ------------> Migrate source branch

Target:

latest origin/main
      |
      `---- A new Windows forward-port commit


z-code

Current feat/cua-helper-app
      |
      `---- Consume the above producer commit and repair the staging/package contract
```

## 3. Non-existent programmes

### 3.1 49 submissions per rebase Windows port

Do not use. Follow-up upstream modifications touch the broker, input clean-up, observation status, native adapter and generation at the same time as the Windows branch. The submission-by-submission rebase will repeatedly resolve the conflict of the same term and may restore the upstream follow-on security to the old.

### 3.2 Revert dependency `0.3.28`

Do not use. It'll lose it upstream. `0.4.x`,`0.5.x` Safety, incremental state, PiP and product Helper repair also contravenes the "upstream modifications".

### 3.3 Modified only z-code Version constant in

Do not use. Current `0.5.2` Producer Do not publish `dist/windows-helper.js`, and missing complete Windows WGC, pointer, clipboard ABI; Consumer deregulation disguises the lack of capacity as a resource for available products.

## 4. Producer design: pixcode-cua

### 4.1 The principle of migration

The migration was re-established by the capacity boundary without mechanical coverage of documents:

1. First, at the latest. `main` Could not close temporary folder:%s
2. Read verified Windows behaviors and Win32/WGC Achieved;
3. (a) To connect behaviour upstream to the current broker, intercremental state, input cleanup and native loader;
4. All conflicts are based on current upstream realization, with the Windows branch only being filled;
5. Regenerated `dist/`, does not copy the old branch product.

### 4.2 Producer-owned runtime contract

Windows Helper's entrance and essential product is by producer at root `package.json` Declaration. The following machine-readable fields are recommended:

```json
{
  "pixcodeCuaRuntime": {
    "schema": 1,
    "windows": {
      "entry": "dist/windows-helper.js",
      "nativeAddon": "build/Release/ax_native.node"
    }
  }
}
```

Binding:

- `schema` Must be precise equals `1`; Unknown.
- The path must be `/` Separated, None `.`/`..`...........................................................................................................
- Package name still has to `@pixcode/pixcode-cua`.
- Package version is program information, read by actual programr package, not repeat hard encoding in consumer.
- Could not close temporary folder:%s `pnpm-workspace.yaml` Complete Git SHA (b) Fixed; Runtime contraction cannot replace Git pin.
- `pnpm build` Helper entry must be generated; `pnpm pack --dry-run` Must contain the JS dependencies needed for entry, native built source and runtime.

### 4.3 Windows capabilities

The following capabilities are being migrated that have already been validated in the old Windows branch:

- UIA Application, window, elemental tree and semantic action;
- Win32 general applications;
- Packaged app AUMID Activate and HWND/PID (a) Only resolution;
- WGC display/window Capture, and screenshots `state_image` (a) Maps;
- move, scroll, Drag, mouse under virtual desktop coordinates down/up;
- `CF_UNICODETEXT` (b) The reading and writing of the original walker clipboard;
- Windows Helper entry, named pipe, parent PID, ready/health and termination of clean-up;
- Package Artifact, Focused unit and optional live smoke.

No change 30-tool canonical surface, no add Windows special MCP Tools.

### 4.4 Upstream semantics that must be retained

- incremental/full observation and `state_id` ownership;
- window-bound State integration and live element re-resolution;
- read/action delivery-state No replaying `possibly_sent` action;
- (a) Bought warmup, refresh marker and cancellation;
- Input hold registry stop/cancel After owned-input cleanup;
- macOS AX, ScreenCaptureKit, PID-targeted Input, PiP and signature of Helper acts;
- Linux AT-SPI (b) Conduct;
- flat canonical 30-tool surface.

## Consumer design: z-code

### 5.1 Staging

`packages/desktop/scripts/windows-cua-helper-assets.mjs` From Fixed Git Dependency `package.json.pixcodeCuaRuntime.windows` Read entrance and native addon, no longer maintain independence `0.3.28`/`dist/windows-helper.js` The truth.

Still responsible for:

- Package name, schema, canonical path and support architecture validation;
- Electron Runtime, native PE machine and document type verification;
- SHA-256 inventory;
- Atom release after temporary catalogue construction;
- Refusal to link, cross-border, missing documents and source documents to change the course.

Generated `runtime-manifest.json` Keeps the actual package version, entry, native addon, Electron version, target triplet and all files digest.

### 5.2 Runtime resolver

`windowsCuaDevRuntime.ts` Use the same producer contract/manifest schema validates the development catalogue and product resources. Only trust apps when the product runs `resources/tools/cua-helper`;`PIXCODE_CUA_DEV_ROOT` Only as visible local development coverage, without scanning adjacent directories and without downloading resources.

### 5.3 Clean checkout

`prepare-runtime-assets.mjs` We have to put Windows CUA Stagging into Windows local and formal build resource preparation processes, cannot rely on being `.gitignore` Ignored History `bundled-tools` Documentation.

```text
pnpm install (fixed producer SHA)
        |
        v
Read producer runtime contract
        |
        +-- build/source artifacts missing --> fail closed
        |
        v
Verify native / Electron / target arch
        |
        v
Generate staged runtime with digest
        |
        v
electron-builder -> resources/tools/cua-helper
        |
        v
Desktop local Host starts Windows Helper on demand
```

## 6. Life cycle and mode boundaries

```text
desktop-local + win32 + official plugin enabled
        |
        v
Host resolves verified packaged runtime
        |
        v
spawn Electron Node child
  argv: entry / socket / parent-pid
  env: bearer token (do not enter argv/log)
        |
        v
ready + health exact PID evidence
        |
        v
Agent receives broker credentials
        |
        v
30-tool continuous local CUA

SSH / WSL / Docker / remote workspace / mobile /remote
        |
        `--> Do not install, do not temporarily store, do not start the independent Windows Helper
```

No change at this stage `continuous` Or web remote `replayable` Semantics do not add remote runtime, snapshot, queue or own company.

## 7. Error semantics

| scene                                                        | Behaviour                                 |
| ------------------------------------------------------------ | ----------------------------------------- |
| Producer contract missing or schema not supported            | Build/ Save                               |
| entry/native missing addon                                   | Build/ Save                               |
| Staged digest, PEarch or Electron does not match             | Runtime Resolution Refusal to Start       |
| WGC Do not support, lock, high integrity or minimise windows | Unable to return blank successfully       |
| AUMID/exe I'm sorry, but I can't just solve it.              | Accelerator reject, no guess PID          |
| The target is not the only front desk. PID                   | Not automatically activated, not reset    |
| kripboard is not on interactive desktop or occupied timeout  | BowerShell fallback                       |
| Helper stop/parent exit                                      | Stop admission, released input, shut down |

## 8. Test strategy

Achieving strict compliance RED → GREEN → REFACTOR.

### 8.1 pixcode-cua

Add a failed test to the latest main to prove the current gap:

- Package control and `windows-helper` export/artifact;
- current-main Broker and Windows Helper entry;
- WGC window/display Capture Capability and fail-closed (a) Status;
- pointer foreground PID Gate, virtual desktop and cleanup;
- Clipboard Capability, built retry and exact Unicode round-trip;
- AUMID Activate, Unique HWND/PID And Win32 exclusive education;
- Upstream, inclement state, control, delivery-state And input cleanup returns.

Minimum automated doors:

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm rebuild:native
pnpm build
pnpm pack --dry-run
```

Windows live smoke running after automated door locks, overwrite WGC, pointer, cipboard and 30-tool surface; They can't be replaced. unit/integration tests.

### 8.2 z-code

Change the test to make it look good. producer-owned And then I'm going to go back to my home, and I'm going to go back to school, and I'm going back to school, and I'm going back to school, and I'm going back to school, and I'm going back to school, and I'm going back to school.

- `windows-cua-helper-assets.test.ts` Actual version/contract, the path and the digest;
- `windowsCuaDevRuntime.test.ts`: manise with producer condition, no longer fixed `0.3.28`;
- `runtime-asset-scripts.test.ts`: Windows submission does call CUA staging;
- I'm not gonna tell you anything, but I'm gonna tell you something. ready/health And clean stop;
- provenance/version Coherence: Two dependency lias fixed to the same complete committee.

Minimum automated doors:

```powershell
pnpm exec vitest run packages/desktop/test/windows-cua-helper-assets.test.ts
pnpm exec vitest run packages/services/test/windowsCuaDevRuntime.test.ts
pnpm exec vitest run packages/services/test/windowsCuaDevHelperHost.test.ts
pnpm --filter @pixcode/pixcode-cua-plugin test
pnpm typecheck
pnpm lint
```

I'm going to have to go from one without history before I'm done. `bundled-tools` ....................................................................

## 9. Impact Brief

| Fields                        | Conclusions                                                       |
| ----------------------------- | ----------------------------------------------------------------- |
| Capability                    | Computer Use / desktop-local CUA                                  |
| Change layer                  | validation, commit-effect, persistence/build artifact             |
| Operating mode                | planning                                                          |
| Main entrance                 | desktop local Host, official CUA plugin, Windows packaged runtime |
| It's definitely not involved. | Setup UI, review team, mobile play, remote runtime                |

### 9.1 Surface/owner

| scene                     | Access.                               | Authority                                    | Commit/Side effects         | Mode Boundary           |
| ------------------------- | ------------------------------------- | -------------------------------------------- | --------------------------- | ----------------------- |
| Windows desktop local CUA | official plugin + Host                | pinned producer contract + packaged manifest | Start Local Helper Child    | desktop-continuous only |
| macOS desktop local CUA   | Computer Use settings + signed Helper | signed Helper/TCC                            | Install or start Helper.app | No change               |
| mobile remote             | `/remote` shared-host attachment      | Existing Asktop Host                         | Passage only/obsisted       | Do not create Helper    |

### 9.2 Relationship hierarchy

| Level          | Relations                                      | Reason                                                         |
| -------------- | ---------------------------------------------- | -------------------------------------------------------------- |
| must-inspect   | pixcode-cua package -> z-code staging/resolver | producer/consumer Same running time contract                   |
| must-inspect   | Host lifecycle -> official plugin credentials  | Helper ready to project                                        |
| should-inspect | electron-builder/runtime preparation           | Clean checkout must be recreateable.                           |
| invariant-only | macOS Helper/TCC/PiP                           | Windows migration cannot change upstream. macOS Semantic       |
| invariant-only | web remote shared-host                         | No new independent runtime                                     |
| evidence-only  | Windows live smoke                             | Proof of physical behaviour, no definition of product boundary |

### 9.3 Graph drift

Existing feature graph `boundary.cua-desktop-local` Description macOS-only, but live code already contains Windows Host branch. Amend it to read: macOS/Windows desktop-local, and fill in Windows runtime/Host code seeds; Whether "publication is available" is still available from this spec clean-package Gate Decision.

## 10. Use of case cutting and acceptance

| ID      | Setup                                      | Action                 | Assertions                                          | Status                            |
| ------- | ------------------------------------------ | ---------------------- | --------------------------------------------------- | --------------------------------- |
| WCFR-01 | clean pixcode-cua latest main              | build/package          | Capture, entry, native source are in the pack       | accepted                          |
| WCFR-02 | clean z-code checkout + fixed producer SHA | prepare runtime        | Generate without relying on signed files            | accepted                          |
| WCFR-03 | packaged Windows local desktop             | enable official plugin | Helper ready, 30 calls to exit without orphans      | accepted                          |
| WCFR-04 | occluded non-minimized test window         | capture                | WGC Return with HWND Bind non-empty pictures        | accepted                          |
| WCFR-05 | minimized/locked/high-IL target            | capture/action         | No fake success.                                    | accepted                          |
| WCFR-06 | foreground target changes before raw input | dispatch               | Action denied and not sent input                    | accepted                          |
| WCFR-07 | Unicode clipboard marker                   | write/read/restore     | Read back and restore original values accurately    | accepted                          |
| WCFR-08 | packaged Calculator AUMID                  | open/observe           | Unique HWND/PID Follow-state bound to the same app  | accepted                          |
| WCFR-09 | macOS/Linux build/tests                    | regression             | Existing behaviour and 30-tool status unchanged     | accepted                          |
| WCFR-10 | mobile/remote workspace                    | initialize             | Do not temporarily save or start independent Helper | Pruned: structure is not variable |

## 11. Submission strategy

- `pixcode-cua/main` One `feat(windows): forward-port CUA runtime onto current main` commit.
- `z-code/feat/cua-helper-app`: design spec committee separate from follow-up commission; Achieves the use of Conventional Committees.
- No push, no MR, no tag.

## 12. Completion of definitions

Windows Page Milestones are entered only if the following conditions are met:

1. `pixcode-cua` Newest Main + Single Windows forward-port Compmit can be banned by all necessary doors;
2. New producer committee by `z-code` Consumption through visible local producer paths;
3. Clean consumer processes generate Windows runtime assets, and do not rely on historical ignored files;
4. Packaged runtime resource to verify and start real Helper;
5. WGC, pointer, clipboard, AUMID and 30-tool focused/live (a) Reservations;
6. macOS/Linux, desktop/mobile/remote No variable returns;
7. Both warehouses have local commit and no push;
8. Remote Git SHA Pin, lockfile update and random machine clean save after explicitly leaving it to producer committee push, cannot be faked for pass in this round.
