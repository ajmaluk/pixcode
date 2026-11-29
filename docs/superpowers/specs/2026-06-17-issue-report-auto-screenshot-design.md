# Auto-intercept design for problem reporting

## Background

The Problem Report in the top help menu currently opens only the generic "Render feedback" bullet window and does not automatically bring the task site that the user saw at the time. Job right-click feedback, task feedback from the Header menu, remote connection failure feedback passed `IPlatformService.captureWindowScreenshot()` Intercept the current Electron window and use the result as `FeedbackSubmitDraft.screenshots` Sending feedback forms.

This requirement requires users to automatically place the current window jobshots in the section of the " Submit feedback" bullet window after clicking on the " Problem Report " in the Help menu.

## Objective

- Click on the Help Menu " Problem Report " to intercept the current picture of the current window and then open the " Submission Feedback " bullet window.
- The screenshot should appear in the feedback form in the already `memorized' area, and the quantitative count and deletion capability should be reused `FeedbackScreenshotPicker`.
- The target is the current window task site that does not contain the feedback window that is about to be opened.
- (a) Desktop-end capability to use the already Electron platform screenshot capability; Web, Web or screenshot failure occurs when feedback windows are regularly opened, but without a screenshot.
- Do not change the behaviour of menu items such as " Product Documentation ", " Export Logs ", for the " Demand for Products ", for the " User Community ".

## Non-target

- No new screenshot editing, cropping, labelling capability.
- Do not change the logic of submitting feedback for upload protocols, work fields or log uploads.
- Do not modify remote control relay, Main, session/task Resume semantics. stream, snapshot, queue, replayable.
- The interception capability is not sunk to service level or remote-controlled operational status.

## Existing basis for realization

- `packages/shared/src/platform.ts` Defined `captureWindowScreenshot?(): Promise<WindowScreenshotResult | null>`, comment specified Web fallback can return `null`.
- `packages/desktop/src/main/desktopMainIpcPlatform.ts` It's passed. `BrowserWindow.fromWebContents(event.sender).webContents.capturePage()` Intercepts the current window.
- `packages/desktop/src/preload/index.ts` and `packages/desktop/src/renderer/src/main.tsx` \_Other Organiser `captureWindowScreenshot` Exposure to UI platform service.
- `packages/ui/src/WorkspaceHelpMenuButton.tsx` is the component of the help menu entry in the screenshot, current `handleOpenIssueReport` Call Only `openFeedbackSubmit(...)`.
- `packages/ui/src/feedback/FeedbackSubmitForm.tsx` Supported from `initialDraft.screenshots` Initializes the amplification area.

## Design

### Entry behaviour

`WorkspaceHelpMenuButton` For the issue-reporting menu entry read the step-by-step:

1. User clicks on the menu entry.
2. UI call security intercepts, helper.
3. Helper Call `platform.captureWindowScreenshot?.()`.
4. Helper converts a successful result to `FeedbackAttachmentDraft[]`; Incapacity, return `null` , or return empty arrays when you throw a mistake.
5. UI Call `openFeedbackSubmit({ type: "bug", module: "other", severity: "P2-middle", includeLogs: true, screenshots })`.

Interception call occurred `openFeedbackSubmit` , therefore Electron intercepts the current task window, which does not contain feedback bullet windows.

### Helper Boundary

Add a small UI helper, for example `packages/ui/src/feedback/feedbackScreenshotDraft.ts`:

```ts
import type { IPlatformService } from "@pixcode/shared";
import type { FeedbackAttachmentDraft } from "@/feedback/feedbackStore.js";

export async function captureFeedbackScreenshotDraft(
  platform: Pick<IPlatformService, "captureWindowScreenshot">,
): Promise<FeedbackAttachmentDraft[]> {
  const screenshot = await platform.captureWindowScreenshot?.().catch(() => null);
  return screenshot ? [screenshot] : [];
}
```

This helper only handles UI draft assembly, does not log, does not play toast, does not try again. The failure of the screenshot is usually not a mainstream error in the submission of feedback by the user, and the silent downgrading ensures that the feedback window remains open.

### Compatibility

- Desktopend: Reuse already IPC Capability of screenshots.
- Webend: `captureWindowScreenshot` Could not exist or return `null` The feedback bullet window is still open.
- Telephone remote control: does not add independent runtime, host or remote control; Only current UI portal to read platform options, maintain replayable/continuous The chain boundary remains unchanged.
- Theme and internationalization: no new visible texts, no change in style; The feedback window continues to use existing components and i18n scripts.

## Test

- Yes. `captureFeedbackScreenshotDraft` Add cell test:
  - Return containing one when the screenshot is successful `FeedbackAttachmentDraft` is the array.
  - `captureWindowScreenshot` Back `null` returns an empty array.
  - `captureWindowScreenshot` Returns an empty array when you throw it wrong.
- Yes. `WorkspaceHelpMenuButton` Add or update component tests:
  - Click on Problem, wait for the screenshot Promise, then call feedback story `openSubmit`, draft contains a screenshot.
  - Call if screenshot failed `openSubmit`, draft `screenshots` is an empty array.
- Full mechanical verification:
  - `pnpm typecheck`
  - `pnpm lint`

## Risks and points of return

- If the screenshot Promise slows, the feedback window will be delayed and opened. The current screenshot is captured by local windows and is expected to take short time; Follow-up needs could be optimized by opening first the bullet window and showing the image on board, but that would expand the impact side of the feedback form.
- If the Electron screenshot fails, the user can still submit text and logs and the behaviour downgrade is acceptable.
- This change does not touch the feed upload link, so it does not change the file format, size limits and 6 caps for uploading the screenshot.
