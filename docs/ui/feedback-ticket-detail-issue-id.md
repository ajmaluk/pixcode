# My feedback details are displayed.

## Background

Users need to send the issue number of the issue of question/my feedback to R & D, product or customer location after opening a single piece of feedback. The current details page shows only the title, status, submission time and processing progress, and the user cannot see or copy the number directly.

## Objective

- The numbering of the current feedback is displayed at the top of the "My Feedback" detailed page.
- The numbering side provides a copy button, click to copy a pure numbering value, which allows you to paste to a chat, document or backstage search box.
- Interactively keep desktop and cell phones aligned and do not rely on desktop-specific API.

## Design

- \_Other Organiser `FeedbackTicketDetail.id`, no new feedback service agreement field is added.
- Show File as `Issue #<id>`; of which `<id>` Use a wide font equivalent to avoid long numbering difficulties.
- Copy button in the same line number, use `Button` It's... `ghost` + `icon-sm` Dimensions and `CopyIcon`, matching `DESIGN.md` Requirements for compact tool buttons.
- Copy only contains `<id>`, do not contain `Issue #` Prefix.
- Short-term switching of the access tab to " Duplicable" for copying a successful button; By copying failed `packages/ui/src/logger.ts` Record Warn, not called directly `console` or `window.pixcode`.

## Compatibility

- Browser clipboard `navigator.clipboard.writeText` The desktop, Electron, Web, and the remote control. API.
- Clipboard is not available or write failed without blocking the rendering of the details page, but only records the diagnostic log.
- This change does not involve `clientMode`,`deliveryKind`@taskrealtime, snapshot, queue or remote-controlled restoration links.

## Authentication

- Single-covered details page rendering numbering and copying button labels.
- Run `pnpm typecheck`.
- Run `pnpm lint`.
