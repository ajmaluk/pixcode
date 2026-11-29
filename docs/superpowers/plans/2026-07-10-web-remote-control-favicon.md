# Web Remote Control Favicon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Display the same PixCode icon as the desktop App in the Web Remote Control tab of mobile and desktop browsers.

**Architecture:** Copy the existing multi-size ICO on the desktop to the Vite `public` directory on the Web, retaining the traditional `/favicon.ico` compatible path; at the same time, embed the existing App 32x32 PNG data URL favicon in the HTML entry, so that the browser can get the label icon when parsing the entry HTML. The regression test simultaneously constrains the HTML metadata, PNG data URL source and icon binary consistency at both ends, and builds verification to cover the stability of the data URL under non-root deployment prefixes.

**Tech Stack:** Vite 8, HTML, Vitest 4, Node.js 24

## Global Constraints

- Directly reuse `packages/desktop/build/icon.ico` without redesigning brand assets.
- No PWA manifest, Apple Touch Icon or Android home screen icon added.
- Do not modify page titles, splash pages, themes or other UI.
- Does not change the continuous link on the desktop, the replayable link on the mobile phone or any remote control service status.
- Use normal files instead of symlinks to stay compatible with Windows, macOS and Linux.
- Web Remote Control must be compatible with the `/remote/`, `/remote/v3/` and `/remote/__test__/` deployment prefixes.

---

### Task 1: Add and verify Web favicon

**Files:**

- Modify: `packages/web/test/webRemoteControlBootstrapShell.test.ts`
- Create: `packages/web/public/favicon.ico`
- Modify: `packages/web/index.html`
- Modify: `docs/superpowers/specs/2026-07-10-web-remote-control-favicon-design.md`

**Interfaces:**

- Consumes: `public/logo/icons/32x32.png` small app icon and `packages/desktop/build/icon.ico` brand asset.
- Produces: base-independent `<link rel="icon" type="image/png" href="data:image/png;base64,..." sizes="32x32">` metadata, as well as the traditional `favicon.ico` static file that goes into `dist` after building.

- [x] **Step 1: Write the failing regression test**

Add binary reading helper and tests in `packages/web/test/webRemoteControlBootstrapShell.test.ts`:

```ts
function readWorkspaceFile(path: string): Buffer {
  return readFileSync(resolve(process.cwd(), path));
}

function readWorkspaceFileDataUrl(path: string, mimeType: string): string {
  return `data:${mimeType};base64,${readWorkspaceFile(path).toString("base64")}`;
}

it("embedded browser tab icon that has the same origin as the desktop app", () => {
  const html = readWebIndexHtml();

  expect(html).toContain(
    `<link rel="icon" type="image/png" href="${readWorkspaceFileDataUrl(
      "public/logo/icons/32x32.png",
      "image/png",
    )}" sizes="32x32" />`,
  );
  expect(readWorkspaceFile("packages/web/public/favicon.ico")).toEqual(
    readWorkspaceFile("packages/desktop/build/icon.ico"),
  );
  expect(readWorkspaceFile("public/logo/icons/icon.ico")).toEqual(
    readWorkspaceFile("packages/desktop/build/icon.ico"),
  );
});
```

- [x] **Step 2: Run the test and confirm it fails as expected**

Run: `pnpm exec vitest run packages/web/test/webRemoteControlBootstrapShell.test.ts`

Expected: FAIL; the reason for failure is that the HTML has not yet embedded the App 32x32 PNG data URL favicon.

- [x] **Step 3: Add minimal implementation**

Add the data URL favicon generated based on `public/logo/icons/32x32.png` after the viewport metadata of `packages/web/index.html`:

```html
<link rel="icon" type="image/png" href="data:image/png;base64,..." sizes="32x32" />
```

Continue to copy `packages/desktop/build/icon.ico` as is to `packages/web/public/favicon.ico`, retaining traditional favicon path compatibility. Using the file copy command does not overwrite the binary content:

```bash
cp packages/desktop/build/icon.ico packages/web/public/favicon.ico
```

- [x] **Step 4: Run the directed test and confirm it passes**

Run: `pnpm exec vitest run packages/web/test/webRemoteControlBootstrapShell.test.ts`

Expected: PASS, 2 tests passed.

- [x] **Step 5: Verify non-root deployment path build results**

Run: `pnpm run build:web-remote-control:test`

Expected: exit 0; `packages/web/dist/index.html` retains `data:image/png;base64,` favicon and `packages/web/dist/favicon.ico` exists. Then run:

```bash
rg -n 'rel="icon" type="image/png" href="data:image/png;base64,' packages/web/dist/index.html
cmp packages/web/dist/favicon.ico packages/desktop/build/icon.ico
```

Expected: `rg` output matching lines, `cmp` exit 0.

- [x] **Step 6: Perform warehouse mandatory verification**

Run: `pnpm typecheck`

Expected: exit 0, no TypeScript errors.

Run: `pnpm lint`

Expected: exit 0, no lint errors.

- [x] **Step 7: Check changes and commit**

Run: `git diff --check && git status --short`

Expected: `git diff --check` exit 0; status only includes favicon implementation, tests, spec fixes, and this plan.

```bash
git add packages/web/index.html packages/web/public/favicon.ico packages/web/test/webRemoteControlBootstrapShell.test.ts docs/superpowers/specs/2026-07-10-web-remote-control-favicon-design.md docs/superpowers/plans/2026-07-10-web-remote-control-favicon.md
git commit -m "fix(web): add remote control favicon"
```
