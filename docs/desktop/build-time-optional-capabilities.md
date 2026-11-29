# Desktop build-time optional capabilities

## Goal

Three capabilities are enabled or not by build-time configuration; when unconfigured, all are off:

| Capability                       | Configuration item                                   | Behavior when off                                                                                          |
| -------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| ARMS RUM reporting               | `PIXCODE_ARMS_RUM_ENDPOINT`                          | The ARMS SDK in the main and renderer processes initializes with `enable: false` and produces no reporting |
| Event reporting (data warehouse) | `PIXCODE_TELEMETRY_REPORT_ENDPOINT`                  | Telemetry events return directly before sending                                                            |
| Auto-update                      | `PIXCODE_AUTO_UPDATE` (`1`, `true`, `yes` enable it) | Same as the Preview form: no update check or download                                                      |

The same source can thus produce a build that "by default does not report and does not auto-update", as well as a production build with these capabilities enabled, without hard-coding reporting addresses in the source.

## Configuration sources and precedence

1. The build process's environment variables. Explicitly setting an empty string means off.
2. `config/private/build-defaults.json`. It exists only in the internal repository and is not included in the open-source export.
3. When neither exists, off.

## Owner and data flow

```
environment variables / config/private/build-defaults.json
        │ scripts/build-time-config.mjs (the sole parsing entry)
        ▼
defines in desktop tsup (main, host, preload) and desktop vite (renderer)
        │ __PIXCODE_ARMS_RUM_ENDPOINT__ / __PIXCODE_TELEMETRY_REPORT_ENDPOINT__ / __PIXCODE_AUTO_UPDATE_ENABLED__
        ▼
@pixcode/shared env constants ── runtime code reads only these constants
```

- Environments without injected defines (tests, other bundles) get the off values; vitest injects a fixed event-reporting endpoint for tests so the reporting path can be verified.
- Auto-update is decided at Desktop Main startup: `PIXCODE_PRODUCT_FLAVOR === "production" && PIXCODE_AUTO_UPDATE_ENABLED`.
- Agent OTLP telemetry keeps its existing mechanism, injected by the packaging environment's `PIXCODE_PACKAGED_AGENT_OTEL_*`, and is outside this file's scope.

## Acceptance

1. When the internal repository has the private default configuration, the build result matches the pre-change behavior: ARMS, event reporting, and auto-update are all enabled with unchanged addresses.
2. With no private default configuration and no environment variables, all three are off.
3. Environment variables take precedence over the private default configuration, and an explicit empty string can turn a single capability off.
4. Type checking, Lint, and the related unit tests pass.
