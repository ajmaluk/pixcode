# My feedback returned button design

## Background

The feedback centre contains two views: "Proceeding feedback" and "My feedback". The current " My Feedback " page has a " New Feedback " button at the bottom right corner, to which you can turn back, but the pagehead section does not have a return button that meets the user ' s expectations. When the user enters "My Feedback" from the submission page, priority is given to finding a return entrance near the title.

## Objective

- Adds the return button to the left of the header on my Feedback page.
- Buttons are only available at the feedback center for the current tab `tickets` . Show it.
- Click on the Return button to cut back `submit` Tab, the " Submission of Feedback " page.
- returns the bullet window without closing, and the empty submission page is not clear.
- Keeps the current behaviour of the top right button and the bottom right button for " New Feedback ".
- Supporting Chinese and English aria-label, compatible desktop, Webend and cell phone Web screen layout.

## Non-target

- Do not recreate the tab status management of the feedback centre.
- Do not change the list of worksheets to load, refresh, copy ID, select highlight or submit process.
- No new feedback page navigation history stacks; Returns buttons are fixed to return to " submit feedback " from " my feedback ".

## Design

`packages/ui/src/feedback/FeedbackCenter.tsx` Continues to be a feedback centre for Dialog's tab control. Header internally tears the title area to the left title group and the right-hand closing button:

- ♪ When ♪ `tab === "tickets"` , render one before the title text `Button variant="ghost" size="icon-md"`.
- Use button icons `lucide-react` It's... `ArrowLeft`, corresponds to the existing icon system.
- Click on the button to execute `setTab("submit")`.
- aria-label \_Other Organiser
  - `feedback.center.backToSubmit`: Chinese "Return submission feedback", English "Back to submit feedback".
- Header, hold. `min-w-0`, the title continues. `truncate` to prevent overlap between the English long or narrow screen and the closed button.

The visual button is a low-emphasis ghost icon button, and the existing closed buttons form a clear layer: the left side returns to switch only to the page and the right side closes the exit window.

## Test

- Update `packages/ui/test/feedbackCenter.test.ts`:
  - Static rendering contains returns buttons when opening tickets tab aria-label,`feedback.center.ticketsTitle`, and keep the button off.
  - Submit tab returns the button without rendering it.
  - Confirm return button from source code or rendering assertion `setTab("submit")` to switch the path.
- Implementation:
  - `pnpm exec vitest run packages/ui/test/feedbackCenter.test.ts`
  - `pnpm typecheck`
  - `pnpm lint`

## Risks and compatibility

- This change only touches UI header and does not change service layers, feedback sheet interfaces or remote control status.
- The header and button on the small screen are in the same row, depending on flex+ `min-w-0` (b) Maintain compressability; The off button is still fixed on the right.
- If the user returns submit by "New Feedback" in the lower right corner, the behaviour remains the same.
