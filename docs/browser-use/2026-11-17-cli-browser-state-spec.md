# CLI Headless Browser Login-State Injection Specification

> Status: Implemented.
>
> Date: 2026-11-17.
>
> Parent specification: `2026-07-13-cli-headless-cdp-backend-spec.md`.

## 1. Feature summary

The Chromium started by `--browser-use=headless` uses a temporary profile, with one isolated
BrowserContext per PixCode session. So at task start the browser has no login state at all; sites requiring QR-code login are very hard to log into under headless.

This feature lets the CLI inject a read-only login-state snapshot (a Playwright storage state file) when creating a BrowserContext.
The Chromium process model, temporary profile, session isolation, and lifecycle are all unchanged.

```text
storage state file (read-only)
  -> CLI parameter boundary: resolve source, read, validate
  -> managed CDP adapter: re-read on each session's context creation
  -> browser.newContext({ storageState, acceptDownloads: false, viewport })
  -> that session's tabs visit sites carrying the login state
```

## 2. Clarification record and fixed boundaries

| Question                        | User confirmation                       | Fixed boundary                                                                                                                 |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| How to reuse login state        | User chose snapshot injection           | No shared Chromium, no persistent profile; see §3 for the trade-off                                                            |
| Login changes during a session  | Recommended approach adopted            | Not written back to the file; the CLI is read-only on the file                                                                 |
| File format                     | Recommended approach adopted            | Playwright storage state, no custom format                                                                                     |
| How to pass the file to the CLI | User confirmed implementing both        | Explicit `--browser-state <path>`; when not passed, the default file auto-loads; `--no-browser-state` disables default loading |
| Where the file comes from       | Recommended approach adopted            | This specification provides no login or export command; users generate it with Playwright tooling, see §5.4                    |
| When the file is read           | Recommended approach adopted            | Read and validated once at startup; re-read on each session's context creation                                                 |
| Real-site acceptance            | User chose a real-site experiment first | The experiment passed (§10); this specification does not modify browser characteristics such as User-Agent                     |

## 3. Approach trade-offs

| Approach                    | How it works                                                                  | Conclusion  | Reason                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------- |
| A Persistent profile        | `launchPersistentContext` with a fixed directory                              | Dropped     | Only one process can open the profile at a time; users often run several browser-using CLIs at once        |
| B Snapshot with write-back  | Inject at session start, write back at the end                                | Dropped     | Multiple writers overwrite each other; write-back merging cannot express "logged out"                      |
| C1 Shared Chromium          | The first CLI opens a debug port, other CLIs connect with `connectOverCDP`    | Dropped     | Multiple clients interfere with each other, see the experiment below; the debug port has no authentication |
| C2 Browser host process     | A single-instance host holds the profile, CLIs send browser commands over IPC | Not for now | Solves concurrency, but adds a process type, an IPC protocol, and version compatibility — a large change   |
| Inject a read-only snapshot | `newContext({ storageState })`                                                | **Adopted** | No process-model change; only one writer, no races; no new attack surface; small change                    |

Costs of the chosen approach:

- Login changes arising during a session (for example, the Agent logging into a new site mid-task) are not saved.
- The file does not update automatically. When a site's login expires, the user regenerates the file.
- If a site rotates refresh tokens and detects reuse of an old token, several CLIs sharing the same old snapshot may get logged out.
  This varies by site and must be verified site by site.

C1 experiment record (Playwright 1.59.1 + local Chrome on macOS, 2026-11-17):

- After starting Chrome, waiting for `DevToolsActivePort` took about 0.6s; starting another Chrome on the same profile, the second exited immediately with exit code 21.
- When client B had no dialog listener, Playwright auto-dismissed a confirm on A's page (`client/browserContext.js:122`);
  after B added an empty listener, A handled its own dialogs normally.
