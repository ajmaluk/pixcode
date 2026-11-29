# Desktop Development React Scan

## Purpose and scope

Highlight React components during desktop renderer development help to detect duplicate updates during input, switch jobs, stream responses. Highlight indicates that the rendering has occurred and is not directly judged to be a performance problem; Time-consuming and up-to-date reasons are still analysed in conjunction with the Performance panel.

Only access to the main desktop entrance `index.html`. Do not modify business components, store or protocols and do not inject sandboxes, resource managers, CUA Permissions to float windows and Web/Cell phone entrance.

## Load Rules

- React Scan Yes `@pixcode/desktop` Development dependent, locked version, script provided by local Vite service, not dependent CDN.
- Only `vite serve` And mode is not `production` is enabled by default.
- `PIXCODE_REACT_SCAN=0` Turn off the injection. What backend does the variable connect to? `PIXCODE_ENV` Doesn't matter.
- Use normal script in head, before React/React DOM Module implementation to avoid underreporting before the first mount is installed.
- `vite build`(Incl. non-protection mode) and preview do not inject scripts; Production of renderer does not carry React Scan.
- `PIXCODE_REACT_SCAN` Not at all. E2E Build products, not fingerprints for building a cache environment variable. Build configuration variable audit only `vite.config.ts` Excludes this development switch; Other building variables still have to be registered.
- Scan manages its own toolbars and pauses without adding a second set of renderings or durability to the business layer.

```text
vite serve + switch on → local Scan script → React initialization → application mounting → rendering highlighting
vite serve + switch off ────────────────→ React initialization → application mounting
vite build / preview ─────────────────→ React initialization → application mounting
```

## Use

Normal execution `pnpm dev:desktop`, the React Scan toolbar will be visible once the server is developed. (a) The toolbar can suspend the highlight; When a time-consuming baseline measure is performed, close Scan and restart to exclude debugging costs.

macOS / Linux temporary closure:

```sh
PIXCODE_REACT_SCAN=0 pnpm dev:desktop
```

Windows PowerShell temporarily closed:

```powershell
$env:PIXCODE_REACT_SCAN = "0"
pnpm dev:desktop
```

Or in the warehouse. `.env.local` Settings `PIXCODE_REACT_SCAN=0`. Removes the variable and restarts it to restore the default opening.

## Validation contracts

| Example | Authentication                                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| RS01    | By default, local scripts are injected into the development service, and the production backend does not affect the use of the development tool   |
| RS02    | Active closes, program Mode service, whatever mode build does not inject                                                                          |
| RS03    | Support windows and sandboxes are not injected                                                                                                    |
| RS04    | The real Electron renderer first mounted toolbar is visible, and clicks on the component produce visible rendering; Refresh Do Not Repeat Toolbar |
| RS05    | Close Scan's real renderer to interactive and without Scan; Build product does not have Scan script or code                                       |

Configure Returning in `packages/desktop/test/viteRendererConfig.test.ts`. Development of tools E2E in `packages/desktop/test/e2e/ui-shell/performance/manual-review/pending/react-scan-dev.test.mjs`, uses isolated Vite fixure and real Electron, does not connect business account numbers or models, does not enter the product back to the package.

```sh
node --test packages/desktop/test/e2e/ui-shell/performance/manual-review/pending/react-scan-dev.test.mjs
```

References:[React Scan Vite access](https://github.com/aidenybai/react-scan/blob/main/docs/installation/vite.md).
