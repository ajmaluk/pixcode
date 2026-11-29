# Renderer Production Log Strategy

## Background

The Renderer layer runs on the desktop window and the Web remote control page, log calls and React rendering, streaming, remote-control restoration chain to grab the main line time. History UI log unwritten console and adopted at the desktop end `window.pixcode.log` \_Other Organiser When session streams, tool calls, task snapshots and remote syncs become more numerous, these syncs are formatted, IPC Forwarding and document writing magnifies the performance costs of the production version.

## Objective

- The local log of the production build does not output by default.
- The UI log in the production construction is no longer valid `window.pixcode.log` \_Other Organiser
- Develops the build to continue keeping renderer console and desktop logbridges to facilitate local sorting.
- Formal surveillance links do not fall within the scope of this strategy, for example. ARMS, telemetry, crrash capture, user-initiated logs, service level and host/main Process log.

## Environmental boundaries

Log Switch Build state with Vite `import.meta.env.PROD` Yes, not `PIXCODE_ENV`. It's because `PIXCODE_ENV=production` Only means that the production environment is connected; `dev:desktop:prod` It is still a local development run and still needs a renderer log-aid debugging. Only real production construction should allow local logs of renderers no-op. Tests or diagnostics can be done. `globalThis.__PIXCODE_RENDERER_DISABLE_LOGGING__ === true` Force closure of renderer logs; The switch can only close the log additionally and cannot be reopened in the production construction.

## Achieving constraints

- `packages/ui/src/logger.ts` is the only log entry for the UI layer; Production construction in progress `debug` / `info` / `warn` / `error` / `trace` returns directly, does not write console, does not forward desktop Bridge.
- `packages/client` . The connection log for middle-ender must follow the same production to construct the boundary and avoid bypassing UI logger.
- The only exception is... `logger.logMemoryDiagnostics`: It is [Process memory local diagnostic logs](../monitoring/memory-diagnostics-log.md) (b) Officially controlled exits, with a maximum of one line per 60 seconds, with variations, and the construction still falling through the desktop bridge; Web, when there's no bridge, no-op. Other modules are not allowed to be used as an output log.
- Console debug output in desktops and web portals only allows execution in non-production construction.
- Web replay track continues to be developed; HF message logs are not allowed into production renderer.

## Authentication

- Single-covered development construction will output, production construction will not.
- Run `pnpm typecheck`.
- Run `pnpm lint`.
