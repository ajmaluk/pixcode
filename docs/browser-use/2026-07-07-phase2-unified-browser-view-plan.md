# Phase 2 — Unified Browser View (Remove webview) Implementation Plan

> Written: 2026-07-07 · Branch: `feat/browser-use-cdp` (**do not switch branches**)
> Specification: bite-sized TDD (each step gives tests/testable points first, then complete implementation code).

---

## Goal

Add a **unified browser view** component `UnifiedBrowserView` on the renderer side (chrome toolbar + placeholder div, with real web-page pixels overlaid above the placeholder div by main's `WebContentsView`). Let **human navigation** (address-bar Enter, back, forward, reload, open DevTools) go through **new direct IPC** to main → `browserViewManager.execute(win, key, command)`; simultaneously main listens to controlled `webContents` navigation/title/loading events and pushes them back to renderer through IPC, driving chrome address-bar text and button disabled states.

This phase **fully coexists** with the old `webview` plan: do not replace `AnimatedSidePanePanel` branches, do not delete `webview`, do not touch agent command links (agents still go host→main→`execute`), and do not merge any tab types. Phase 2 delivers only `UnifiedBrowserView` "mountable and drivable by temporary entries" + its bidirectional IPC surface; formal wiring to tabs is left to later phases.

## Architecture

```
┌─────────────────────────── renderer (packages/ui) ───────────────────────────┐
│  UnifiedBrowserView.tsx                                                        │
│   ├─ BrowserToolbar (address bar + back/forward/reload/devtools buttons)               │
│   ├─ Placeholder div (reports bounds/visible, reusing BrowserUseViewPane paradigm)              │
│   ├─ Address-bar Enter → normalizeBrowserUrl → platform.browserViewNavigate           │
│   ├─ Buttons → platform.browserViewGoBack / GoForward / Reload / OpenDevTools     │
│   └─ platform.onBrowserViewState(cb) → setState → drives address-bar text & button disabled states  │
└───────────────┬───────────────────────────────────────▲───────────────────────┘
                │ ipcRenderer.invoke (navigation)               │ ipcRenderer.on (state push)
   preload (contextBridge)                                │
                │                                         │
┌───────────────▼─────────────────────────────────────────────────────── main ─┐
│  desktopMainIpcPlatform.ts  ipcMain.handle(BrowserViewNavigate/GoBack/...)     │
│     → options.browserViewExecute(win, key, {method, ...})                      │
│  main/index.ts  browserViewExecute = (win,key,cmd)=>mgr.execute(win,key,cmd)   │
│                 browserViewOpenDevTools = (win,key)=>mgr.openDevTools(win,key)  │
│                                                                                 │
│  BrowserViewManager.ensureView() first attaches event listeners for views:                       │
│     did-navigate / did-navigate-in-page / page-title-updated /                 │
│     did-start-loading / did-stop-loading                                       │
│       → buildBrowserViewStatePayload(key, wc)                                   │
│       → win.webContents.send(BrowserViewState, payload)                        │
└─────────────────────────────────────────────────────────────────────────────┘
```

- **Navigation direction**: renderer → preload `invoke` → `ipcMain.handle` → `browserViewManager.execute(win, key, command)` (human and agent share the same `execute` exit, with no second control path).
- **State direction**: main `webContents` events → `win.webContents.send(BrowserViewState, payload)` → preload `ipcRenderer.on` → `platform.onBrowserViewState` → component `setState`.
- **key semantics**: continue `BrowserViewManager` existing map keys (P0 = sessionId). Phase 2 components use `browserKey` as that key, and state payloads' `tabId` fields backfill that key (this phase introduces no independent tab id system, avoiding tab-type merging).

## Tech Stack

- Electron `WebContentsView` + CDP (already encapsulated by `BrowserViewManager`).
- Shared types / Zod: `@pixcode/shared` (`packages/shared/src/browser-use/*`).
- renderer: React + `usePlatform` hook + `packages/ui/src/logger.ts`.
- Tests: Vitest (pure logic/schema/payload builder) + jsdom + `@testing-library/react` (components).

## Global Constraints

1. **Chinese comments**: comments in all new code blocks use Chinese.
2. **Absolute-path imports**: references between new files continue existing repository aliases (`@pixcode/shared`, renderer's `@/…`) without fragile relative deep paths.
3. **Conventional Commits**: one commit per task, `feat(browser-use): …` / `test(browser-use): …`.
4. **Branch**: stay on `feat/browser-use-cdp`, **never** create/switch branches, never commit to `staging`.
5. **renderer logs**: always `import { logger } from "@/logger.js"` (`packages/ui/src/logger.ts`), `console.*` forbidden.
6. **Page content untrusted**: fields from controlled pages such as `url`/`title` count as untrusted input—display only, never concatenated into execution paths; address-bar input must pass `normalizeBrowserUrl`.
7. **Type-verification blind spots**: root `pnpm typecheck` **does not include** Desktop renderer/main/preload tsconfigs. Whenever changing `packages/desktop/src/{main,preload,renderer}` or `packages/ui`, must **separately** `tsc -p` corresponding projects for verification (see each step's verify).
8. **Do not change product behavior**: do not touch `AnimatedSidePanePanel` branches, do not delete `webview`, do not change agent command links, do not merge tab types.

---

## Task 1 — Navigation IPC Surface (renderer → main → `execute`)

**Goal**: add 5 navigation channels (`Navigate/GoBack/GoForward/Reload/OpenDevTools`) through shared constants → shared Platform types → preload → renderer platform impl → `desktopMainIpcPlatform` handlers → `main/index.ts` wiring to `browserViewManager.execute(win, key, {method})`.

**Unit-testable points**: navigation request schemas + "url → BrowserCommand" pure mapping functions; the rest (preload/handler/wiring) relies on separate `tsc` typecheck.

> Anchor note: `browserViewSetBounds` already exists end-to-end (`BrowserUseViewPane.tsx` calls `platform.browserViewSetBounds`; `desktopMainIpcPlatform.ts` handles `PlatformChannels.BrowserViewSetBounds` → `options.setBrowserViewBounds`). All additions below insert **immediately beside the same batch of `browserViewSetBounds` locations**, ensuring layer alignment.

### Step 1.1 — shared: Add Channel Constants

File: file containing `PlatformChannels` constants (`browserViewSetBounds`/`BrowserViewSetBounds` definition locations, `packages/shared/src/…`). Append after `BrowserViewSetVisible` (string values continue existing naming style of `BrowserViewSetBounds`/`BrowserViewSetVisible` in the same object, keeping prefixes consistent):

```ts
  // browser-use Phase 2: human navigation directly connects to main (sharing execute exits with agents).
  BrowserViewNavigate: "browser-view:navigate",
  BrowserViewGoBack: "browser-view:go-back",
  BrowserViewGoForward: "browser-view:go-forward",
  BrowserViewReload: "browser-view:reload",
  BrowserViewOpenDevTools: "browser-view:open-devtools",
  // main → renderer state push (used by Task 2, registered here together).
  BrowserViewState: "browser-view:state",
```

### Step 1.2 — shared: Navigation Request Schemas + url→command Pure Mapping (Write Tests First)

Add file `packages/shared/src/browser-use/viewNavigation.ts`:

```ts
import { z } from "zod";
import type { BrowserCommand } from "./commands.js";

/** Human navigation (address-bar Enter) IPC input: controlled view key + target url. */
export const browserViewNavigateRequestSchema = z
  .object({
    key: z.string().min(1),
    url: z.string().min(1),
  })
  .strict();
export type BrowserViewNavigateRequest = z.infer<typeof browserViewNavigateRequestSchema>;

/** Key-only navigation-class IPC input (shared by back/forward/reload/openDevTools). */
export const browserViewKeyRequestSchema = z.object({ key: z.string().min(1) }).strict();
export type BrowserViewKeyRequest = z.infer<typeof browserViewKeyRequestSchema>;

/** Address-bar navigation → BrowserCommand pure mapping (sharing the same command union with agents, no second semantics). */
export function toNavigateCommand(url: string): BrowserCommand {
  return { method: "navigate", url };
}
```

Append in that `browser-use` directory's barrel (`index.ts`, same level as `commands.ts`, re-exported by `@pixcode/shared`):

```ts
export * from "./viewNavigation.js";
```

Add test `packages/shared/src/browser-use/viewNavigation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  browserViewNavigateRequestSchema,
  browserViewKeyRequestSchema,
  toNavigateCommand,
} from "./viewNavigation.js";

describe("browserViewNavigateRequestSchema", () => {
  it("accepts valid key+url", () => {
    const parsed = browserViewNavigateRequestSchema.parse({
      key: "session-1",
      url: "https://example.com",
    });
    expect(parsed).toEqual({ key: "session-1", url: "https://example.com" });
  });

  it("rejects empty url", () => {
    expect(() => browserViewNavigateRequestSchema.parse({ key: "s", url: "" })).toThrow();
  });

  it("rejects extra fields (strict)", () => {
    expect(() =>
      browserViewNavigateRequestSchema.parse({
        key: "s",
        url: "https://x",
        extra: 1,
      }),
    ).toThrow();
  });
});

describe("browserViewKeyRequestSchema", () => {
  it("accepts key only", () => {
    expect(browserViewKeyRequestSchema.parse({ key: "s" })).toEqual({
      key: "s",
    });
  });
  it("rejects empty key", () => {
    expect(() => browserViewKeyRequestSchema.parse({ key: "" })).toThrow();
  });
});

describe("toNavigateCommand", () => {
  it("maps to navigate BrowserCommand", () => {
    expect(toNavigateCommand("https://example.com")).toEqual({
      method: "navigate",
      url: "https://example.com",
    });
  });
});
```

**verify**: `pnpm --filter @pixcode/shared test viewNavigation` (red→green); `pnpm --filter @pixcode/shared typecheck`.

### Step 1.3 — shared Platform Types: Add Navigation Methods (Immediately Beside `browserViewSetBounds`)

Append in Platform interfaces declaring `browserViewSetBounds?` / `browserViewSetVisible?`:

```ts
  /** browser-use Phase 2: human navigation (address-bar Enter). */
  browserViewNavigate?: (
    payload: BrowserViewNavigateRequest,
  ) => Promise<void>;
  browserViewGoBack?: (payload: BrowserViewKeyRequest) => Promise<void>;
  browserViewGoForward?: (payload: BrowserViewKeyRequest) => Promise<void>;
  browserViewReload?: (payload: BrowserViewKeyRequest) => Promise<void>;
  browserViewOpenDevTools?: (payload: BrowserViewKeyRequest) => Promise<void>;
```

And ensure that file's top `import` introduces types (if that file imports internally from `@pixcode/shared`, add):

```ts
import type { BrowserViewNavigateRequest, BrowserViewKeyRequest } from "@pixcode/shared";
```

### Step 1.4 — preload: Expose Navigation invoke (Immediately Beside `browserViewSetBounds`)

Append inside preload's `browserViewSetBounds` exposed object:

```ts
  browserViewNavigate: (payload: BrowserViewNavigateRequest) =>
    ipcRenderer.invoke(PlatformChannels.BrowserViewNavigate, payload),
  browserViewGoBack: (payload: BrowserViewKeyRequest) =>
    ipcRenderer.invoke(PlatformChannels.BrowserViewGoBack, payload),
  browserViewGoForward: (payload: BrowserViewKeyRequest) =>
    ipcRenderer.invoke(PlatformChannels.BrowserViewGoForward, payload),
  browserViewReload: (payload: BrowserViewKeyRequest) =>
    ipcRenderer.invoke(PlatformChannels.BrowserViewReload, payload),
  browserViewOpenDevTools: (payload: BrowserViewKeyRequest) =>
    ipcRenderer.invoke(PlatformChannels.BrowserViewOpenDevTools, payload),
```

### Step 1.5 — renderer platform impl (`main.tsx`): Forward to preload (Immediately Beside `browserViewSetBounds`)

Append where renderer constructs platform objects (same object forwarding `browserViewSetBounds`, `packages/desktop/src/renderer/main.tsx`), bridge global names continuing the same one used by `browserViewSetBounds` (example below uses `window.pixcodePlatform`; change to the global `browserViewSetBounds` actually references in this file):

```ts
  browserViewNavigate: (payload) =>
    window.pixcodePlatform.browserViewNavigate(payload),
  browserViewGoBack: (payload) => window.pixcodePlatform.browserViewGoBack(payload),
  browserViewGoForward: (payload) =>
    window.pixcodePlatform.browserViewGoForward(payload),
  browserViewReload: (payload) => window.pixcodePlatform.browserViewReload(payload),
  browserViewOpenDevTools: (payload) =>
    window.pixcodePlatform.browserViewOpenDevTools(payload),
```

### Step 1.6 — main: `ipcMain.handle` Navigation Handlers (Immediately Beside `BrowserViewSetBounds` Handlers)

In `desktopMainIpcPlatform.ts` `registerPlatformIpcHandlers` options, append types after `setBrowserViewVisible?`:

```ts
  /** browser-use Phase 2: human navigation hits browserViewManager.execute. */
  browserViewExecute?: (
    win: BrowserWindow,
    key: string,
    command: BrowserCommand,
  ) => void | Promise<unknown>;
  browserViewOpenDevTools?: (win: BrowserWindow, key: string) => void;
```

Add `BrowserCommand`, `toNavigateCommand`, `browserViewNavigateRequestSchema`, and `browserViewKeyRequestSchema` to top `@pixcode/shared` named imports:

```ts
  type BrowserCommand,
  toNavigateCommand,
  browserViewNavigateRequestSchema,
  browserViewKeyRequestSchema,
```

Append 5 handlers after `PlatformChannels.BrowserViewSetVisible` `ipcMain.handle` (reusing existing `BrowserWindow.fromWebContents(event.sender)` guard paradigm):

```ts
// browser-use Phase 2: human navigation directly connects to main → execute (back/forward/reload use key-only).
ipcMain.handle(PlatformChannels.BrowserViewNavigate, (event, payload: unknown) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  const { key, url } = browserViewNavigateRequestSchema.parse(payload);
  return options.browserViewExecute?.(win, key, toNavigateCommand(url));
});
ipcMain.handle(PlatformChannels.BrowserViewGoBack, (event, payload: unknown) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  const { key } = browserViewKeyRequestSchema.parse(payload);
  return options.browserViewExecute?.(win, key, { method: "back" });
});
ipcMain.handle(PlatformChannels.BrowserViewGoForward, (event, payload: unknown) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  const { key } = browserViewKeyRequestSchema.parse(payload);
  return options.browserViewExecute?.(win, key, { method: "forward" });
});
ipcMain.handle(PlatformChannels.BrowserViewReload, (event, payload: unknown) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  const { key } = browserViewKeyRequestSchema.parse(payload);
  return options.browserViewExecute?.(win, key, { method: "reload" });
});
ipcMain.handle(PlatformChannels.BrowserViewOpenDevTools, (event, payload: unknown) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  const { key } = browserViewKeyRequestSchema.parse(payload);
  options.browserViewOpenDevTools?.(win, key);
});
```

### Step 1.7 — main: `BrowserViewManager.openDevTools` + `main/index.ts` wiring

`openDevTools` is not in `BrowserCommand` unions (do not change shared command surfaces / do not touch agents), so add a thin method to managers. Append after `setVisible` in `browserViewManager.ts`:

```ts
  /** Open controlled views' developer tools (human-only; does not enter BrowserCommand unions, avoiding polluting agent command surfaces). */
  openDevTools(win: BrowserWindow, key: string): void {
    const managed = this.ensureView(win, key);
    try {
      managed.view.webContents.openDevTools({ mode: "detach" });
    } catch {
      // Already open/occupied, etc.—ignore.
    }
  }
```

Append in the same options object in `main/index.ts` `registerPlatformIpcHandlers({ … setBrowserViewBounds, setBrowserViewVisible … })` (`browserViewManager` is the existing instance name; align with this file's actual variable names):

```ts
    browserViewExecute: (win, key, command) =>
      browserViewManager.execute(win, key, command),
    browserViewOpenDevTools: (win, key) =>
      browserViewManager.openDevTools(win, key),
```

**verify (Task 1 overall)**:

- `pnpm --filter @pixcode/shared test viewNavigation && pnpm --filter @pixcode/shared typecheck`
- Separately typecheck three projects (root typecheck does not include):
  - `pnpm --filter @pixcode/desktop exec tsc -p src/main/tsconfig.json --noEmit`
  - `pnpm --filter @pixcode/desktop exec tsc -p src/preload/tsconfig.json --noEmit`
  - `pnpm --filter @pixcode/desktop exec tsc -p src/renderer/tsconfig.json --noEmit`
  - `pnpm --filter @pixcode/ui typecheck`
    (Each tsconfig path follows repository reality; purpose is covering renderer/main/preload.)

commit: `feat(browser-use): add human navigation IPC surface for unified browser view (Phase 2 Task 1)`

---

## Task 2 — State Push (main `webContents` Events → renderer)

**Goal**: main listens to controlled `webContents` navigation/title/loading events, constructs `{tabId,url,title,canGoBack,canGoForward,isLoading}` payloads, `win.webContents.send(BrowserViewState, payload)`; renderer-side `platform.onBrowserViewState` subscribes.

**Unit-testable points**: payload constructor `buildBrowserViewStatePayload` extracted as pure functions for unit tests; listener wiring relies on typecheck + Task 4 runtime verification.

### Step 2.1 — shared: state payload schema (Write Tests First)

Append in `packages/shared/src/browser-use/viewNavigation.ts` (same file as navigation surface, barrel already exports):

```ts
/** Controlled view states pushed main → renderer (driven chrome: address-bar text + button disabled states). */
export const browserViewStateSchema = z
  .object({
    /** Controlled view key (Phase 2 = BrowserViewManager map key = sessionId). */
    tabId: z.string().min(1),
    url: z.string(),
    title: z.string(),
    canGoBack: z.boolean(),
    canGoForward: z.boolean(),
    isLoading: z.boolean(),
  })
  .strict();
export type BrowserViewState = z.infer<typeof browserViewStateSchema>;

/** Minimum read-only surface needed to construct states from controlled webContents (facilitating unit-test fake-object injection). */
export interface BrowserViewStateSource {
  getURL(): string;
  getTitle(): string;
  canGoBack(): boolean;
  canGoForward(): boolean;
  isLoading(): boolean;
}

/** Pure function: construct state payloads from read-only surfaces (page url/title untrusted—display only, not participating in execution). */
export function buildBrowserViewStatePayload(
  tabId: string,
  source: BrowserViewStateSource,
): BrowserViewState {
  return {
    tabId,
    url: source.getURL(),
    title: source.getTitle(),
    canGoBack: source.canGoBack(),
    canGoForward: source.canGoForward(),
    isLoading: source.isLoading(),
  };
}
```

Append in `viewNavigation.test.ts`:

```ts
import { browserViewStateSchema, buildBrowserViewStatePayload } from "./viewNavigation.js";

describe("buildBrowserViewStatePayload", () => {
  const source = {
    getURL: () => "https://example.com/a",
    getTitle: () => "Example",
    canGoBack: () => true,
    canGoForward: () => false,
    isLoading: () => true,
  };

  it("constructs valid payloads from read-only surfaces", () => {
    const payload = buildBrowserViewStatePayload("session-1", source);
    expect(payload).toEqual({
      tabId: "session-1",
      url: "https://example.com/a",
      title: "Example",
      canGoBack: true,
      canGoForward: false,
      isLoading: true,
    });
    expect(() => browserViewStateSchema.parse(payload)).not.toThrow();
  });
});
```

**verify**: `pnpm --filter @pixcode/shared test viewNavigation` (new cases red→green).

### Step 2.2 — main: `BrowserViewManager.ensureView` Attach webContents Listeners → send

In `browserViewManager.ts`:

Append top imports (`buildBrowserViewStatePayload` + `PlatformChannels`; `PlatformChannels` from `@pixcode/shared`):

```ts
import {
  buildBrowserViewStatePayload,
  PlatformChannels,
  type BrowserCommand,
  type BrowserCommandResult,
} from "@pixcode/shared";
```

Add a "wired" marker to `ManagedView` interfaces to avoid duplicate listener attachment:

```ts
interface ManagedView {
  view: WebContentsView;
  attached: boolean;
  cdpAttached: boolean;
  lastBounds?: { x: number; y: number; width: number; height: number };
  visible: boolean;
  /** Whether webContents state listeners are attached (Phase 2 state push), ensuring only once. */
  stateWired: boolean;
}
```

Initialize new fields where `ensureView` creates `managed`:

```ts
managed = {
  view,
  attached: false,
  cdpAttached: false,
  visible: false,
  stateWired: false,
};
```

Append wiring in `ensureView` after `if (!managed.cdpAttached) { … }` and before `return managed;`:

```ts
// Phase 2: first attach state listeners for this view → push BrowserViewState on every navigation/title/loading change.
// Page url/title untrusted, used only for renderer display.
if (!managed.stateWired) {
  const wc = managed.view.webContents;
  const emit = () => {
    if (win.isDestroyed()) return;
    try {
      const payload = buildBrowserViewStatePayload(key, {
        getURL: () => wc.getURL(),
        getTitle: () => wc.getTitle(),
        canGoBack: () => wc.navigationHistory.canGoBack(),
        canGoForward: () => wc.navigationHistory.canGoForward(),
        isLoading: () => wc.isLoading(),
      });
      win.webContents.send(PlatformChannels.BrowserViewState, payload);
      this.log?.(`[browser-use] state key=${key} url=${payload.url} loading=${payload.isLoading}`);
    } catch {
      // webContents already closed, etc.—ignore this push.
    }
  };
  wc.on("did-navigate", emit);
  wc.on("did-navigate-in-page", emit);
  wc.on("page-title-updated", emit);
  wc.on("did-start-loading", emit);
  wc.on("did-stop-loading", emit);
  managed.stateWired = true;
}
```

> Note: listeners use `key` as payloads' `tabId` (Phase 2 semantics), consistent with map keys.

### Step 2.3 — shared Platform Types + preload + renderer: `onBrowserViewState` Subscription

Append shared Platform interfaces (immediately beside Task 1 navigation methods):

```ts
  /** Subscribe to controlled view states pushed by main; returns unsubscribe functions. */
  onBrowserViewState?: (
    listener: (state: BrowserViewState) => void,
  ) => () => void;
```

Add `BrowserViewState` to top type imports.

preload exposure (immediately beside Task 1 navigation invoke):

```ts
  onBrowserViewState: (listener: (state: BrowserViewState) => void) => {
    const handler = (_event: unknown, state: BrowserViewState) => listener(state);
    ipcRenderer.on(PlatformChannels.BrowserViewState, handler);
    return () => {
      ipcRenderer.removeListener(PlatformChannels.BrowserViewState, handler);
    };
  },
```

renderer platform impl (`main.tsx`) forwarding:

```ts
  onBrowserViewState: (listener) =>
    window.pixcodePlatform.onBrowserViewState(listener),
```

**verify (Task 2 overall)**:

- `pnpm --filter @pixcode/shared test viewNavigation`
- Three-project separate typecheck (same as Task 1 verify list).

commit: `feat(browser-use): push controlled view state from main to renderer (Phase 2 Task 2)`

---

## Task 3 — `UnifiedBrowserView` Component (chrome + Placeholder + Bidirectional Linkage)

**Goal**: add `packages/ui/src/browser-use/UnifiedBrowserView.tsx`. Reuse `BrowserUseViewPane` placeholder bounds/visible reporting paradigm, reuse `embeddedBrowserHelpers` `normalizeBrowserUrl` and `EmbeddedBrowserPaneParts` `BrowserToolbar`/`BrowserEmptyState`; address-bar Enter calls `browserViewNavigate`, buttons call corresponding IPC, `onBrowserViewState` drives chrome. Include jsdom + testing-library component tests.

**Unit-testable points**: component tests (address-bar Enter triggers navigate IPC, state pushes update button disabled states).

### Step 3.0 — Confirm Reuse Signatures (Look Before Implementation, Write No Code)

Open `packages/ui/src/browser-use/EmbeddedBrowserPaneParts.tsx` and `embeddedBrowserHelpers.ts`, confirm three exports and props:

- `normalizeBrowserUrl(input: string): string` (pure function).
- `BrowserToolbar` actual props (address values, onChange/onSubmit, canGoBack/canGoForward/isLoading, back/forward/reload/devtools callbacks).
- `BrowserEmptyState` actual props.

Step 3.1 JSX below is written per "navigation-surface contracts"; if `BrowserToolbar`/`BrowserEmptyState` actual prop names differ from contracts, adjust per actual exports (this is this plan's **only** signature point not confirmed by direct reading). `normalizeBrowserUrl` is a pure function with lowest risk; reuse directly.

### Step 3.1 — Component Implementation

Add `packages/ui/src/browser-use/UnifiedBrowserView.tsx`:

```tsx
import { useCallback, useEffect, useRef, useState } from "react";
import type { BrowserViewState } from "@pixcode/shared";
import { usePlatform } from "@/hooks/usePlatform.js";
import { logger } from "@/logger.js";
import { BrowserToolbar, BrowserEmptyState } from "./EmbeddedBrowserPaneParts.js";
import { normalizeBrowserUrl } from "./embeddedBrowserHelpers.js";
import { rectToViewBounds, sameBounds, type ViewBounds } from "./browserViewBounds.js";

/**
 * UnifiedBrowserView — "remove webview" unified browser view (Phase 2).
 *
 * chrome (address bar + navigation buttons) is in renderer; real web-page pixels are overlaid by main's WebContentsView
 * above placeholder divs below. Human navigation directly connects to main→execute; main pushes states back driving chrome.
 * Coexists with old webview; this phase is only for temporary-entry mounting verification without formal tab integration.
 */
export function UnifiedBrowserView({
  browserKey,
  isVisible,
}: {
  /** Controlled view key (= BrowserViewManager map key). */
  browserKey: string;
  /** Whether panes are visible (active + expanded). */
  isVisible: boolean;
}): React.JSX.Element {
  const platform = usePlatform();
  const ref = useRef<HTMLDivElement | null>(null);
  const lastBoundsRef = useRef<ViewBounds | null>(null);
  const rafRef = useRef<number | null>(null);

  // Address-bar input (controlled) and latest states from main.
  const [address, setAddress] = useState("");
  const [state, setState] = useState<BrowserViewState | null>(null);

  // ---- Placeholder bounds/visible reporting (reusing BrowserUseViewPane paradigm) ----
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const report = () => {
      rafRef.current = null;
      const el2 = ref.current;
      if (!el2) return;
      const bounds = rectToViewBounds(el2.getBoundingClientRect());
      if (bounds.width <= 0 || bounds.height <= 0) return;
      if (sameBounds(lastBoundsRef.current, bounds)) return;
      lastBoundsRef.current = bounds;
      void platform.browserViewSetBounds?.({ key: browserKey, rect: bounds }).catch((error) => {
        logger.debug("[browser-use] UnifiedBrowserView setBounds reporting failed", error);
      });
    };
    const scheduleReport = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(report);
    };

    const observer = new ResizeObserver(scheduleReport);
    observer.observe(el);
    window.addEventListener("resize", scheduleReport);
    scheduleReport();
    void platform.browserViewSetVisible?.({ key: browserKey, visible: isVisible });

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", scheduleReport);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      void platform.browserViewSetVisible?.({ key: browserKey, visible: false });
    };
  }, [browserKey, isVisible, platform]);

  useEffect(() => {
    void platform.browserViewSetVisible?.({ key: browserKey, visible: isVisible });
  }, [browserKey, isVisible, platform]);

  // ---- Subscribe to main state pushes, driving address-bar text and button disabled states ----
  useEffect(() => {
    const unsubscribe = platform.onBrowserViewState?.((next) => {
      if (next.tabId !== browserKey) return;
      setState(next);
      // Page url untrusted: only backfill address-bar display without participating in execution paths.
      setAddress(next.url);
    });
    return () => unsubscribe?.();
  }, [browserKey, platform]);

  // ---- Navigation actions ----
  const submitAddress = useCallback(() => {
    const url = normalizeBrowserUrl(address);
    if (!url) return;
    void platform.browserViewNavigate?.({ key: browserKey, url }).catch((error) => {
      logger.debug("[browser-use] navigate failed", error);
    });
  }, [address, browserKey, platform]);

  const goBack = useCallback(() => {
    void platform.browserViewGoBack?.({ key: browserKey });
  }, [browserKey, platform]);
  const goForward = useCallback(() => {
    void platform.browserViewGoForward?.({ key: browserKey });
  }, [browserKey, platform]);
  const reload = useCallback(() => {
    void platform.browserViewReload?.({ key: browserKey });
  }, [browserKey, platform]);
  const openDevTools = useCallback(() => {
    void platform.browserViewOpenDevTools?.({ key: browserKey });
  }, [browserKey, platform]);

  const hasPage = Boolean(state?.url);

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {/* chrome: address bar + navigation buttons. Props contracts see Step 3.0, align per BrowserToolbar actual exports. */}
      <BrowserToolbar
        address={address}
        onAddressChange={setAddress}
        onSubmit={submitAddress}
        canGoBack={state?.canGoBack ?? false}
        canGoForward={state?.canGoForward ?? false}
        isLoading={state?.isLoading ?? false}
        onBack={goBack}
        onForward={goForward}
        onReload={reload}
        onOpenDevTools={openDevTools}
      />
      {/* Placeholder container: real web-page pixels are overlaid above this by main's WebContentsView. */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={ref}
          className="h-full min-h-0 w-full bg-surface"
          data-unified-browser-view={browserKey}
        />
        {/* Overlay empty states when no page exists (non-obscuring; visible when WebContentsView is not displayed). */}
        {!hasPage ? (
          <div className="pointer-events-none absolute inset-0">
            <BrowserEmptyState />
          </div>
        ) : null}
      </div>
    </div>
  );
}
```

### Step 3.2 — Component Tests (jsdom + testing-library)

Add `packages/ui/src/browser-use/UnifiedBrowserView.test.tsx` (if `@pixcode/ui` existing vitest has not enabled jsdom, enable `environment: "jsdom"` for this file in its vitest configuration, or add `// @vitest-environment jsdom` at file heads):

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { BrowserViewState } from "@pixcode/shared";
import { UnifiedBrowserView } from "./UnifiedBrowserView.js";

// Capture injected onBrowserViewState callbacks for manually triggering state pushes.
let stateListener: ((s: BrowserViewState) => void) | null = null;
const navigate = vi.fn().mockResolvedValue(undefined);

const platform = {
  browserViewSetBounds: vi.fn().mockResolvedValue(undefined),
  browserViewSetVisible: vi.fn().mockResolvedValue(undefined),
  browserViewNavigate: navigate,
  browserViewGoBack: vi.fn().mockResolvedValue(undefined),
  browserViewGoForward: vi.fn().mockResolvedValue(undefined),
  browserViewReload: vi.fn().mockResolvedValue(undefined),
  browserViewOpenDevTools: vi.fn().mockResolvedValue(undefined),
  onBrowserViewState: (l: (s: BrowserViewState) => void) => {
    stateListener = l;
    return () => {
      stateListener = null;
    };
  },
};

vi.mock("@/hooks/usePlatform.js", () => ({
  usePlatform: () => platform,
}));
// ResizeObserver is missing in jsdom; add stubs.
beforeEach(() => {
  stateListener = null;
  navigate.mockClear();
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

describe("UnifiedBrowserView", () => {
  it("address-bar Enter triggers browserViewNavigate (url through normalize)", () => {
    render(<UnifiedBrowserView browserKey="session-1" isVisible />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "example.com" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledTimes(1);
    const arg = navigate.mock.calls[0][0];
    expect(arg.key).toBe("session-1");
    expect(arg.url).toContain("example.com"); // normalizeBrowserUrl completes schemes
  });

  it("state pushes update button disabled states", () => {
    render(<UnifiedBrowserView browserKey="session-1" isVisible />);
    // Initially: canGoBack unknown → back disabled.
    const back = screen.getByRole("button", { name: /back|Back/i });
    expect(back).toBeDisabled();
    // Push canGoBack:true → back available; and only matching tabId pushes count.
    stateListener?.({
      tabId: "session-1",
      url: "https://example.com",
      title: "t",
      canGoBack: true,
      canGoForward: false,
      isLoading: false,
    });
    expect(back).not.toBeDisabled();
    stateListener?.({
      tabId: "other",
      url: "https://x",
      title: "x",
      canGoBack: false,
      canGoForward: false,
      isLoading: false,
    });
    expect(back).not.toBeDisabled(); // Pushes for other keys are ignored
  });
});
```

> Test assertions depend on `BrowserToolbar` rendering `role="textbox"` address bars and identifiable back `button` (disabled reflecting `canGoBack`). If Step 3.0 finds prop/accessible names differ, synchronously adjust selectors and parameters—test intent (Enter triggers navigate, pushes drive disabled states) is unchanged.

**verify (Task 3 overall)**:

- `pnpm --filter @pixcode/ui test UnifiedBrowserView` (red→green).
- `pnpm --filter @pixcode/ui typecheck`.

commit: `feat(browser-use): add UnifiedBrowserView component with chrome/state binding (Phase 2 Task 3)`

---

## Task 4 — Runtime Verification Checklist (Write No Code)

Phase 2 does not wire to formal tabs, using **temporary entries/switches** to mount `UnifiedBrowserView` for driving verification. The following is a manual verification checklist (this task only executes without changing product code; verification entries are removed after use or isolated by dev-only switches).

**Temporary mounting methods (choose one)**:

- Temporarily render `<UnifiedBrowserView browserKey="<any active sessionId>" isVisible />` in some dev-only panel/route; or
- Add a dev-only visible switch in existing side-panes switching to `UnifiedBrowserView` (without changing `AnimatedSidePanePanel` existing webview branches, only adding parallel branches).

**Startup**: start Desktop dev per MEMORY "Desktop dev startup" (pnpm 10.33.2 + `ELECTRON_MIRROR` domestic mirror).

**Verification items**:

1. **Display alignment**: after mounting, web-page pixels (WebContentsView) precisely cover placeholder divs and follow side-pane expansion/window resize (bounds reporting effective); after switching away/unmounting, web pages hide while page states retain.
2. **Address-bar navigation**: address-bar input `example.com` Enter → pages navigate; address-bar text updates to normalized addresses (including schemes) from main-pushed `url`.
3. **Back/forward**: after multi-page navigation, clicking back/forward → pages switch, and button disabled states agree with `canGoBack/canGoForward` (disabled without history).
4. **Reload**: clicking reload → pages reload; during `isLoading`, chrome shows loading states and resets after loading completes.
5. **DevTools**: clicking developer tools → controlled views' DevTools open in detach mode.
6. **State-push timing**: `did-start-loading`/`did-stop-loading`/`page-title-updated`/`did-navigate(-in-page)` all trigger chrome updates (observe main logger `[browser-use] state …` synchronized with renderer button states).
7. **Coexistence without regression**: old `webview` panel paths and agent command links (host→main→execute) are unaffected—agent-triggered navigation still works without interfering with human navigation (sharing `execute` exits).
8. **key isolation**: state pushes for other `browserKey` are ignored by components (without mistakenly updating other tabs' chrome).

After verification passes, remove temporary entries/turn off dev switches, retaining Phase 2 boundaries "coexisting with old webview, not wired to formal tabs".

commit (if temporary entries must remain as dev-only switches): `chore(browser-use): dev-only mount switch for UnifiedBrowserView runtime check (Phase 2 Task 4)`; if temporary entries are removed after use, no commit is needed.

---

## Self-Review

**Spec coverage**:

- Add renderer component `UnifiedBrowserView` (chrome + placeholder div, WebContentsView overlay) ✓ (Task 3)
- Human navigation goes through new IPC directly to main → `browserViewManager.execute(win, key, command)` ✓ (Task 1; `toNavigateCommand` + `{method:"back"/"forward"/"reload"}`; OpenDevTools takes independent `openDevTools` thin methods because it is not in `BrowserCommand` unions, avoiding polluting agent command surfaces)
- Main listens to `did-navigate`/`did-navigate-in-page`/`page-title-updated`/`did-start-loading`/`did-stop-loading` → pushes `BrowserViewState` ✓ (Task 2)
- Coexist with old webview: do not replace `AnimatedSidePanePanel` branches, do not delete webview, do not touch agents, do not merge tab types ✓ (Global Constraint 8 + Task 4 temporary-entry isolation)
- 5 navigation channels + state channel, platform types, preload, renderer impl, handlers, and wiring complete ✓

**Placeholder scan**: full text has no `TBD`/placeholders/"similar to above"; every code step gives complete compilable code. The **only** signature point not confirmed by direct reading is explicitly marked (Step 3.0: `BrowserToolbar`/`BrowserEmptyState` prop names), requiring confirmation before implementation and alignment per actual exports—this is normal plan-level "confirm signatures" steps, not code placeholders.

**Type consistency**:

- `execute(win, key, command: BrowserCommand)` signatures agree with current `browserViewManager.ts` reading; `{method:"navigate"|"back"|"forward"|"reload"}` are all in `commands.ts` discriminated unions ✓
- `setBounds`/`setVisible` align with `browserViewSetBounds`/`browserViewSetVisible` end-to-end paradigms (`BrowserUseViewPane.tsx` + `desktopMainIpcPlatform.ts`) ✓
- Handlers reuse `BrowserWindow.fromWebContents(event.sender)` + `win.isDestroyed()` guards ✓
- New schemas are all `.strict()`, consistent with `commands.ts`/`browserCommandContextSchema` styles ✓
- Three projects (desktop main/preload/renderer) + `@pixcode/ui` all list separate `tsc`/typecheck (root typecheck does not include) ✓