- While a dialog on A's page was open, B's `connectOverCDP` blocked until the dialog was handled; after A was SIGKILLed, B's connection kept timing out.
  Closing the orphan page first with a browser-level `Target.closeTarget` let B connect in 11ms.
- After a client was SIGKILLed, the tabs it created remained in the browser.

## 4. CLI contract

New global parameters:

```text
--browser-state <path>
--no-browser-state
```

Default file: `<home>/.pixcode/cli/browser-state.json`. `<home>` follows the same rules as `os.homedir()`: `USERPROFILE` on Windows,
`HOME` on other platforms, falling back to `os.homedir()` when empty. This keeps the default file consistent with CLI file locations such as `~/.pixcode/cli/db/db.sqlite`;
on Windows, a `HOME` set by environments like Git Bash does not change the default location.

Examples:

```bash
pixcode --browser-use=headless --browser-state ./app-state.json \
  --prompt "Open https://app.example.com/docs/123 and summarize the contents"

# When the default file exists, it will not be loaded this time.
pixcode --browser-use=headless --no-browser-state --prompt "..."
```

Source resolution (in `run.ts`, in the same place as the `--browser-executable` validation):

```text
Is --browser-use=headless present?
 ├─ No → do not resolve a source, do not touch any login-state file
 │         --browser-state or --no-browser-state present → error exit
 └─ Yes
     ├─ --browser-state and --no-browser-state both present → error exit
     ├─ --no-browser-state → source = none
     ├─ --browser-state <path> → source = explicit
     │     Relative paths resolve against the CLI's startup working directory (same rule as --cwd itself, unaffected by --cwd)
     │     File missing, not a regular file, unreadable, invalid JSON, or schema validation failure → error exit
     └─ Neither parameter → check the default file
           Missing → source = none (same behavior as today)
           Present → read and validate
                  Failure → error exit, prompting to fix the file or use --no-browser-state
                  Success → source = default
```

Rules:

- All parameter and file errors occur before app/session creation: exit code 1, no model request sent, no Chromium started.
- At startup there are three kinds of hints: the default login-state file was loaded (`source = default`, noting `--no-browser-state` can disable it),
  unknown-field warnings (§5.2), and file-permission warnings (§5.3). All three are written to stderr at every entry point, and also to the log.
  The TUI uses the alternate screen, so these hints are invisible during the session and appear in the terminal only after exit; this specification does not add a TUI
  startup-notification channel for this.
- `pixcode app-server` rejects these two parameters, consistent with the `--browser-use` scoping rules; Desktop and Web Remote
  are unaffected.
- No new environment variables, no new config-file keys.
- `--no-browser` still means only "do not open a browser for OAuth login" and is unrelated to this feature.

## 5. File contract

### 5.1 Format

Uses the Playwright storage state format, for example:

```json
{
  "cookies": [
    {
      "name": "session",
      "value": "…",
      "domain": ".example.com",
      "path": "/",
      "expires": -1,
      "httpOnly": true,
      "secure": true,
      "sameSite": "Lax"
    }
  ],
  "origins": [
    {
      "origin": "https://app.example.com",
      "localStorage": [{ "name": "token", "value": "…" }],
      "indexedDB": []
    }
  ]
}
```

The browser decides which cookies each request carries from each cookie's own `domain`, `path`, `secure`, `sameSite`, and `expires`;
localStorage and IndexedDB match exactly by `origin` (scheme + host + port). The file needs no extra annotation of "which site it belongs to".

### 5.2 Runtime schema

The schema lives in adapters, uses zod, and is shared by CLI startup validation and adapter reads:

- The top level is an object; `cookies` and `origins` are both optional arrays. Both empty is also valid, equal to no login state, and only logged.
- Cookie: `name` and `value` are required strings; either `url` must be provided, or both `domain` and `path`;
  `expires` is a number; `httpOnly` and `secure` are booleans; `sameSite` can only be `Strict` / `Lax` / `None`;
  `partitionKey` is an optional string.
