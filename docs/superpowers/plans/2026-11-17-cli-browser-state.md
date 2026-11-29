# CLI Browser State Injection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `pixcode --browser-use=headless` Injects a read-only Playwright storage state file when creating the BrowserContext for each session; the source is `--browser-state <path>`, or the automatically loaded default file, which can be turned off with `--no-browser-state`.

**Architecture:** adapters add `storage-state.ts`, which is responsible for reading, zod verification, statistics and alarms. CLI startup verification and adapter reading share it for each session. The CLI entry parses the source and fails before creating app/session; the adapter passes the parsed object to `newContext` in `ensureSession`. The process model, session isolation and life cycle remain unchanged.

**Tech Stack:** TypeScript (ESM), zod 4 (adapters already depends on `zod@4.6.5`), playwright-core 1.59.1, vitest (adapters/browser-use-plugin), node:test (cli).

**Spec:** `docs/browser-use/2026-11-17-cli-browser-state-spec.md` (upper: `docs/browser-use/2026-07-13-cli-headless-cdp-backend-spec.md`).

## Global Constraints

- Working directory: worktree of this feature, branch `feat/cli-browser-state`. The following commands are executed from the worktree root directory.
- Parameters: `--browser-state <path>` (string), `--no-browser-state` (boolean); can only be used together with `--browser-use=headless`, and the two are mutually exclusive.
- Default file: `<home>/.pixcode/cli/browser-state.json`; `<home>` and `os.homedir()` have the same rules: Windows takes `env.USERPROFILE`, other platforms take `env.HOME`, and falls back to `os.homedir()` when it is empty (final review correction, see spec §4).
- Relative paths are resolved according to the CLI startup directory `(deps.cwd ?? process.cwd)()`, and the value is taken before `--cwd` overrides `commandDeps.cwd`.
- All parameter and file errors: exit code 1, occurs before app/session is created, no model request is sent, and Chromium is not started.
- No login files are accessed when headless is not enabled.
- No new environment variables or configuration file keys will be added.
- Error messages and logs must not contain the values ​​​​of cookies, localStorage, and IndexedDB; errors returned by the adapter to the model do not contain file paths; logs only record the source type and quantity, not the path.
- Three types of startup prompts (default file loaded, unknown fields, permissions too wide) write stderr at all entries, and write `deps.logger` (info/warn) at the same time.
- Known fields (the basis for judging unknown field alarms): top-level `cookies`, `origins`; cookie `name`, `value`, `url`, `domain`, `path`, `expires`, `httpOnly`, `secure`, `sameSite`, `partitionKey`, `_crHasCrossSiteAncestor`; origin `origin`, `localStorage`, `indexedDB`; localStorage items `name`, `value`.
- File I/O only uses asynchronous `fs/promises`, which only appears in the CLI entry layer and adapters.
- String constants are extracted as named constants; new code is not commented, only a line of Chinese comments is written for non-obvious constraints.
- Testing and documentation only use the `example.com` domain name and example paths such as `/Users/dev`.

## Review Focus

1. Files saved with Windows editor have UTF-8 BOM: they should be loaded normally without reporting invalid JSON. → Task 1 tests `strips a UTF-8 BOM`.
2. The `expires` exported by Playwright is a decimal number (such as `1795000000.5`): it should pass the verification. → Task 1 tests `loads a Playwright-exported file`.
3. The user writes `--browser-state=~/state.json` (`=` form, the shell does not expand `~`): it should exit with an error and display the parsed absolute path to let the user see the problem. → Task 3 tests `reports the resolved path when an explicit file is missing`.
4. The default path is a directory: handle it as "the default file exists but is invalid", and exit with an error and prompt `--no-browser-state`. → Task 3 Test `fails closed when the default path is a directory`.
5. There is no permission check on Windows: when `platform: "win32"` is used, no warning will be issued even if the mode is 0644. → Task 1 Test `skips the permission check on win32`.

---

### Task 1: Login state file loader

**Files:**

- Create: `apps/pixcode-cli/packages/adapters/src/browser/storage-state.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/browser/index.ts` (re-export at the end of the file)
- Test: `apps/pixcode-cli/packages/adapters/tests/browser-storage-state.test.ts`

