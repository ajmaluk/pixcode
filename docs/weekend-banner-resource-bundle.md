# Weekend Banner Resource Bundle

## 2026-09-12 Production Workspace Migration

Banner / Hero source code, templates, data samples, and packaging tools have moved to an independent local workspace, `/Users/dev/Projects/pixcode-marketing-resources` (no Git repository), and this App repository no longer maintains the resource production directory. The current entry point is that workspace's README.md; resources live in packages/weekend-banner and packages/weekend-hero, and artifacts in dist/<package-name>/<version>/. Run `npm test`, `npm run check`, `npm run test:browser`, and `npm run build`. The original complete directory and old protocol drafts are retained in that workspace's archive/app-cleanup-20260912-qJ2R6s; the two deleted Git-tracked old ZIPs were additionally saved from the pre-cleanup HEAD into the archive's tracked-baseline/. Only production resources are cleaned up; the App protocol, resource download/cache, UI, polling, reporting, and test fixtures do not change. The following are historical visual conventions, and package version numbers no longer represent new-workspace build versions; publishing must use the digest from the new artifact's metadata.json.

The Banner resource bundle no longer draws a "Claim" button or consumes ctaZh/ctaEn; the model description uses the freed width. Clicks on the whole Banner and the top-right close remain the App's responsibility, and the bundle adds no event handling. The new bundle output is weekend-banner-v3.zip, retaining the existing v2 file.

The Hero v4 replay button matches the App close button in size: 24×24px, with a 12×12px icon; mouse hover shows no outline. The default transparent background, white 70% icon, and original hover light-white background remain unchanged, and keyboard focus-visible retains its independent focus indication. Only the Hero bundle is modified; the Banner, the App close button, and replay behavior do not change.

## 2026-09-11 Quota Rule Update

Hero v4 and Banner share the in-bundle quota.js, reading init.data.pixcode_plan.entitlements directly. Only non-negative finite grant_units with model_usage and period=one_time/daily participate in the calculation. When a one-time entitlement exists, only one-time entitlements are summed; otherwise daily entitlements are summed, displaying Tokens / day. Unknown periods do not participate, and empty entitlements are 0; without pixcode_plan, compatibility with the old explicit copy data is retained. The model description/entitlement list shows only the period selected this time, avoiding daily quota mixing into the one-time display. Banner keeps an 18px numeric font size with full thousands-separated digits, using no compact units, no digit truncation, and no scaling. The App's claiming, reporting, and actual quota do not change. Hero source now lives in the independent workspace's packages/weekend-hero; the historical resource directory has been archived, and publishing must upload a new ZIP and update the URL/SHA. Hero entitlement detail rows abbreviate individual amounts by language (1B), while the top total and Banner values keep full digits.

Source: the final editable template from the Find lower-left banner task (activity name 12px). Artifact: the ZIP under the independent workspace's `dist/weekend-banner/<version>/`, entry `index.html`.

The bundle retains the brand SVG, blue glow, quota, and model description; it is not an image collection and does not carry a template editor. The outer frame height of 96px, border, and corner radius are provided by the App, and the bundle adapts to the 94px content area and variable width. The bundle does not draw a close button and performs no click actions or reporting; the App's close action is responsible for closing. It stays a static visual with no external dependencies, storage, network requests, or autonomous animation.

```text
Download ZIP / verify SHA -> App unpacks -> sandbox iframe
  -> init(theme,locale,data,instanceId) -> draw -> ready
  -> theme / resize -> redraw
  -> destroy -> cleanup
```

It continues to use `pixcode-cloud-hero-v1`. visibility/reducedMotion have no animation to pause and remain static. Only parent messages and the current instanceId are accepted; all configurable text is escaped before drawing. args supports titleZh/titleEn, amountZh/amountEn, modelsZh/modelsEn, and unit; old cta fields are ignored. When unconfigured, the original template example is used (10B); these are display samples, not the user's real-time entitlements. `args.pixcode_plan.entitlements` automatically adapts model_usage entitlements: one-time first, same-period accumulation, full thousands-separated total display, and show_name generates the model description for the selected period. With an existing plan but no valid entitlements, it displays 0 and does not fall back to the example quota. Explicit amountZh/amountEn and modelsZh/modelsEn take priority over the plan; without a plan, the App's amountValue/amountUnit fields are also supported. When the current copy is long, the original template ellipsis is kept; space is reserved at the top right for the App close button.

Verification: run `npm run test:browser` in the independent workspace, covering isolated iframe ready, Chinese/English × light/dark themes, data escaping, variable width, cleanup, and page errors; no real claim interface is called. The delivery data CDN URL is a placeholder and must be replaced after upload; live placement is not modified automatically.
