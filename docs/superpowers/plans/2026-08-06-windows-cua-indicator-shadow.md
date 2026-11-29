# Windows CUA Indicator Shadow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the rectangular native shadow and CSS clipping hard edges of the Windows CUA top hint while keeping the visible card size and top position unchanged.

**Architecture:** `WindowsCuaOperationIndicator` continues to have a unique capture-excluded transparent `BrowserWindow`. The window explicitly closes the DWM shadow and wraps the original visible card in a transparent safe area; the positioning logic is centered on the enlarged window, but uses top inset to offset the y coordinate to ensure that the top edge of the card is still the work area `+12px`.

**Tech Stack:** Electron `BrowserWindow`, TypeScript, embedded HTML/CSS, Vitest.

## Global Constraints

- Only modify the Windows native floating layer, and do not modify the macOS, Linux, Web, mobile phone or CUA lifecycle state chain.
- The visible card maintains the Chinese/English `234px`/`308px` width, `38px` height, and the top edge maintains the work area `+12px`.
- The transparent safe area is fixed at `8px` on the left/right, `6px` on the top, and `12px` on the bottom; the window is `250px × 56px` in Chinese and `324px × 56px` in English.
- `BrowserWindow` must have explicit `hasShadow: false`, shadows can only be drawn by CSS.
- Preserve `alwaysOnTop`, non-focusable, mouse-through, `setContentProtection(true)`, theming, internationalization and reduced-motion behaviors.
- See regression tests fail due to old window geometry before modifying production code.
- Run directed tests, `pnpm typecheck`, `pnpm lint` and `git diff --check` before finishing.

---

### Task 1: Let the transparent window host the only rounded CSS shadow

**Files:**

- Modify: `packages/desktop/test/windowsCuaOperationIndicator.test.ts`
- Modify: `packages/desktop/src/main/windowsCuaOperationIndicator.ts`

**Interfaces:**

- Consumes: `createWindowsCuaOperationIndicator(options)`, `indicatorCopy(locale)` and existing `positionWindow()`/`loadContent()` lifecycle.
- Produces: Turn off native shadow, `BrowserWindow` with transparent safe area and keep visible card position unchanged; no new cross-module interface is added.

- [ ] **Step 1: Write failure tests for window shadow owner and geometry**

Required in the first active turn test:

```ts
expect(browserWindowOptions[0]).toMatchObject({
  alwaysOnTop: true,
  focusable: false,
  frame: false,
  hasShadow: false,
  resizable: false,
  show: false,
  skipTaskbar: true,
  transparent: true,
});
expect(windows[0]?.setBounds).toHaveBeenCalledWith({
  width: 250,
  height: 56,
  x: 2_435,
  y: 46,
});
const html = decodeIndicatorHtml(windows[0]?.loadURL.mock.calls[0]?.[0] ?? "");
expect(html).toContain("padding: 6px 8px 12px");
expect(html).toContain(
  "box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08), 0 6px 12px -6px rgba(15, 23, 42, 0.18)",
);
expect(html).not.toContain("box-shadow: 0 4px 12px");
```

Change the work area assertion after reactivation to:

```ts
expect(windows[0]?.setBounds).toHaveBeenLastCalledWith({
  width: 250,
  height: 56,
  x: 835,
  y: 6,
});
```

- [ ] **Step 2: Run the test and confirm it fails as expected**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/windowsCuaOperationIndicator.test.ts
```

Expected: FAIL; actual options are missing `hasShadow:false`, bounds is still `236 × 40`, and HTML still contains the old shadow.

- [ ] **Step 3: Write a minimal production implementation**

Define copy width as the visible card width in `windowsCuaOperationIndicator.ts` and declare the safe area centrally:

```ts
const INDICATOR_CARD_HEIGHT = 38;
const INDICATOR_CARD_TOP_OFFSET = 12;
const INDICATOR_SHADOW_INSET = { top: 6, right: 8, bottom: 12, left: 8 } as const;

function indicatorCopy(locale: Locale): { text: string; width: number } {
  return locale === "zh-CN"
    ? { text: "PixCode is operating the computer", width: 234 }
    : { text: "PixCode is controlling your computer", width: 308 };
}

function indicatorWindowSize(locale: Locale): { width: number; height: number } {
  const { width } = indicatorCopy(locale);
  return {
    width: width + INDICATOR_SHADOW_INSET.left + INDICATOR_SHADOW_INSET.right,
    height: INDICATOR_SHADOW_INSET.top + INDICATOR_CARD_HEIGHT + INDICATOR_SHADOW_INSET.bottom,
  };
}
```

`positionWindow()` and `createWindow()` use `indicatorWindowSize()`; the y coordinate is:

```ts
y: Math.round(
  workArea.y + INDICATOR_CARD_TOP_OFFSET - INDICATOR_SHADOW_INSET.top,
),
```

BrowserWindow options new:

```ts
hasShadow: false,
```

In HTML, change to:

```css
body {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px 8px 12px;
}
.indicator {
  width: 100%;
  height: 38px;
  box-shadow:
    0 1px 2px rgba(15, 23, 42, 0.08),
    0 6px 12px -6px rgba(15, 23, 42, 0.18);
}
```

dark media query uses double dark shading in spec. Added a Chinese reason comment to explain that the old `1px` transparent margin clipped CSS shadow, and the default DWM shadow caused a rectangular gray band.

- [ ] **Step 4: Run the directional test and confirm the change to green**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/windowsCuaOperationIndicator.test.ts
```

Expected: PASS, all Windows indicator tests passed.

- [ ] **Step 5: Run warehouse access control**

Run:

```powershell
pnpm typecheck
pnpm lint
git diff --check
```

Expected: commands exit `0`; lint allows existing warnings in the warehouse, but is not allowed to add this file warning.

- [ ] **Step 6: Submit the implementation and restart local dev**

Only two code/test files for this task are temporarily stored, excluding `.pnpm-store/` or `.tmp/`:

```powershell
git add -- packages/desktop/src/main/windowsCuaOperationIndicator.ts packages/desktop/test/windowsCuaOperationIndicator.test.ts
git commit -m "fix(cua): render natural Windows indicator shadow"
```

Stop the current `@pixcode/desktop dev:local-cli` process tree and start the hidden dev process with the following environment variables:

```powershell
$env:PIXCODE_CUA_DEV_ROOT = "C:\Users\dev\pixcode-cua"
pnpm --filter @pixcode/desktop dev:local-cli
```

Expected: Electron main, desktop Host, `pixcode.cjs app-server --stdio` and `C:\Users\dev\pixcode-cua\dist\windows-helper.js` are present.
