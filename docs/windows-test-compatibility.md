# Windows Unit Test Compatibility Specification (spec)

## Background

On Windows development machines, `pnpm test` once failed broadly (56 files / 161 cases) and intermittently exited with
`0xC0000005` (ACCESS_VIOLATION) crashes. After per-case characterization, about 97% were Windows environment compatibility
issues across 8 root-cause categories; this specification records each category's fix and rules future tests must follow.
Branch: `fix/windows-unit-test-compat`.

## Post-rebase Status (2026-08-24, baseline origin/staging c8c15b8d02)

After rebasing to latest staging, full unit tests show **9 failures / 12444 passes**, with no crashes. Remaining composition:

| Category                                    | Count | Description                                                                                                                                                                                |
| ------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Windows process tree reclamation residue    | 3     | `pixcodeAgentProcessManager`; lifecycle fixtures work reduced this from 8 to 3                                                                                                             |
| Staging stock drift (fails on any platform) | 3     | settings MCP/skill/subagent scope badge `formatCanonicalPluginName` assertions; `a9263f3d03` removed that call from list components without syncing tests, needs business characterization |
| Cross-platform drift                        | 2     | `feedbackHttpClient`, `stdioDesktopPresentationSurface` (see below)                                                                                                                        |
| flaky (load timeout)                        | 1     | `appUsagePanel`, passes when run alone                                                                                                                                                     |

Rebase incidental handling: staging's CUA single-package merge (broker 51 files merged into `@pixcode/pixcode-cua`)
removed `launchSocketPath` / `reservedTransport` (rendezvous `.pending` handover mechanism),
and local windowsCuaDevHelperHost / node.ts and related tests have aligned to the new API (Windows named pipes
have no fs handover semantics; socketPath is the sole source of truth; caller_timeout always warming up fail-closed).

## Environment Facts (Read This Section First)

| Fact                                                                                                                | Impact                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository `core.autocrlf=true`, workspace text is CRLF                                                             | All tests "reading source and asserting fragments" must normalize line endings                                                               |
| Git Bash injects `/usr/bin` (GNU tar 1.35) at front of PATH                                                         | GNU tar treats `C:` in archive arguments as remote host; macOS/Linux commands like `zip`/`ditto` missing                                     |
| Real Windows user PATH has System32 early (bsdtar)                                                                  | Product uses bsdtar on user machines; test environment must restore same order in vitest.setup.ts                                            |
| NTFS does not preserve POSIX exec bits (0o111 always 0)                                                             | Exec-bit assertions effective only on POSIX hosts                                                                                            |
| Windows cannot delete directories that are any process's cwd; rename of same target during open handles gives EPERM | Teardown order for child-process lifecycle tests has hard constraints                                                                        |
| `node:fs` globSync returns backslash paths on Windows                                                               | Glob results must be normalized before prefix filtering                                                                                      |
| Product control endpoints on Windows use `\\\\.\\pipe\\...` named pipes                                             | IPC tests must construct endpoints by platform; skipping product chains because POSIX socket fixtures report EACCES on Windows is prohibited |

## Fixed 8 Root Causes and Rules

1. **CRLF (16 cases / 12 files)**: Added `packages/{ui,desktop}/test/readSourceText.ts`
   (converts `\r\n -> \n` after reading). Rule: contract tests reading source must use `readSourceText` /
   `readSourceTextAsync`; bare `readFileSync + toContain(multi-line fragment)` is prohibited.
2. **Fixtures injecting Windows paths produce illegal JSON (7 cases)**: Placeholder replacement must replace together with quotes
   using `JSON.stringify(path)` output; bare-path `replaceAll` into JSON strings is prohibited.
3. **GNU tar / zip / ditto (21 cases)**:
   - vitest.setup.ts prepends System32 to PATH (on Windows when System32 has tar.exe);
   - Product `stageRelease` on Windows uses `tar -a` to write zip (**real product bug fix**,
     Windows machines have no `zip` command); POSIX hosts retain `zip`;
   - Tests creating zip fixtures use `tar -acf` on Windows; cases depending on `ditto` skip on win32.
4. **Unix socket / macOS-only chains (about 50 cases)**: CUA permission proxy is macOS/Linux-only
   (.app / LaunchServices / codesign / ps+SIGTERM); related describe/it use
   `describe.skipIf(process.platform === "win32")` with reasons noted; platform-independent pure-logic
   groups keep running. PixCode Server control channel is not in this category: Windows product implementation uses named
   pipes, and tests must cover via `resolveServerLayout(...).controlEndpoint` or equivalent platform endpoint
   helpers. Rule: skips must clearly state "why the product does not support Windows"; uncommented skips are prohibited.
5. **Path separators (about 20 cases)**: For cases mocking POSIX-style input, expected values are constructed from the same source as the product
   (`join` / `resolve` / `path.delimiter`), verifying join semantics rather than separator glyphs.
   Exception: product hard-coded POSIX literals (e.g., flatpak export paths) keep literal expectations.