**Interfaces:**

- Consumes: None.
- Produces (exported from `@pixcode/adapters/browser`):

  ```ts
  export function resolveDefaultBrowserStatePath(env: NodeJS.ProcessEnv): string;
  export type BrowserStorageState = {
    cookies?: BrowserStateCookie[];
    origins?: BrowserStateOrigin[];
  }; // z.infer
  export type BrowserStateFileErrorCode =
    | "missing"
    | "not_file"
    | "unreadable"
    | "invalid_json"
    | "invalid_schema";
  export class BrowserStateFileError extends Error {
    readonly name: "BrowserStateFileError";
    readonly code: BrowserStateFileErrorCode;
    readonly path: string; // Absolute path; do not enter message
    readonly issues: readonly string[]; // Only invalid_schema: field position, such as "cookies[0].sameSite"
  }
  export interface BrowserStateLoadResult {
    state: BrowserStorageState; // Unknown fields have been removed
    summary: { cookieCount: number; expiredCookieCount: number; originCount: number };
    unknownFields: string[]; // Remove duplicates and order by appearance, such as "cookies[].sourcePort"
    looseMode?: number; // POSIX and (mode & 0o077) !== 0 is mode & 0o777
  }
  export async function loadBrowserStorageState(
    path: string,
    options?: { platform?: NodeJS.Platform | string; nowMs?: () => number },
  ): Promise<BrowserStateLoadResult>;
  ```

- [ ] **Step 0: Prepare worktree dependencies and build products**

Run: `pnpm install && pnpm --dir apps/pixcode-cli build`
Expected: Installation and build successful. The tests and typechecks of each CLI package depend on the `dist` of the upstream package. An outdated dist will cause a large number of false failures.

- [ ] **Step 1: Write failed test `browser-storage-state.test.ts`**

Each use case writes files in the `mkdtemp` directory. Use cases and assertions:

- `loads a Playwright-exported file`: two cookies (`.example.com`, `expires: 1795000000.5`, `sameSite: "Lax"`, with `partitionKey` and `_crHasCrossSiteAncestor: false`; another `expires: -1`), one origin `https://app.example.com` (2 cookies localStorage, `indexedDB: []`) → `state` is deep equal to the input; `summary` is `{ cookieCount: 2, expiredCookieCount: 0, originCount: 1 }`; `unknownFields` is `[]`.
- `counts expired cookies`: one `expires: 1000`, `nowMs: () => 2_000_000` → `expiredCookieCount === 1`.
- `strips a UTF-8 BOM`: content starts with `\uFEFF` → loads normally.
- `classifies file errors`: does not exist → `code === "missing"`; the middle segment of the path is an ordinary file (ENOTDIR) → `"missing"`; directory → `"not_file"`; `"{"` → `"invalid_json"`.
- `reports schema issues by field location`: Construct `sameSite: "lax"`, both `url` and `domain`, no `url` and no `domain`/`path`, `expires: 0`, origin `"https://app.example.com/"`, origin `"file:///tmp"` → `code === "invalid_schema"`, `issues` contain `cookies[0].sameSite`, `cookies[0]`, `cookies[0]`, `cookies[0].expires`, `origins[0].origin`, `origins[0].origin` respectively.
- `never leaks values or the path in error messages`: a schema-error file whose cookie value is `"secret-cookie-value"` → neither `error.message` nor `String(error)` contains `"secret-cookie-value"` or the file path.
- `collects unknown fields`: top-level `version`, cookie `sourcePort`, origin `sessionStorage`, localStorage item `extra` → `unknownFields` is equal to `["version", "cookies[].sourcePort", "origins[].sessionStorage", "origins[].localStorage[].extra"]`; the returned `state` These fields are not included.
- `reports loose POSIX permissions` (`it.skipIf(process.platform === "win32")`): chmod 0o644 → `looseMode === 0o644`; chmod 0o600 → `looseMode` is `undefined`.
- `skips the permission check on win32`: 0o644 file + `platform: "win32"` → `looseMode` is `undefined`.
- `resolves the default path like os.homedir on each platform`: When `HOME` and `USERPROFILE` are set at the same time, darwin uses `HOME` as the root, win32 uses `USERPROFILE` as the root; `{}` uses `os.homedir()` as the root.