- Origin: `origin` must be an http or https origin, i.e. the origin parsed as a URL equals the original value;
  `localStorage` is an array of `{ name, value }` string pairs; `indexedDB` is optional, and here only its being an array is checked,
  with its internal structure left for Playwright to validate.
- All fields Playwright itself exports count as known fields, including `_crHasCrossSiteAncestor`, and do not trigger unknown-field warnings.
- Unknown fields: not rejected. At startup a warning is printed once, listing field paths (for example `cookies[].sourcePort`), without printing values.
  Playwright's validator silently drops unknown fields (`protocol/validatorPrimitives.js:139`), so the user needs a hint.
- Error messages contain only the file path and the location of the offending field, never cookie, localStorage, or IndexedDB values.

### 5.3 Security

- The file's contents are equivalent to plaintext credentials.
- POSIX: when `(mode & 0o077) !== 0`, i.e. group or other users have any permission, startup warns on stderr and suggests
  `chmod 600`. Warning only, startup is not blocked. Windows is not checked.
- Logs record only the source type (`explicit` / `default`) and count summaries: number of cookies, how many of them are expired, number of origins.
  Neither the file path nor any values are logged.
- The descriptor `metadata` contains no file path or source, following the parent specification §4.

### 5.4 Generating the file (out of scope for this feature)

- `playwright open --save-storage <file> <url>`: exported when the user closes the last tab after logging in, or presses Ctrl+C.
- Playwright script: `context.storageState({ path, indexedDB: true })`.
- Export must happen while the browser is still running. A Chrome restart discards session cookies (`expires: -1`), and exporting from the profile afterwards
  would miss those cookies.
- Replacing an existing file must be atomic: write a temp file first, then rename. Otherwise a session being created may read an incomplete file and fail.

## 6. Injection timing and lifecycle

```text
CLI startup
  Resolve source → read and validate (exit on failure)
  → Print warnings: unknown fields, file permissions
  → Pass only { source, path } to the adapter (no path when source = none)

First time the Agent uses the browser in session S
  ensureBrowser()                         unchanged
  ensureSession(S)
    source ≠ none → re-read and validate the file
    → newContext({ storageState: parsed object, acceptDownloads: false, viewport })
        Inside Playwright: addCookies
                         → open a hidden page per origin (requests intercepted, no network access)
                         → write localStorage / IndexedDB → close hidden pages
    → new ManagedCdpSession(context)      hidden pages already closed, not registered as tabs

Cookie and storage changes in S
  Live only in S's context, discarded with the context at closeSession, never written back to the file

New session S2 in the same TUI process
  Re-reads the file → a file the user replaced takes effect for S2; S's already-created context is unchanged
```

- If the file is deleted or replaced with invalid content at runtime: sessions creating a new context afterwards get
  `backend_unavailable` for their browser requests, with a message explaining the login-state file is unavailable but not containing the file path. There is no fallback to no login state.
  Other sessions and the Chromium process are unaffected. That session's next browser request retries context creation,
  so after fixing the file the user does not need to reopen the session.
- Sub-sessions (subagents) also create contexts through `ensureSession`, so they inject the same file.
- More origins and larger IndexedDB make a session's first browser use slower. This feature sets no size cap.
- Chromium process, generation, cancellation, and close semantics are all unchanged.

## 7. Code locations

