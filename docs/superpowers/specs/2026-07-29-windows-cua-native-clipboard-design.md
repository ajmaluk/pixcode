# Windows CUA Original Text Clipboard Design

## Objective

Complete for Windows source Helper `read_clipboard` and `write_clipboard` The true text is realized so that `broker_info.capabilities.clipboard` Only when a complete native reading and writing link exists `true`. Win32 must be used to achieve `CF_UNICODETEXT`, PowerShell, shell, external command or Electron clipboard may not be called.

Only local Windows login users are covered at this stage Session In the course of the source Helper. macOS, Linux, SSH, WSLDocker, remote workspace, cell phone `/remote` The signature chain with the product is unchanged.

## Programme confirmed

Use original step ABI:

- `readClipboardTextAsync(): Promise<NativeClipboardReadOutcome>`
- `writeClipboardTextAsync(text): Promise<NativeClipboardWriteOutcome>`

Windows `ax_native.node` Runs the Win32 cripboard operation on libuv workker; `createNodeAutomationAdapter` They are used when both of them are exported. Continue reporting when the old Windows addon is missing any export `clipboard=false`, semi-realized or synchronized fallback is not allowed.

Programmes not implemented:

1. Injecting a native cripboard `WindowsNodeSystemSurface`: expands the construction parameters for Helper factory and SystemSurface, while an adapter already holds native and system both, adding no gain in transit.
2. TypeScript FFI_Other Organiser ABI Risks, and repeat N-API Existing platform isolation capability.
3. PowerShell / `Get-Clipboard` / `Set-Clipboard`: Violation of the constraints of the source Helper that do not rely on an external command, also introduces differences in the coding, process life cycle and command strategy.

## Borders and non-targets

Include:

- Read and write Windows `CF_UNICODETEXT`;
- The true semantics of empty text and empty/textless clipboard;
- UTF-8 ↔ UTF-16 Strict conversion;
- Bodged workker, Helper internal symmetry, external occupancy retesting;
- capability, broker error, delivery-state Update with source runbook;
- Visible opt-in Real Broker round-tripAnd... `finally` \_Other Organiser

\_Other Organiser

- Pictures, HTML, RTF, list of documents, delayed rendering or clipboard history;
- Retain non-text before writing;
- Synchronization across devices or remote clipboard;
- WGC, window pixel capture or UIA (b) Worker isolation;
- Add, delete or rename MCP Tools.

`write_clipboard` The syntax of the product is to replace the current clipboard with a plain text. Visible solid machine smoke will also perform the action briefly; It restores the original text, but it does not restore the existence of both. HTML, photo, etc. So smoke is closed by default, only set-up opt-in , and then run.

## Structures and data flows

```text
read_clipboard
  │  READ_ONLY
  ▼
broker handler ──await──> Node automation adapter
                              │
                              ├─ win32 + two native async exports
                              │       │
                              │       ▼
                              │   ClipboardReadWorker
                              │       │
                              │       ├─ Helper clipboard mutex
                              │       ├─ bounded OpenClipboard retry
                              │       ├─ CF_UNICODETEXT / GlobalLock
                              │       └─ CloseClipboard → UTF-8 outcome
                              │
                              └─ macOS/Linux Existing SystemSurface

write_clipboard
  │  T1_INPUT + possibly_sent
  ▼
broker handler ──await──> Node automation adapter
                              │
                              ▼
                         ClipboardWriteWorker
                              │
                              ├─ UTF-8 → UTF-16 + pre-allocated HGLOBAL
                              ├─ Helper clipboard mutex
                              ├─ bounded OpenClipboard retry
                              ├─ EmptyClipboard
                              ├─ SetClipboardData(CF_UNICODETEXT)
                              └─ After success, transfer ownership of HGLOBAL to the system
```

brocker action delivery-state No change:`write_clipboard` Once in. possibly-sent , the transfer error cannot be automatically replayed. Yeah, native. `EmptyClipboard` Guaranteed that no system status changes were made in the event of a previous failure; Yes. `EmptyClipboard` returns a clear message when it fails, and the caller still presses possibly-sent Deal.

## Native ABI With memory ownership

### Outcome

Read out:

```ts
type NativeClipboardReadOutcome =
  | { ok: true; text: string }
  | {
      ok: false;
      error: "busy" | "unavailable" | "invalid_data" | "too_large";
    };
```

Write the results:

```ts
type NativeClipboardWriteOutcome =
  | { ok: true }
  | {
      ok: false;
      error: "busy" | "unavailable" | "too_large" | "write_failed";
    };
```

Outcome does not contain clipboard text, pope, token, process path or Win32 original error messages.

### Serialization and Time Boundaries

- Use Independence `std::timed_mutex g_clipboardMutex` Reads and writes the serialized Helper and does not use input sequence locks;
- tasker waits up to 250 ms to get Helper mutex, return over time `busy`, during which there are no cipboard side effects;
- Get mutex after, `OpenClipboard(nullptr)` (b) A maximum of 8 attempts, with an interval of 10 ms;
- The normal ceiling for workingr is below 500 ms, so Helper Graceful stop can wait until the receiving operation is completed;
- Broker freeze does not accept new cripboard operations, and does not need to enter clipboard workker access into the stopdoor.