- [ ] **Step 2: Run the test and confirm the failure**

Run: `pnpm --dir apps/pixcode-cli/packages/adapters exec vitest run tests/browser-storage-state.test.ts`
Expected: FAIL, `../src/browser/storage-state.js` not found.

- [ ] **Step 3: Implement `storage-state.ts`**

- The schema is parsed with zod `looseObject`, and then the `unknownFields` is calculated using the known field list in Global Constraints, and finally the `state` containing only the known fields is output.
- The cookie rules are consistent with Playwright `addCookies`: `url` and `domain`/`path` are chosen (when there is `url`, there cannot be `domain` or `path`; when there is no `url`, both `domain` and `path` must be present); `expires` is `-1` or a number greater than 0; `sameSite` can only be `Strict`/`Lax`/`None`.
- origin rule: The protocol of `new URL(origin)` is `http:` or `https:`, and `.origin === origin`.
- `indexedDB` only verifies that it is an array, and the elements are transparently transmitted using `z.unknown()`.
- The path of zod issue is converted into `cookies[0].sameSite` format; cookie-level rule failure is recorded as `cookies[0]`.
- First `stat` (follow symbolic link): ENOENT/ENOTDIR → `missing`; non-ordinary file → `not_file`; other errors → `unreadable`. After reading, remove the leading `\uFEFF` and then `JSON.parse`.
- The message for each code uses named constants, such as `"Browser state file was not found"`, without path and value.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `pnpm --dir apps/pixcode-cli/packages/adapters exec vitest run tests/browser-storage-state.test.ts`
Expected: PASS

- [ ] **Step 5: Submit**

```bash
git add apps/pixcode-cli/packages/adapters/src/browser/storage-state.ts apps/pixcode-cli/packages/adapters/src/browser/index.ts apps/pixcode-cli/packages/adapters/tests/browser-storage-state.test.ts
git commit -m "feat(adapters): load and validate browser storage state files"
```

### Task 2: adapter injects login status in each session

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/browser/index.ts` (`ManagedCdpBrowserRuntimeOptions` about :24; `ensureSession` about :236-268)
- Modify: `apps/pixcode-cli/packages/adapters/src/browser/request.ts` (`classifyError`)
- Test: `apps/pixcode-cli/packages/adapters/tests/browser.test.ts` (extends `createFakePlaywright`, approx:353)

**Interfaces:**

- Consumes: `loadBrowserStorageState`, `BrowserStateFileError` of Task 1.
- Produces: `ManagedCdpBrowserRuntimeOptions.storageStatePath?: string` (absolute path).

- [ ] **Step 1: Write failing tests**

First let `newContext(options)` of `createFakePlaywright` record the received options into the `contextOptions` array of the return value. New use case:

- `creates contexts without storageState when no state path is configured`: `contextOptions[0]` does not have `storageState` and is still `acceptDownloads: false`, `viewport: { width: 1280, height: 720 }`.
- `injects the storage state into every session context`: Write a valid file; session-a and session-b are each executed once `newTab` → both `contextOptions[i].storageState` are equal to the file content.
- `rereads the state file for each new session context`: Rewrite the file (cookie value changes) after session-a is created, and then create session-b → The values ​​injected twice are different.
- `fails a session with backend_unavailable while the state file is invalid and recovers once fixed`: The file is written as `"{"`; session-c `newTab` → `ok === false`, `error.code === "backend_unavailable"`, `error.message` does not contain the file path; the number of `fake.contexts` remains unchanged. Repair the file and execute `newTab` → `ok === true` in the same session-c.

- [ ] **Step 2: Run the test and confirm the failure**

Run: `pnpm --dir apps/pixcode-cli/packages/adapters exec vitest run tests/browser.test.ts`
Expected: New use case FAIL (`storageState` is not injected, error code is `execution_error`).

- [ ] **Step 3: Implementation**

- `ensureSession` before `browser.newContext`: when `storageStatePath` is configured, call `loadBrowserStorageState` to take `state` and pass it in as `storageState`; if it is not configured, this key will not be passed. If the read fails, it will be thrown directly: the existing `#sessionPromises` will finally clear the failed promise, and the next request of the same session will be re-read.
- `classifyError`: Before regular judgment, `error instanceof BrowserStateFileError` returns `"backend_unavailable"`.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `pnpm --dir apps/pixcode-cli/packages/adapters exec vitest run tests/browser.test.ts tests/browser-storage-state.test.ts`
Expected: PASS

