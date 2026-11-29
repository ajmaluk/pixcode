# Provider banner cut: Pro running survey

> I'm not sure what I'm saying. state: Unrepeated root because unconfirmed; not marked as repaired. The new round of testing is only diagnostic and does not modify the product code. 2026-09-10

> The following user decision: First ignore this item. Keeping the investigation record, not continuing the implementation or as a pre-set of the other Todo in this round; see [Todo107](./todo-107-provider-settings-feedback-enablement-and-template-links.md) for summary of this round.

## The original phenomenon

The second half of the Air's connectiontestsuccess banner is missing, and the model line is still visible; below is a banner from another model's test. Original attachment: Screening of the `d51e6f7f-bf4e-4753-bdbd-87056848d5b3.png`.

## The actual investigation

- The Pro does not run PixCode, and has since been developed to start Electron and Connection CDP. The discovery build is older and cannot be used as an Air version veriy.
- The actual front end of the Pro temporary directory loading is the renderer resource only being extracted from the Air current installation package. The source code is not replaced or the original build is not. Host is still a Pro original build, and there is a disagreement between the account/configuration DTO and the front-end layout diagnosis, and not the full application version acceptance.
- Both Electrons are 41.0. 3; macOS is 26.6. 2; Air is M 4; Pro is M 5. Pro GPU synthesis and Metal are both enabled.
- Temporary success/pending is injected through the Context of the original `ProviderDetailFeedbackBoundary`, without calling the model interface, without saving the Provider configuration; the alternative settingsmodel row is Temporary Testing state to reproduce the prototype rotation animation. Temporary adjustment of the list position makes the model line located below the banner.
- Check two/three tips, remove middle tips, change window size, roll and model line transform. record ancestral overflow, z-index, boundaries and synthesis layers.
- Two hints indicate the height of each 44 CSS px, the interval 8 px, and the overall 96 px; the z-index of the banner viewport is 20 within the boundaries of the detailspanel. The synthesis layer reasoning includes BackdropFilter, but this is not evidence that it caused the failure.
- The 12 rotation prompt/roll changes receive a screencast of the 68, save a sample of the 12 and manually extract the 0 / 3 / 6 / 9 / 11; the lower half of the original is missing. The DOM's bottom impact check on each wheel is not covered by the model.
- The system screencapture returns to `could not create image from display` after the user awakens the Pro; no changes to screen recording permissions or security settings. CDP screenshots/recorders are available and cannot be used to replace unobtained system screen evidence.

## Conclusions and the Next Step

In this iteration, the undiscovery standard CSS layer or parent container overflow will cut the banner back. This conclusion does not deny user-screened and cannot completely exclude layout issues under other timing/device conditions.

The backdrop-filter and GPU synthesis of the drawing exception filter are still only candidates, and there is no pre- and post-test proof of failure; it is forbidden to claim root cause or directly add z-index/delete blur as a verified fix.

The next step is to use the Connection CDP in Air True Recovery, record the banner rect, synth layer and screenshot at the same time, and then do the single-variable controls that only affect memory style (e.g. remove blur, disable related animations). Air current has no modulated port, requires user confirmation before restarting, and cannot disconnect tasks independently.

## Temporary evidence

- `/tmp/pro-banner-stress-evidence.json`: Geometry and impact results for each round.
- The first is the `/tmp/pro-banner-frame-0.png` to `11.png`: sample sample.
- `/tmp/pro-banner-row-spinner.png`: model line and banner rotation scene simultaneously
- `/tmp/pixcode-banner-stress.cjs`, `/tmp/pixcode-pro-banner-cdp.cjs`: Diagnostic script, not official test or production code.

The above is a temporary diagnostic file, not evidence of permanent regression; a repeatable formal case must be left when repairs are made.
