# UI development rules

This file supplements the [root rules](../../AGENTS.md) and applies to component, page, style, hook, and UI state changes.

## Design and platform

- Read [DESIGN.md](../../DESIGN.md) before changing the interface, and follow its rules for color, elevation, sizing, typography, corner radius, component reuse, responsiveness, themes, and internationalization. Read [CONTEXT.md](../../CONTEXT.md) as well for the plugin store.
- Check both desktop and mobile Web. Visual verification uses the current light and dark themes defined by DESIGN and accounts for different language lengths.
- Platform operations go through `usePlatform()` / `IPlatformService`; never call `window.pixcode` directly. Platform implementations are isolated through injection: the Desktop entry is [desktopPlatform.ts](../desktop/src/renderer/src/desktopPlatform.ts), and the Web entry is [main.tsx](../web/src/main.tsx).

## Services and state

- Components access services through [hooks](src/hooks/), and hooks use `useServices()`. Components never take services directly or access a Repo. Reuse existing hooks; concrete exports follow the source code.
- Use the [Zustand store](src/store/) with StoreProvider and subscribe through selectors, for example `usePixCodeStore(selector)`. Keep the existing Provider dependency order and do not construct a second copy of services or business state inside a component.
- Cross-window fields such as theme and locale sync through the broadcastService `state:` channel; keep the `applyingBroadcast` loop-prevention semantics when applying broadcasts.
- Business state such as task/session and submitted input follows the [runtime boundaries](../../docs/agents/runtime-boundaries.md). UI keeps drafts and display projections only and must not hold a second accepted queue.
- Hook and Provider files containing JSX use `.tsx`.

## Debugging and verification

- Log through [src/logger.ts](src/logger.ts) only; it writes to both the console and a local file. Do not use `console.log` or `window.pixcode.log` directly.
- Diagnose interaction bugs with logs or browser/CDP execution evidence, and keep concise English comments that explain non-obvious root causes.
- Maintain E2E coverage for interaction changes per the root verification matrix; for visual-only changes, verify desktop/mobile and themes per the matrix. Use the existing React skill for related React issues when a task needs it; pure documentation changes do not require loading it.
