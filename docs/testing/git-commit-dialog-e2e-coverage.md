# Git Commit Dialog E2E Coverage

Update: 2026-07-07

## Feature Summary

The current round requires that the top Git writing operation be constricted to the main portal "present or push" and that the submission window be converted to a compact, keyboard-priored manual delivery process: Auto-generated submission information is only required to fill the input box, submit/ submit and send / push to be manually triggered by the user at the bottom of the Comand action area.

## UI Operation Inventory

| ID    | UI Operations                                       | Expected behaviour                                                                                           | Evidence level           |
| ----- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------ |
| GCD01 | Click on the top Git "Submit or Send" main button   | dirty warehouse opens the window for submission; The button does not show three drops on the right.          | DOM / dialog             |
| GCD02 | Open the submission window.                         | Show standard overlay; The window width is tight. `max-w-md`; Top Show Current Branches and `+/-` Statistics | DOM / layout             |
| GCD03 | Loading window contents complete.                   | Auto-focus submission information input box                                                                  | activeElement            |
| GCD04 | Click on top current branch                         | Expands the list of truncable branches; Submit a bullet window without displaying a branch fouter operation  | DOM / branch list        |
| GCD05 | Manually enter submission information               | Input box to keep focus and input content                                                                    | DOM value                |
| GCD06 | Click on the bottom right Spakles Generation button | Only generate and fill in submission information, not automatically                                          | service / DOM value      |
| GCD07 | Toggle "include unsustainable changes "             | Checkbox uses shadowcn style; Switches affect document count and follow-up stage/commit scope                | DOM / service payload    |
| GCD08 | ArrowDown / ArrowUp when FocusInput Box             | The Next Command selected action toggle between "Submit / Submit / Send"                                     | DOM selected state       |
| GCD09 | ArrowDown / ArrowUp while focus bottom Command      | Toggle the selected action equally; Show only selected shortcuts without matching                            | DOM selected state       |
| GCD10 | Press main shortcut + Enter                         | macOS Use Command+Enter, Windows/Linux Use Ctrl+Enter to trigger the current selected action                 | keyboard / service call  |
| GCD11 | Select "Submit "                                    | (b) Must be submitted manually; If entered by Mr. Blank as Conventional Committee message                    | service call / git state |
| GCD12 | Select "Submit and Send"                            | Push Current Branch immediately after successful submission                                                  | service call / git state |
| GCD13 | clean and ahead repository click the main button    | Main buttons turn to the delivery path, open the delivery window.                                            | DOM / service call       |

## Pruning Decisions

| Candidate                                       | Decision | Reason                                                                                                                                                        |
| ----------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GCD01/GCD02/GCD03/GCD04/GCD05/GCD07/GCD08/GCD09 | accepted | Pure UI / Local Git status stable tectonic, no provider request or remote remote                                                                              |
| GCD06                                           | planned  | Yes. case-local I don't know, provider replay or human capture; UI case                                                                                       |
| GCD10                                           | planned  | The platform shortcut map and action trigger need to be validated; It's a good thing to do alone. no-push I'm sorry, I'm sorry, but I'm sorry, but I'm sorry. |
| GCD11                                           | planned  | Change the history of Git and construct separately                                                                                                            |
| GCD12/GCD13                                     | planned  | Yes. remote/upstream fixture, cannot mix with submission of bullet window base UI                                                                             |

## E2E Case Plan

| Case          | Path                                                                     | Status  | Setup                                                                                                                    | Action                                                                                                                                     | Assert                                                                                                                            |
| ------------- | ------------------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| GCD-UI-01     | `packages/desktop/test/e2e/git/commit/git-commit-dialog-ui-flow.test.ts` | formal  | WDIO Initialize the default workspace to Git repo before startup, including staged, unstaged and the second local branch | Open the submission window, enter the submission information, switch checkbox, switch the arrow key to Comand, expand the list of branches | Blast Window Overlay exists, input box automatically focused, button / checkbox / Command / Branch list states match expectations |
| GCD-GEN-01    | To be determined                                                         | planned | case-local provider replay + dirty repo                                                                                  | Click Sparkles Generation                                                                                                                  | Enter box to complete committee message, not trigger                                                                              |
| GCD-COMMIT-01 | To be determined                                                         | planned | disposable repo + no remote                                                                                              | Manually enter message, Cmd/Ctrl+Enter Trigger "Submit"                                                                                    | Git history adds a new part; Only stage current scope file                                                                        |
| GCD-PUSH-01   | To be determined                                                         | planned | disposable bare remote + ahead branch                                                                                    | clean ahead click the main button                                                                                                          | Open the delivery window and execute push / set-upstream                                                                          |

## Handoff Notes

- `e2e:promote` dry-run Confirmed current script only supported `conversation-session`, Git domain moves manually to the official case root this time according to the same positive rule; Follow-up expands the promote tool `git` domain.
- Current `e2e:fixture:check` Support only `conversation-session` (a) Official catalogue; `GCD-UI-01` Without relying on provider fixture, authenticate to WDIO The single spec is the reference.
- `GCD-UI-01` The stabilization contract is... `providerRequestPolicy=none`, do not click to generate, submit or send.
- Subsequent Generate / Submit / Send Case needs to be broken case-local fixture, avoid contamination of model requests, Git historical side effects and remote push.

## Rounded displacement of bullet windows (2026-09-04)

Basis [DESIGN.md The round-angle rules of the bullet window.](../../DESIGN.md#dialogs) Normal Dialog shell uniform `2xl` Clean-up operations `xl` / `3xl` Coverage; Preview of chat attachments, preview of feedback screenshots, CUA Screenshot Preview Visible Reservations `xl`. This time, the inner packagings and controls of the bullet windows are not adjusted.

GCD-UI-01 Add the assertion that round angle 16px is to be calculated by submitting a bullet window. Sharing defaults, business cover and three preview exceptions are covered by a single test. Desktop and mobile phones reuse the same components, without process, status synchronization or semantic change; Independent visual validation across platforms and mobile phones requires separate recording.

### This validation results

- Adding a rounded test failed before changing; Modified individual check passed (34 items on the first round, 18 items on the test group after adding the chat area search branch).
- `pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm lint` Adopted; Lint is 41 warned, 0 errors.
- macOS Electron GCD-UI-01 1/1 Adopts, including the calculation of the rounded 16px assertion; Run ID:`desktop-e2e-20260904080854303-p50838-b01f152a8e3d50f0`.
- Three types of preview reserved xl entry is validated by single test, without running previews of UI; Mobile phones, Windows, Linux have not yet been independently visualized.
