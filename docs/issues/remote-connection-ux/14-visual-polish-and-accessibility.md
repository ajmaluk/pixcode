# 14 — Visual grinding and accessibility

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:**

- [11 — Rewrite to connect middle screens and selected directory screens](./11-connecting-and-directory-screens.md)
- [12 — Sidebar, Session Head and Menu](./12-sidebar-header-and-menus.md)
- [13 – Setup of page device cards, uncompleted connections and updates](./13-settings-device-cards-and-updates.md)

** Conduct to be delivered:**

Once the main interface has been re-engineered, a single end to the remote UI will be made, covering dark themes, design specifications, text details, keyboards and screen readings, ensuring that these users can use them easily.

- ** Dark theme contrast**: state labels, sidebars and setting of navigation text and background contrasts are sufficient and visible.
- ** Design code violation clean-up**:
  - (a) a symbol other than a word;
  - Hard-coding colours and any value colours;
  - Icon sizes and round corners that are not within the norm.
- ** Text details**
  - Enter a uniform font for box placeholders;
  - The description is not cut off;
  - There is not only one word left at the end of the paragraph in Chinese.
- ** Keyboard operation**:
  - All operations of guides, sidebar lines and settings can be done with keyboards only;
  - The focus is right.
- **Read screen**:
  - Select the control to read the selected state;
  - The label is correctly associated with the corresponding control;
  - Connectivity is readable;
  - dialogue box has been localized.
- **Other details**:
  - Password box to switch display and hide;
  - Private key selection button to file icon;
  - Keeps the device tag for previews when the item drags and drags.

The "Design Systems" section of the corresponding parent specification, and the remaining low priority items in the list of deficiencies.

Scope:

- ** Old code clean-up**: no old equipment grouping codes and comment blocks were produced, and the list could be deleted by deleting the list according to the old main chain of the master specifications.

Acceptance and acceptance criteria:

- [x] ** Screenshot review**: all combinations covering light and dark themes, Chinese English, sidebar 264px and window 900px have been repaired for all contrast problems.
- [x] ** Automation testing**: Token Compliance Test and Semantic Surface Contrast Test for Extension of Remote UI, covering the interface of promissory notes and all passing.
- [x] ** Keyboard Walking**: The complete process of steering, sidebar line, setup card can be done only on keyboard and the result of walk-ins is recorded.
- [x] ** Screen-reading test**: Selected status, label association, accessable name for connection status are all covered by the test.
- [x] ** Pre-submission inspection**:`pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. E2E After all is adopted, be submitted locally.

## Comments

2026-09-29 Implementation and acceptance:

- Starting point `44ac7aeedd23924b4c4aa214117c5e92c22b353e` At the beginning, the work area was clean. Introduction of remote assistive text token, completion of tags, status descriptions, password invisibility, historical candidates and Docker list keyboard operations; (a) Drag and drag to retain the name of the device; Removes old equipment group components and auxiliary functions without a production reference, and maintains a stable identity and resolves the legacy arias.
- `pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm lint`,`pnpm architecture:check --changed` Pass. Lint is 65 active, zero error; Structure 0 support.
- 373 documents, 3892 items were individually measured. 372 documents adopted; After the remaining line test establishes that the visible short tabs are separated from the new screen description, all 10 direct runs are passed. No full-scale single measurements are running. This includes existing cell phones, Web layouts, remote control missions and relays to restore the relevant single measurements.
- (a) The start range selection is incomplete due to two unmodified static resources import (mp3/html?url) and the deletion of the old group header report; Enter the test it identifies, the new historical keyboard test and the sidebar partition test as a visible list. `pnpm test:unit:affected --files-manifest` Implementation. The old header and group function has passed unlimited dep: refs and the full-source reference check confirms that no production calls are made and the identity auxiliary function retains a return.
- Real. SSH E2E `conversation-session-remote-accessibility.test.ts` Through: installation of new targets, password invisibility, download switching, directory input, project return, details/more menus, setting cards to disconnect and connect, later selection, historical candidate backfilling and closing, all through keyboard; Also drag and drag the pointer to verify the device label. Test certificate injected by fixture.
- The screens have been reviewed: selection screens, forms, installation confirmation, table of contents, sidebar details, 8 cards each, 48 in total, covering shallow/deep/English x 1400,900 px; Each screenshot asserted the sidebar 264px. The contrast of 96 combinations and supporting text, type labels on the four themes of the state surface is 4.5:1 doorbar.
- This is evidence: `packages/desktop/.e2e-artifacts/rdux14-accessibility/`Ham `summary.json` Six. `*-matrix.jpg`, original, `drag-device.png`, test lists and inspection logs. Read screen pass DOM Accessible name/description/selection status test validation, not running original VoiceOver/NVDA; WSL/Docker Controls tested through components, live link. SSH.
- code-review Two-axis review: Standards no remaining findings; The historical keyboard and password omissions raised by Spec have been repaired and reviewed. Add E2E Stay manual-review/pending, has not yet been artificially modified or added to Docker CI.
