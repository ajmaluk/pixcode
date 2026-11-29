# Todo 148: Z.AI provider reuse system PixCode icons

state: 2026-09-15 corrected the material according to the Dock screenshot, development was completed with this round of verification.

## Regulations and boundaries

- The user designation is the Dock black-and-white Z application icon, not the gray-sided version of the old `logo-zai.svg`.
- The original version of the existing `packages/desktop/build/icons/128x128.png` was copied to the UI static resource `model-provider-zai-app.png`; the size version without the Dock left the extra outer edges of the large map white, without repainting, without cutting, without coloring. UI does not cross-layer reference Desktop path; single verify packaging copies are the same as the application source file bytes.
- `ProviderLogo` resource mapping unifies existing callpoints through `zai` to cover provider lists, details headings, templates, etc.; not new by Provider ID, not modifying Built-in JSON, Schema, personal configuration or model behavior.
- Account provider Blue icon and other brands remain unchanged; deep shallow themes, desktop and web use the same static packing resources to keep size and load failures backwards.
- The source list refers to the PNG and application source paths that are actually used; the old SVG and other entry points remain unchanged, not expanding the material cleanup.

## Acceptance

- [x] The single-confirm Z.AI deep-shadow theme all references the same application PNG, the same byte copy; the account provider still references the raw material.
- [x] The image is a non-obstructive property, with both size and loading failure; icon resource check is passed.
- [x] Browserverify templates, navigation and details actual loading PNG, 390 in Chinese light/1200 in English deep screenshot review; type, lint, architecture check.

This time, only static material references were replaced, with no interactive behavior changes; the subsistent Provider browser pending case, does not claim full remote link acceptance.

## The first is the verify and review (2026-09-15)

- 4 failed, and the `providerLogo` / `providerLogoAssets` two-file 9 was passed after the replacement.
- Pro isolates copies of the browser `zai app icon` through two instances, templates, navigation, and details. The image is actually decoded as 128 × 128, with no back color, page exception or additional save.
- Reviewed four template/details sketches: 390 in Chinese light and 1200 in English dark using the designated black-and-white Z.
- The root directory `pnpm typecheck`, Desktop `typecheck:e2e` was passed; `pnpm lint` 0 error; 42 article has been warned; architecture 0 is in violation.
- The product code only replaces the static material reference of `ProviderLogo`; the old SVG, account provider, configuration format, Provider ID, interaction and real-time links remain unchanged.
- The browser case is still pending; the full Electron/mobile shared-host E 2 E has not been executed. Codegraph is not available and no impact scanning has been performed.

## The first is the verify and review (2026-09-14)

The following is a history record of the previously mis-selected SVG, which does not represent that the current round of PNG has been accepted.

- Before the test, the new 3 assert failure under the old PNG reference; after the replacement, the 2 file 8 is all approved.
- The root directory typecheck is through, lint 0 error, 42 article already warns, architecture 0 is violated.
- The actual render system SVG and the view of the magnification chart, the original vertical edge points, rounded bottom plates, gradients and fine drawing edges are retained.
- The SVG and Built-in configuration of the review confirm system remain unchanged, with only resource references, source lists, tests and the Todo changes.
- Desktop/mobile full page installation E 2 E was not performed; this time using shared component monometry and material rendercheck, no claim has been made of full page acceptance.