| Location                                                                     | Change                                                                                                                       |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `apps/pixcode-cli/packages/cli/src/arguments.ts`                             | Add `browser-state` (string) and `no-browser-state` (boolean)                                                                |
| `apps/pixcode-cli/packages/cli/src/run.ts`                                   | Beside the `--browser-executable` validation, resolve the source, invoke validation, handle errors and the default-file hint |
| `apps/pixcode-cli/packages/shared-types/src/index.ts`                        | `GlobalOptions` gains login-state source fields                                                                              |
| `apps/pixcode-cli/packages/cli/src/headless-browser.ts`                      | Pass the source to `createManagedCdpBrowserRuntime`                                                                          |
| `apps/pixcode-cli/packages/adapters/src/browser/storage-state.ts` (new file) | Default path, zod schema, async read and validation, unknown-field collection, POSIX permission check                        |
| `apps/pixcode-cli/packages/adapters/src/browser/index.ts`                    | `ManagedCdpBrowserRuntimeOptions` gains `storageStatePath`; `ensureSession` reads then injects                               |
| Docs                                                                         | `apps/pixcode-cli/docs/design/v2/commands.md`, `apps/pixcode-cli/docs/usage/02-cli-reference.md`, parent specification       |

File I/O appears only in the CLI entry layer and adapters, consistent with the CLI's external I/O boundary rules.

## 8. State space and pruning

| Candidate | Combination                                    | Classification    | Rationale                                                              |
| --------- | ---------------------------------------------- | ----------------- | ---------------------------------------------------------------------- |
| BST-001   | headless, no parameters, no default file       | accepted          | Same behavior as today                                                 |
| BST-002   | headless + explicit file                       | accepted          | Main path                                                              |
| BST-003   | headless + default file                        | accepted          | Main path                                                              |
| BST-004   | Default file present + `--no-browser-state`    | accepted          | Off switch                                                             |
| BST-005   | headless not enabled + any new parameter       | accepted          | Parameter-boundary error                                               |
| BST-006   | Explicit and off parameters both present       | accepted          | Parameter-boundary error                                               |
| BST-007   | File missing or invalid (explicit / default)   | accepted          | Fails before startup                                                   |
| BST-008   | File replaced or deleted at runtime            | accepted          | New sessions use the new file; invalid fails, no fallback              |
| BST-009   | TUI multi-session                              | accepted          | Each context injects independently, tabs still invisible to each other |
| BST-010   | subagent                                       | accepted pairwise | Injects the same file as the parent session                            |
| BST-011   | app-server + new parameters                    | accepted          | Rejected                                                               |
| BST-012   | Write-back or merging                          | pruned            | No write-back                                                          |
| BST-013   | Other formats (cookies.txt, extension exports) | pruned            | Non-goal                                                               |
| BST-014   | Windows permission check                       | pruned            | No POSIX mode                                                          |

## 9. Acceptance cases

| Case    | Setup / action                                                                                                                                          | Assertions                                                                                                                                              | Evidence                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| BST-001 | No default file under a temp HOME                                                                                                                       | Context creation carries no storageState                                                                                                                | CLI unit + adapter unit                                                                |
| BST-002 | `--browser-state` points at a valid file                                                                                                                | Every session's newContext receives the parsed object                                                                                                   | adapter unit (fake Playwright)                                                         |
| BST-003 | A valid default file under a temp HOME                                                                                                                  | Auto-injected; `--prompt` prints one hint line on stderr                                                                                                | CLI unit                                                                               |
| BST-004 | Default file present + `--no-browser-state`                                                                                                             | File not read, not injected                                                                                                                             | CLI unit                                                                               |
| BST-005 | headless not enabled + any new parameter                                                                                                                | Exit code 1; no app/session                                                                                                                             | CLI unit                                                                               |
| BST-006 | Both new parameters present                                                                                                                             | Exit code 1                                                                                                                                             | CLI unit                                                                               |
| BST-007 | File missing, invalid JSON, schema error (explicit / default)                                                                                           | Exit code 1; no Chromium; errors contain no cookie values                                                                                               | CLI unit + schema unit                                                                 |
| BST-008 | Replace the file between two sessions; then make the file invalid                                                                                       | The second session uses the new content; later sessions return `backend_unavailable`                                                                    | adapter unit                                                                           |
| BST-009 | Unknown fields, permissions 0644                                                                                                                        | Warning lists field paths and the permission suggestion; startup not blocked                                                                            | schema unit + CLI unit                                                                 |
| BST-010 | Local HTTP fixture: `/echo` returns the request's Cookie header, the page reads localStorage; generate a file pointing at the fixture origin at runtime | Through `mcp__node_repl__js` → browser-client → broker → port → Chromium, both cookie and localStorage take effect; a run without the file sees neither | `test:browser-headless` real Chromium E2E                                              |
| BST-011 | Two sessions in the same TUI                                                                                                                            | Both have login state, tabs invisible to each other                                                                                                     | adapter integration                                                                    |
| BST-012 | Real site: after the user exports login state, open a login-required page with the implemented `pixcode --browser-use=headless --browser-state`         | The page stays on the target page, no redirect to the login page                                                                                        | Manual acceptance record (the §10 experiment already passed with an equivalent launch) |