- [ ] **Step 5: Build adapters and submit**

Run: `pnpm --dir apps/pixcode-cli/packages/adapters build` (CLI reads dist through `@pixcode/adapters/browser`)

```bash
git add apps/pixcode-cli/packages/adapters/src/browser/index.ts apps/pixcode-cli/packages/adapters/src/browser/request.ts apps/pixcode-cli/packages/adapters/tests/browser.test.ts
git commit -m "feat(adapters): inject browser storage state into session contexts"
```

### Task 3: CLI parameters, source parsing and wiring

**Files:**

- Modify: `apps/pixcode-cli/packages/shared-types/src/index.ts` (`GlobalOptions`, about :30)
- Modify: `apps/pixcode-cli/packages/cli/src/arguments.ts` (approx: 24-29)
- Create: `apps/pixcode-cli/packages/cli/src/browser-state-option.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/run.ts` (after `--browser-executable` check: 412; scope check: 499-508)
- Modify: `apps/pixcode-cli/packages/cli/src/headless-browser.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/tui-command.ts` (approx. :41-55), `apps/pixcode-cli/packages/cli/src/tui-prompt-handler.ts` (approx. :53-67, :153)
- Modify: `apps/pixcode-cli/packages/i18n/src/locales/en-US.ts`, `zh-CN.ts` (help text, after about :35)
- Test: Create `apps/pixcode-cli/packages/cli/tests/browser-state-option.test.ts`; Modify `test` script of `apps/pixcode-cli/packages/cli/package.json` and add this file

**Interfaces:**

- Consumes: `resolveDefaultBrowserStatePath`, `loadBrowserStorageState`, `BrowserStateFileError` of Task 1; `storageStatePath` of Task 2.
- Produces:

  ```ts
  // shared-types
  export type GlobalBrowserStateSelection = { source: "explicit" | "default"; path: string };
  // GlobalOptions new: browserState?: GlobalBrowserStateSelection (default = no injection)

  // cli/src/browser-state-option.ts
  export const BROWSER_STATE_REQUIRES_HEADLESS_ERROR =
    "--browser-state and --no-browser-state require --browser-use=headless.";
  export const BROWSER_STATE_CONFLICT_ERROR =
    "--browser-state cannot be used with --no-browser-state.";
  export function validateBrowserStateFlags(input: {
    browserUse: GlobalOptions["browserUse"];
    explicitPath: string | undefined;
    disabled: boolean;
  }): string | undefined; // Synchronous, return error text or undefined
  export async function resolveBrowserStateSelection(input: {
    explicitPath: string | undefined;
    disabled: boolean;
    launchCwd: string;
    env: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform | string;
  }): Promise<
    | {
        ok: true;
        selection?: GlobalBrowserStateSelection;
        notices: string[];
        logSummary?: BrowserStateLoadResult["summary"];
      }
    | { ok: false; error: string }
  >;
  // createTuiSubmitPrompt adds the last positional parameter: browserState?: GlobalOptions["browserState"]
  ```

- [ ] **Step 1: Write failure test `browser-state-option.test.ts`**

Follow `createContext` and the fake deps in `tests/workflow-mode-option.test.ts`. Use `deps.env = { HOME: <temp dir> }` to control the default path and `deps.cwd = () => <temp dir>` to control the launch directory; the `createManagedCdpBrowserRuntime` stub records the received `storageStatePath`. Test cases:

