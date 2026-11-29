# PixCode Endpoint Client Language Header

## Background

The `X-Client-Language` of PixCode endpoint requests previously took the process's `Intl.DateTimeFormat().resolvedOptions().locale`.
When the App starts from Finder/Dock, the process has no `LANG`, and Node ICU falls back to `en-US`; even with `LANG`, it represents only the system language
and does not follow the interface language setting. As a result, requests such as `billing/balance` and `client/configs` still sent `en-US` under a Chinese interface.

`marketing/touch` is unaffected: the UI passes `usePixCodeIntl().locale` as a parameter to the service, and the service explicitly writes that header,
overriding `NodeApiClient`'s default value.

The value is the interface language's BCP-47 value: `zh-CN`, `en-US`, `ja-JP`, `ru-RU`, `ko-KR` (see [interface languages](i18n/ui-locales.md)).
The header is not downgraded to Chinese/English; only body fields, links, and webview parameters with Chinese/English-only content use `toZhOrEnLocale`.

## State owner

The owner of the real-time interface language is UI state; Main receives it immediately through `SetApplicationLocale` and stores it in
`currentApplicationLocale` (menus, tray, etc. already use it). The `locale` in `setting.json` is used only for restart recovery:
writes are asynchronous and failure does not block the UI, so it cannot serve as the source for real-time requests.

```text
UI locale ──immediately──> Main.currentApplicationLocale (real-time owner)
   │                  ├─ Main's own requests: client/configs canary, help configuration
   │                  ├─ spawn Host: InitLocal.locale (initial value)
   │                  └─ on switch: post application-locale-changed to all window Hosts
   │                        └─ Host in-memory clientLocale ──synchronous read──> NodeApiClient default source header
   └─asynchronous, may fail──> setting.json (restart recovery)
```

## Rules

- The Host reads only the in-memory value and performs no I/O; language reading does not affect request cancellation or timeouts.
- InitLocal and change messages travel the same utility process port and arrive in send order, so the initial value does not overwrite a newer change.
- At startup, Main first reads the persisted language (using the system language when missing), then starts the client/configs canary warm-up,
  so warm-up requests do not enter the 1-hour cache carrying the default language.
- An `X-Client-Language` explicitly passed by the caller still takes priority (`marketing/touch` behavior unchanged).
- When the Host has not received an InitLocal language, it first uses the persisted interface language asynchronously read from `setting.json` at startup;
  only when neither exists does it fall back to the original `Intl` rule, without blocking requests.
- Requests bypassing `NodeApiClient` must also carry the interface language:
  - Telemetry `/api/v1/event/report`: `TelemetryCore` injects `resolveClientLanguage` (Main's `currentApplicationLocale`),
    overriding the renderer context's `clientLanguage` at send time, with body `client_language` the same value as the header.
    Previously the renderer context took the `Intl` system language and still sent `zh-CN` when the UI selected English.
  - Off-peak `/api/v1/off-peak/*`: `offPeakServerClient` receives the same `resolveClientLanguage` as `NodeApiClient`.
  - Remote control `/api/v1/remote/notification/status`, `notification/events`, and V2 device registration: Main directly uses `fetch`,
    with `getClientLanguage` passing in `currentApplicationLocale`; when unavailable, the header is omitted and the system language is not guessed.
  - Main's help configuration and `client/configs` canary: `getClientLanguage` is `currentApplicationLocale`.
- The Agent's (`apps/pixcode-cli`) model requests and provider endpoint routing configuration GET: when spawning the Agent, the local Host
  writes `resolveClientLanguage()` into `PIXCODE_CLIENT_LANGUAGE`; the Agent preferentially reads it and falls back to `Intl` when absent
  (see the rules in `apps/pixcode-cli/docs/design/v2/model/README.md`). It is read only at spawn time, and takes effect for the next Agent process started after an interface language switch. Previously the Agent took the process `Intl`, fixed at `en-US` on Dock startup.
- Remote `pixcode-server` (SSH/WSL/Docker) does not inject and keeps the original `Intl` behavior; remote synchronization is designed separately.

## Test coverage

E2E: `packages/desktop/test/e2e/settings/general/settings-client-language-header.test.ts`. It uses `x-request-id`
to distinguish Host (`NodeApiClient`) and Main (Electron `net`) `client/configs` requests.

| Case   | Scenario                                                                                                 | Assertion                                                                                           |
| ------ | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| CLH-01 | Restart the App after persisting `en-US` (different from the startup default `zh-CN`)                    | Both startup warm-up and Host requests carry `en-US`                                                |
| CLH-02 | The second window's Host fails to write `setting.json`; switch to `zh-CN` on that window's settings page | New requests from both windows' Hosts and Main carry `zh-CN`; disk remains `en-US`                  |
| CLH-03 | Switch on the settings page in turn to `ja-JP`, `ru-RU`, `ko-KR`                                         | New Host and Main requests carry the corresponding values; community links open the English channel |

Constraints E2E cannot stably guard:

- InitLocal initial value: when the renderer mounts it syncs the language to Main, and Main pushes it to the Host, so post-mount requests show no difference (reverse modification was measured).
  Dispatch is covered by `desktopWindowLifecycle.test.ts`; Host message validation is covered by `hostMessagePortGuard.test.ts`.
- Warm-up later than reading the persisted language: there are two more `await`s before warm-up reads the language, and under normal timing the startup read completes first, so the race cannot be reproduced (reverse modification was measured);
  it relies only on the call order in `main/index.ts`.
- The Host receiving a change during initialization: likewise masked by the post-mount sync (inferred, not measured). Order is guaranteed by "message handling synchronously assigns before any `await`".
- Pushing only to the initiating window's Host: other windows' renderers also each sync to Main after receiving the language broadcast, so user-visible behavior is unchanged (inferred, not measured).

## Not covered

- Requests initiated by remote `pixcode-server`.
- The language sources of telemetry, off-peak, and remote-control notifications have no E2E guard (the E2E fixtures do not cover these endpoints).
- Agents started by desktop-attached remote Hosts (SSH/WSL/Docker): the remote resident daemon is shared by multiple Desktops,
  with no Desktop→Agent language channel, and still takes the remote `Intl`; a new synchronization protocol is needed, designed separately.
- Standalone Built-in downloads still take `Intl`.