Win32 clipboard only sync API; Put it down. `Napi::AsyncWorker` It's not blocked at this stage. broker/N-API The sine qua non of a thread is not allowed to rotate questions or sleep on the JS main line.

### Read

1. Use after successfully opening kripboard RAII Make sure all exits call. `CloseClipboard`;
2. `CF_UNICODETEXT` Return when Not Existing `{ok:true,text:""}`, which means that the clipboard is currently not texted;
3. format exists but `GetClipboardData` / `GlobalLock` Return when Failed `invalid_data`;
4. Use it. `GlobalSize` Contain readable range, find first within range UTF-16 NUL♪ No bounds ♪ `wcslen`;
5. Texts in excess of 8 Mi UTF-16 Back on code UNits `too_large`;
6. Strictly converted to UTF-8, conversion failed back `invalid_data`.

### Writing

1. N-API Threads Read Parameters Only and Copy UTF-8 String, not calling Win32 cripboard;
2. Strict conversion of workr UTF-8 Present. UTF-16 up to 8 Mi code numbers, with endings NUL;
3. Yes. `OpenClipboard` / `EmptyClipboard` Completed before `HGLOBAL` Distribution and reproduction of content;
4. `SetClipboardData` After success, Windows takes over. `HGLOBAL`, worker not to be released;
5. Any earlier failure will be released by workingr. `HGLOBAL`;
6. `EmptyClipboard` Back `SetClipboardData` Failed to return `write_failed` No false claims of success.

## Adapter, Capability and Wrong Semantics

`HelperNativeAddon` Adds two optional async methods and outcome types.

`ElectronAutomationAdapter` clipboard method allows sync or Promise to return; Backend two handlers to `async` And it's uniform. `await`# And so # macOS/Linux . The synchronous SystemSurface remains compatible.

Windows native clipboard is enabled only if the following conditions are met:

```text
platform == win32
AND typeof native.readClipboardTextAsync == "function"
AND typeof native.writeClipboardTextAsync == "function"
```

Capability rule:

- Windows has two exports: `supportsClipboard=true`;
- Windows does not have one: follow `WindowsNodeSystemSurface.supportsClipboard=false`;
- macOS/Linux: Continue to use their respective SystemSurface's existing Capability, do not read Windows ABI.

Error map:

- `busy` → broker `timeout`, and indicates the failure before the description;
- `too_large` → `invalid_request`;
- `unavailable` / `invalid_data` → broker `internal`, because Windows does not require a user-accredited cripboard access switch and does not mislead the user to modify the permission;
- `write_failed` → broker `internal`, Reservations possibly-sent, automatic replay is not allowed.

All logs and errors are forbidden to contain clipboard contents. HF calls are not added `info` Log.

## Life cycle and security

- Session 0, non-interactive desktop or addon startup preflight without exposure when failure
- The lock screen doesn't equal Session 0. Windows allows the same login Session Visit cripboard, but the front door ban remains independent;
- clipboard mutex and input state mutex are independent of each other and are not allowed to cross locks;
- {\bord0\shad0\alphaH3D}worker not held UIA COM Object, no need to enter UIA apartment;
- Helper stop first freeze broker admission, then dry received workker; Timeout continues to be based on existing Helper process evidence of death
- Read-and-write tools, tier, Annnotation, 30-tool climate and broker method are not changed.

## Test Policy

Adopt TDD:

1. native source/ABI tests: lock first, locked back, RAII close, size guard, HGLOBAL An downership and two exports;
2. daapter tests: Override dual export enabler, single export rejection, macOS/Linux Systems fallback, and a broker map for each fifth outcome;
3. Capability truth tests: old Windows addon remains false, new double export is true;
4. broker tests:`read_clipboard` Return real empty string, `write_clipboard` I'm sorry, but I'm sorry. busy/too-large/write-failed (a) Success is not forged;
5. MSVC rebuild with compiled-addon export checks;
6. real-time help smoke:
   - Read the original text;
   - Writing random non-sensitive marker;
   - Read the exact match;
   - `finally` (a) Restore the original text and verify it again;
   - Output contains only boolean values and platforms and does not output original text, marker, token or pipe;
7. pixcode-cua Full number of dates, PixCode CUA Focused Gates, typecheck with lint.

If the live machine smoke fails during the recovery phase, it must return non-zero and suggest that the current clipboard of the user may still be a test marker; Reports may not be adopted if they cannot be restored.

## Acceptance and inspection standards

- Windows source Helper. `broker_info.capabilities.clipboard === true`;
- `read_clipboard` It is possible to distinguish between real empty text and realization of missing text;
- `write_clipboard` Writing Unicode text can be accurately read back by the same real broker;
- Live smoke accurately restores the original text and does not read or modify cipboard when default is not in;
- Old Windows addon missing additive ABI I'm not sure I'm going to be able to do that.
- macOS/Linux clipboard behaviour and 30-tool history remain unchanged;
- No PowerShell, Shell, external command or synchronised main route cripboard rounds;
- No, no, no, no. pixcode-cua Two silos. typecheck/lint They all meet their existing door-to-door requirements.