- `does not touch any state file without --browser-use=headless`: HOME drops an invalid default file, run normal `--prompt` → exit code 0.
- `rejects state flags without headless`: `--browser-state x.json --prompt p` and `--no-browser-state --prompt p` → exit code 1, stderr equals `BROWSER_STATE_REQUIRES_HEADLESS_ERROR + "\n"`, no call to `createPixCodeApp`.
- `rejects both state flags together` → exit code 1, stderr contains `BROWSER_STATE_CONFLICT_ERROR`.
- `keeps app-server rejecting headless browser flags`: `["app-server", "--browser-use=headless", "--browser-state", <invalid file>]` → exit code 1, stderr is the existing `--browser-use=headless can only be used with --prompt, --target, or tui.`, not a file error (which shows the file was not read).
- `passes no state path when the default file is absent` → `storageStatePath` is `undefined` and stderr is empty.
- `loads the default file and prints a notice` → `storageStatePath` is equal to `<HOME>/.pixcode/cli/browser-state.json`; stderr contains `"Loaded default browser state"` and `"--no-browser-state"`.
- `skips the default file with --no-browser-state`: The default file content is invalid → exit code 0, `storageStatePath` is `undefined`.
- `resolves an explicit relative path against the launch directory`: `--cwd` points to another directory, `--browser-state ./state.json` is relative to the launch directory → `storageStatePath` is equal to `<launchCwd>/state.json`.
- `reports the resolved path when an explicit file is missing`: `--browser-state=~/missing.json` → exit code 1, stderr contains `join(launchCwd, "~", "missing.json")`, `createManagedCdpBrowserRuntime` and `createPixCodeApp` were not called.
- `fails closed when the default file is invalid`: The default file is `"{"` → exit code 1, stderr contains the default file path and `"--no-browser-state"`.
- `fails closed when the default path is a directory` → Same as above.
- `prints schema issues without values`: cookie value is `"secret-cookie-value"`, `sameSite: "lax"` → exit code 1, stderr contains `cookies[0].sameSite` but does not contain `"secret-cookie-value"`.
- `warns about unknown fields and loose permissions` (POSIX only permissions section): The file contains `cookies[].sourcePort`, chmod 0o644 → exit code 0; stderr contains `"cookies[].sourcePort"` and `"chmod 600"`.
- `passes the selection into the TUI browser runtime`: `["tui", "--browser-use=headless", "--browser-state", <file>]`, `runTui` stand-in triggers first app creation via `options.loadStartupOptions` → `storageStatePath` equals the absolute path to the file.

- [ ] **Step 2: Run the test and confirm the failure**

Run: `pnpm --dir apps/pixcode-cli/packages/cli exec node --disable-warning=DEP0205 --import tsx --test tests/browser-state-option.test.ts`
Expected: FAIL (unknown parameter, or missing `browser-state-option.js`).

- [ ] **Step 3: Implementation**

- `arguments.ts`: Added `"browser-state": { type: "string" }`, `"no-browser-state": { type: "boolean" }`.
- `run.ts`: Call `validateBrowserStateFlags` after `--browser-executable` verification. If there is an error, write to stderr and return 1. After `BROWSER_USE_SCOPE_ERROR` is checked and before `resolveCliCwd`, `resolveBrowserStateSelection` is called when `browserUse === "headless"`, where `launchCwd` takes `(deps.cwd ?? process.cwd)()` and `env` takes the existing `env` variable. On failure, write to stderr and return 1; on success, write `notices` to stderr line by line, use `deps.logger` to log the source type and `logSummary`, and set `options.browserState = selection`.
- `browser-state-option.ts`: for file errors, stderr text = `error.message` + `: <path>`; for `invalid_schema`, append ` (fields: <issues joined with ", ">)`; when `source` is the default file, append `Fix the file or pass --no-browser-state.`. When the default file yields `missing`, treat it as not selected and do not report an error. Hint text uses named constants: default file loaded, unknown fields (list `unknownFields`), overly loose permissions (show octal mode and `chmod 600 <path>`).
- `headless-browser.ts`: Add `browserState` to Pick of `options` and pass `storageStatePath: options.browserState?.path`.
- TUI: `tui-command.ts` uses `options.browserState` as the last parameter of `createTuiSubmitPrompt`; `tui-prompt-handler.ts` adds the last parameter with the same name and passes it to `createCliHeadlessBrowserRuntime` together at :153.
- i18n: Add two lines each after `--browser-executable` for both help texts:
  - en-US: `--browser-state <path> Playwright storage state injected into headless Browser Use sessions`, `--no-browser-state Skip the default browser state file (~/.pixcode/cli/browser-state.json)`
  - zh-CN: localized versions of the two help lines above.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `pnpm --dir apps/pixcode-cli/packages/shared-types build && pnpm --dir apps/pixcode-cli/packages/cli exec node --disable-warning=DEP0205 --import tsx --test tests/browser-state-option.test.ts`