## 10. Risks to verify

Injection only proves cookies and storage were written into the browser, not that the site accepts the session. Export usually happens in a headed browser,
while injection runs in headless Chromium, with these differences:

- The headless User-Agent contains `HeadlessChrome`;
- Playwright enables `--enable-automation` by default, so `navigator.webdriver` is true;
- The browser used for export and the Chrome/Chromium version the CLI finds may differ.

If a site binds the session to the UA or device characteristics, the injected session may be invalid.

Real-site experiment (2026-11-17, macOS):

- Subject: an online document platform requiring QR-code login (enterprise tenant subdomain); the user logged in manually and opened a document.
- Export: `playwright open --channel chrome --save-storage`, in a headed system Chrome window; closing the window exported
  54 cookies (3 of them session cookies) and localStorage for 3 origins (about 846KB total), with no IndexedDB.
- Injection: Chrome for Testing 147 headless launched the CLI's way (launch parameters as in the parent specification's implementation),
  `newContext({ storageState, acceptDownloads: false, viewport })` took 312ms.
- Result: the non-injected control was redirected to the login page; the injected group stayed on the document page, body fully displayed, account and edit permissions correct.
  The UA containing `HeadlessChrome`, `navigator.webdriver` being true, and export and injection using different browsers none invalidated the session.

Conclusion: this specification does not modify the User-Agent or other browser characteristics. Other sites may still refuse; if that happens, handle it in a separate specification.

## 11. Non-goals

- No login or export command; write a separate specification if needed.
- No write-back, no merging.
- Does not read the user's everyday Chrome profile, nor the Desktop IAB partition.
- No support for other formats such as `cookies.txt`.
- No per-domain cookie filtering. Single sign-on may span multiple domains, and filtering easily breaks login.
- Does not modify Desktop IAB, app-server, or shared-host semantics.

## 12. Implementation and verification record

- adapters: added `browser/storage-state.ts` (default path, zod schema, unknown-field collection, POSIX permission check,
  `BrowserStateFileError`); `ManagedCdpBrowserRuntimeOptions.storageStatePath` injects in `ensureSession`;
  `BrowserStateFileError` is classified as `backend_unavailable`.
- CLI: added `browser-state-option.ts` (parameter mutual-exclusion and scoping validation, source resolution, hint and error copy); `run.ts` resolves the source before
  command dispatch and writes stderr hints and logs; prompt / target / TUI all pass
  `storageStatePath` through `createCliHeadlessBrowserRuntime`; Chinese and English help text gain the two parameters.
- Automation: 10 loader cases, 4 adapter injection cases (vitest); 14 CLI parameter and wiring cases (node:test);
  real Chromium E2E adds a case for "inject cookie and
  localStorage through MCP js → browser-client → broker → port → Chromium". Both the CLI wiring and the E2E were reverse-verified: removing the `storageStatePath` pass-through makes the corresponding cases fail.
- The real Chromium E2E passes on macOS (Playwright's bundled Chromium, headless).
- BST-012 manual acceptance: pending the user running it on a real site.