6. **Exec-bit assertions (3 places)**: Wrap with `if (process.platform !== "win32")`.
7. **pdfjs cMapUrl (1 case, also suspected 0xC0000005 source)**: Node factory uses fs.readFile
   to read cMapUrl-joined paths; the sole cross-platform viable form is "forward-slash fs path + /".
   `file://` URLs and backslash paths are both unusable (verified by testing).
8. **Teardown EPERM**: Test teardown rm adds `maxRetries/retryDelay` (Node official
   Windows file-lock mechanism). Note: **retry cannot save long-held handles** (see below).

## Known Unfixed (Needs Dedicated Work, Do Not Blindly Work Around)

### Incomplete Windows Process Tree Reclamation (Current Largest Remaining Failure Source)

Symptoms: `pixcodeAgentProcessManager` (8 cases) reports
`runtime process tree cleanup incomplete; remaining pid=...`; its derivative effects cause
`pixcodeAgentService(.v4)` / `localServicesRemoteAuthority` / `daemonRegistration`
(about 32 cases) to EPERM when deleting temp directories in afterEach — **when agent child processes have not fully exited,
cwd occupies directories, and Windows cannot delete any process's cwd directory** (verified with minimal repro:
process alive -> EPERM always fails; after exit -> deletion succeeds).

The Windows branch of `processTreeTerminator.ts` (taskkill /T /F + fail-closed identity verification)
design semantics need full investigation before changes; workarounds like "mindless sleep before deleting directories" or "skipping identity verification" are prohibited.
Investigation entry: `cleanupManagedProcessForShutdown` -> `forceTerminateWindowsProcessTree`
-> `processTreeWaiter` residual reporting, capturing actual taskkill output and exit timing.

### Product Design Gap: Project Memory Stable Read vs Windows rename

`projectMemoryStableRead`'s premise "reader holds O_RDONLY handle, concurrent party atomically renames to update"
does not hold on Windows: renaming the same target while holding an open handle inevitably gives EPERM (verified by minimal repro).
The test side has changed to a dual-platform consistent order of "rename first, then open", but **the product will still encounter this in real Windows concurrency scenarios**; a Windows branch design is needed (e.g., rename failure degrades to copy+truncate, or writer-side
retry). After fixing, restore the original mock order as regression.

### 3 Cross-Platform Real Failures (Not Windows Issues, Need Business Characterization)

- `stdioDesktopPresentationSurface`: expects assembly to pass `presentationSurface: "desktop"`,
  but `packages/server/src` has no such field (services layer does);
- `feedbackHttpClient`: PIXCODE_ENV=test expects base `pixcode.uthakkan.in`, actual `pixcode.uthakkan.in`;
- `useCodingPlanQuotaResetUi`: mock received `builtin:personal-granted`, expected `builtin:team`.

### Intermittent 0xC0000005

During full runs, vitest workers occasionally crash natively (reproduced once this round before the pdfjs CMap case fix).
Not reproduced again after the pdfjs fix, but inconclusive; if reproduced, prioritize investigating that case and native module load order.

## Security Note

(Historical record) When `changelogAiClient` failed, vitest printed complete real environment variables (including API keys,
JWTs) into test output; that test was deleted along with staging `b232f93ab1` removing the custom changelog pipeline,
but the behavior "vitest assertion failures print whole mock argument objects" remains — any test asserting spawn
options should avoid putting real env into diffable objects. Local debug logs must be cleaned promptly,
and leaked credentials should be rotated.

## New Regression Constraints After Rebase (2026-08-21)

- JSON-format Windows service descriptors must be `JSON.parse`d before asserting fields; matching raw backslash paths directly against
  serialized text is prohibited.
- Test temporary paths must be constructed with `join`; PATH in fixtures must be constructed with `path.delimiter`.
- macOS CUA tests fall into two categories: injectable-platform pure-logic tests explicitly pass `platform: "darwin"`;
  test groups depending on real Darwin native ABI explicitly skip on Windows, while platform-independent policy tests keep running.
- Repo Wiki JSON state must use shared atomic write utilities, avoiding cancel/generate concurrency reading half-written JSON.
- Coding Plan history/read deduplication must include provider/organization/project scope; using only
  `usedAt` is prohibited, otherwise identical timestamps cause different plans to swallow each other's reports.
- When tests simulate background lifecycle writes via timers, they must hold and await that Promise before teardown;
  temporary file names must be unique; fire-and-forget writes to fixed `.test.tmp` are prohibited.
- Atomic replacement scenarios of "rename overwriting target file while holding a read-only handle" hold only on POSIX; Windows
  returns `EPERM` per file sharing modes, so such POSIX-semantics tests must be explicitly isolated and not disguised as cross-platform contracts.