Expected: PASS

- [ ] **Step 5: Run CLI full test, typecheck, lint**

Run: `pnpm --dir apps/pixcode-cli/packages/cli test && pnpm --dir apps/pixcode-cli typecheck && pnpm --dir apps/pixcode-cli lint`
Expected: All passed. Existing `cli.unit.test.ts` headless use cases are not affected.

- [ ] **Step 6: Submit**

```bash
git add apps/pixcode-cli/packages/shared-types/src/index.ts apps/pixcode-cli/packages/cli apps/pixcode-cli/packages/i18n/src/locales
git commit -m "feat(cli): add --browser-state and default browser state loading"
```

### Task 4: Real browser E2E, document finalization and manual acceptance

**Files:**

- Modify: `apps/pixcode-cli/packages/browser-use-plugin/test/headless-browser.e2e.test.ts`
- Modify: `apps/pixcode-cli/docs/usage/02-cli-reference.md` (about :29)
- Modify: `docs/browser-use/2026-11-17-cli-browser-state-spec.md` (status line same as §12)

**Interfaces:**

- Consumes: `storageStatePath` of Task 2.

- [ ] **Step 1: Write E2E use case `injects storage state through MCP js and the managed CDP backend`**

Inherit the broker, MCP client and `realBrowserTest` skeleton of existing use cases. New fixture server: `/` The returned page writes `document.cookie` and `localStorage.getItem("token")` into the two elements `#cookie` and `#token`. The server never sets cookies, so cookies appearing on the page can only come from injection. Generate a state file in the temporary directory: cookie `{ name: "sid", value: "e2e-cookie", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }`; origin is the origin of the fixture, localStorage `token = "e2e-token"`. After `createManagedCdpBrowserRuntime({ executablePath, storageStatePath })`, open the fixture through `js` and read the text of the two elements. The assertion output contains `"sid=e2e-cookie"` and `"e2e-token"`.

- [ ] **Step 2: Run the real browser link**

Run: `pnpm --dir apps/pixcode-cli test:browser-headless`
Expected: PASS for both use cases (requires Chrome/Chromium on the machine).

- [ ] **Step 3: Update documentation**

- `02-cli-reference.md`: Add `--browser-state <path>`, `--no-browser-state` and default file location after `--browser-use=headless`, and explain that `playwright open --save-storage <file> <url>` can be used to generate files.
- spec: status changed to "Implemented"; §12 records the actual changed files, number of test cases and E2E results.

- [ ] **Step 4: Architecture and open source inspection**

Run: `pnpm architecture:check --changed && node opensource/tools/check-competitor-terms.mjs docs/browser-use/2026-11-17-cli-browser-state-spec.md apps/pixcode-cli/docs/usage/02-cli-reference.md`
Expected: Passed; 0 competing keywords.

- [ ] **Step 5: Submit**

```bash
git add apps/pixcode-cli/packages/browser-use-plugin/test/headless-browser.e2e.test.ts apps/pixcode-cli/docs/usage/02-cli-reference.md docs/browser-use/2026-11-17-cli-browser-state-spec.md
git commit -m "test(browser-use): cover storage state injection end to end"
```

- [ ] **Step 6: Manual acceptance BST-012 (requires user participation)**

Log in with `node node_modules/playwright-core/cli.js open --channel chrome --save-storage <0700 directory>/state.json <site requiring login>`, then close the window. Next run the built CLI: `pixcode --browser-use=headless --browser-state <file> --prompt "Open <target page> and tell me the page title"`. Expected: the answer is the target page title, not the login page. Record the result in spec §12 (without internal domain names), then delete the state file.
