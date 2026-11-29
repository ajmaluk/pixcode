# Set page sidebar layout

Set the page to use desktop-based left-and-right column structure and consolidate to [DESIGN.md](../../DESIGN.md#color-palette) semantics of the text:

- Use of outer packagings `bg-background + border-border`, form an independent working area.
- Left Navigator Use `bg-sidebar`, the load return button, the group navigation and the description of the current grouping.
- The left navigation requires the width of the window: `lg` (b) Maintain 264 px text sidebars above, i.e. 256 px content width plus 8 px safety residuals; Less than `lg` , hides the visual text and exposes the header of the entry to the tooltip and avoids squeezing the right side of the window.
- Right content area maintained `bg-background`, the title is separated from the content of the settings, and the body width is condensed to the medium reading column.
- Sets how to use a single card `bg-card + border-border`, line dividing lines are used uniformly `border-border`.
- Interactive control preferences `bg-input / border-input-border / bg-hover / bg-selected`, avoids localization of a new neutral colour value on the page.
- Universal `Card` And the base class's synchronised. `bg-card + border-card-border + text-foreground`, avoids repetition of handwritten outline syntax for the page component.

## Set a blur search for items

Sets the top of the navigation to provide "search settings". The wide sidebar displays the search entry with text, and the narrow sidebar and narrow screen Web displays the search icon. Click to open the common search dialogue box, enter and show the settings name and the category to which they belong in real time, supporting the top-down, Enter, Escape and emptying.

- Scope: General, appearance, behaviour and tools, browsers, fixed set-up lines for computer control, memory and archive pages, and all currently visible categories. Resource management pages are entered by classification, models created by users, plugins, MCP(c) Dynamic resources, such as skills, shortcut binding, continue to be searched on pages; Do not index the configuration value, key or resource body. macOS Enables, for example, to access functionally enabled operations by corresponding categories without indexing the operation.
- Match: Current language with English name; Ignore case, blank and full-angle differences; Supports continuous clips, sequence characters, full Chinese spelling and spelling initials. The name takes precedence over the description text matching; The peer result retains the order of the original classification and setting. Do not add a new web request.
- The result will be the current platform entrance ban; Desktop exclusives, Windows Shell, trays and browser imports comply with existing conditions. Dynamic working stream reading of the same usable projection is not shown when loaded or old Host does not support it.
- Select the specific settings: Close the search, remove the original classification navigation, set the line-mounted scroll to the visible area and get focus, place the target in semantic terms, and automatically remove the highlight, keep the focus and scroll position in about 2 seconds. Position only, do not operate controls, and do not modify configuration values. Re-selecting the same item will reposition and start a new round of 2 seconds of highlight; The expiry of the old round does not clear the new highlight. General Class Navigation clears the highlight immediately.
- Select the classification results to follow the original navigation syntax. Search input does not change the current classification; No match displays localized empty state. Escape clears the non-empty query first, then closes the empty query dialogue box; The Escape is not processed during the input method combination. Reopen search from empty query.
- The search draft is only held by the search component; Target is held by SettingsPage. Fixed index references to existing translation key, line stable searchId. Non-showed partitions are not mounted in advance; Line consumption target when actually mounted, without delay, DOM Query or setup 2 status sync.

```text
Category configuration / platform conditions / current language → read-only search index ← search term (Search)
Select the result → SettingsPage original navigation + target
         → Target partition mount → SettingsRow matches stable id → Scroll/Focus/Highlight
                                                 → Remove only highlight after 2 seconds
Ordinary navigation → clear positioning target; set service and save callback unchanged
```

Impact Layer is `presentation` / `option-source`. Desktop and Web access and positioning; The narrow screen only changes the layout. No. `/remote` Adds a new settings portal. Set-up values are still attributed to the original service and the most recent classification is still attributed to the original navigation preferences. The search for specific resources, host, protocol and sustainability remain independent.

| Case | Preparation, operation and assertion                                                                                                                                                                                                                          | Status                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| SS01 | The Chinese interface search for the name clips, sequence characters, full spelling, initials, English case/full abbreviations and instructions for fixed settings; The results show that the category is not matched and hidden items do not appear.         | covered, pending review |
| SS02 | Searches do not change classification; Click/Enter to jump and focus on specific lines; Selecting again the same locator; (b) General navigation to clear the highlight; Quantification, Escape, empty and re-opening are correct; Configure Values No Change | covered, pending review |
| SS03 | Wide desktop, narrow desktop, 390px Web CSS Conditions, English and Chinese PixCode Light / Dark entry, search, results, location visible and no horizontal spill                                                                                             | covered, pending review |
| SS04 | (a) Remove high-profile but retain focus and position in approximately 2 seconds after positioning; Recount the same time again during the highlight period, and the old wheel must not clear the new highlight earlier                                       | covered, pending review |

Example:`packages/desktop/test/e2e/settings/general/settings-navigation-search.test.ts`. Real. Windows/Linux I'm gonna need a separate check on the cell phone. CSS The platform simulation is considered to be live. 2026-11-10 has been manually reviewed and corrected; I'll see you in two rounds.[RETURNING LIST](../testing/e2e-business-scenarios.md#2026-11-10-manual-review-and-correction), no new Docker/Three platforms to access.

Receiving and inspection records (2026-11-09): macOS Electron offline. SS01–SS03 Through (3/3), evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20261109081139737-p93950-33ccf68a27f3d9c9`. SS02 Searches for all fixed settings that are visible at the time, clicking on each item and checking the actual focus, highlight and visible position. SS03 Overwrite 1200px/ 600px desktop and 390px Web CSS Conditions, Chinese and English, PixCode Light / Dark, a total of 12 screenshots; No running Windows/Linux Original and live cell phones. The first collection mode operation stopped at beforee hook due to lack of model address and did not implement the product assertion; The above-mentioned passages were recorded from the visible offline playback mode.

Supplementary acceptances (2026-11-09): High-light expiry and re-hit SS04 Pass. SS01–SS04 Adopted in full (4/4). Operation evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261109082653997-p49461-25a16796e2a7ea40`. SS04 (b) To cross the old wheel cut-off point by real time to confirm that the new highlight is still in place; Confirms the focus and position after expiry. The scope of the platform is as above.

## Navigation Group

Sets the entrance to maintain the semantics of the original route, but breaks down into three visible groups by user assignment:

- Basic settings: General, interface, modeling, browser, computer control, remote equipment, keyboard shortcuts. Computer control and remote equipment will continue to maintain the visibility of existing platforms; Desktop-end remote devices follow computer controls.
- Agent Capability: individualization, behavior and tools, memory, sub-intellectual body, plugin, MCP Servers, skills, commands, hooks. Behavior and Tools are tailored to each other and are configured centrally. Agent An interactive, tool-based strategy and message presentation.
- Data and statistics: index library, use of statistics.

Grouping headings belong to the navigational structure and are not clickable entrances. (a) The wide sidebar displays localized titles; Less than `lg` Hides visual headings when you are constricted to 64px icon bar and maintains group boundaries with a weak dividing line. Each group uses a separate accessibility group name and the inner entrances continue to be filled with tooltip, `aria-current` And the original test id. The sidebar does not have a separate Onboarding (guided) entry: the migration wizard enters through the "relocation" button of the "data synchronized with statistics data" page, and the career guide enters from the "opening" page of the "general" page.

Grouping only affects the navigation visual and semantic structure of the desktop/ web shared settings page, without changing the setting partition id, recent access to partitions, apparent jump intention, content route or persistence. Cell phone. `/remote` No page entry is currently set, so no moving-end exclusive interaction is added; A narrow window only validates the response bar performance.

Current entry duties are as follows:

- General: to manage application settings such as language, interface mode, terminal, network, notification, update and data catalogue; No more language labels are shown under the heading.
- Behaviours and Tools `agentBehavior` Search, enhance and grep, interactive behaviour, automatic continuation of questions, automatic recommendation of plugins, dynamic workflow, complete retention model I/O, show the process of thinking, show the to-do; Additional language of reply (s)[Agent Reply Language](../i18n/agent-reply-language.md)).(a) Tool search and enhanced search group, with the language of response in the first line of the second group and a total of eight items of the second group; Terminal Shell remains in the regular terminal group. The dynamic workflow follows the original visibility condition, and the settings entry for the automated page jumps to this category.
- Models: Use Lucide `Package` icon.
- Plugin: Use Lucide `Blocks` icon, consistent with the default plugin icon in the settings page.
- MCP: Use Lucide `Server` icon.
- Code Preview: Manage code block themes, line numbers, automatic line breaks and fonts, and keep light / dark double previews.
- Model providers: management PixCode Agent Model suppliers, certificates and available models used.
- Skills: Management of project and user-level skills.
- MCP Servers: managing universal access PixCode Agent Use MCP Configure.
- Command: Manage Different Agent CLI It's... `.md` command file.
- Hooks: Manage mission life cycle hooks.
- Index: Manage workspace index related capabilities.
- Browser: Manages the Browner Use official plugin switch, the one-time import of Crome data and the inner browser data cleansing.
- Usage: View the application and programming mix.

The remaining hidden partition jumps in the historical window will return to the visible default partition, avoiding opening the blank settings page.

## Interrupt interlocking quarantine.

Sets the main interactive surface of the current window when the page is open. Bottom workspace to keep session subscriptions, drafts, terminals and layouts on board, but must also be marked as `aria-hidden` and `inert`; Use transparency and transparency only `pointer-events` The hidden is not enough, as the automatic focus of the permission card may still take the focus away from the set sheet.

```text
CLI pending interaction
  -> conversation snapshot continues to update
  -> workspace covered by the settings page (mounted + aria-hidden + inert)
       |-> Unfocused Permission / AskUserQuestion
       |-> does not receive keyboard or pointer interaction
       `->Task logo/system notification can still prompt

The user explicitly returns to the workspace or clicks on a task notification
  -> settings layer close
  -> workspace remove inert
  -> Display pending interactions in the bottom dock of the original task
```

| Current Surface | Backstage events                                | Expected results                                                                                                      |
| --------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Set Page        | Requests for general competence                 | (b) The setting of pages, table values and current focus remain unchanged; Request to remain in the original position |
| Set Page        | `AskUserQuestion`                               | (b) Use of the same prima facie separation rule as ordinary powers; Do not force the session back                     |
| Set Page        | Request completed or automatically terminated   | Updates only the tab projection in the background; Set Pages Do Not Switch                                            |
| workspace       | permission or question and answer still sending | Press the existing bottom cock interactive display and allow response                                                 |

The boundary only binds the renderer surface and focus ownership, without modification `pendingInteractions`, request countdown, permission response, mission notification, desktop `desktop-continuous` Or a cell phone. `web-remote-replayable` And the agreement and the semantics are restored. Cell phone. `/remote` Continues to interact with the existing moving end when there is no desktop setting overlay, and does not extrapolate new remote control behaviour from this case.

This adjustment changes only the UI structure and visual level, without changing the bottom setting, the mode of durability, and the set logic shared by desktop/ web.

## Conduct and tool classification acceptance SAB,2026-11-06)

This time only the display is moved. `SettingsPage` Continues to read settings and provide original savebacks, and plugins automatically recommend and dynamically work to reuse existing components without adding a copy of the settings or migration permanence key. The new classification supports recent access restoration and visible navigation; The same layout is used in China, the United Kingdom, Japan, the Republic of Korea and Russian.

```text
Setting navigation → Agent capabilities / Behavior and tools → Original control → Original save callback / Setting service
Settings service snapshot → SettingsPage / original settings component → current control value
```

| Case  | Receiving and Inspection                                                                                                                        | Status                                                                 |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| SAB01 | (b) Regular non-linguistic labels and removal items; The new classification is in Agent Within capabilities, 10 display conditions are followed | covered, pending review                                                |
| SAB02 | (a) Real drops after changes to controls from the new classification; Return value and classification after departure, restart and refresh      | covered, pending review                                                |
| SAB03 | 1200px desktop with 390px Web layout, deep theme, readable in Chinese and control not horizontal spills                                         | covered, pending review; Platform simulations don't match cell phones. |
| SAB04 | Language of reply: Return and loss of focus, Esc recovery, emptying of spaces, emptying of fields; Reopen and refresh and maintain              | Covered, 2026-11-11 manual review back                                 |

Respond to language (2026-11-Add) do not go to set-up service saveback: values are held by Main, set page by `platform.setReplyLanguage` Writing; Read still setup service screenshot (Main write back on broadcast) `settings-changed` Refresh. Web Remote Control does not have this platform approach to display this machine hint. SAB01 List of projects and activities SAB03 The layout screenshots are added to this line.

Automation:`packages/desktop/test/e2e/settings/agent/settings-agent-behavior.test.ts`(SAB01–SAB03) and `packages/desktop/test/e2e/settings/agent/settings-agent-behavior-reply-language.test.ts`(SAB04 This has been corrected. Tools exist to search, enhance search, automatically continue asking questions, dynamic workflows, auto-recommended plugins and synchronized migration of entry examples for interactive behaviour.

Current round SAB01–SAB03 Yes. macOS Electron passed (3/3). Evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20261106114045260-p41350-19f4f24cf5ed027c`. Includes Chinese, English, English PixCode Light / PixCode Dark, 1200px desktop and 390px Web CSS (a) Conditional simulation; No running Windows/Linux It's either original or mobile.

After adding the language of reply, macOS Electron's positive. SAB01–SAB03 Through (3/3), evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20261111-145343-999`; SAB04 Candidates for approval (1/1), evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20261111-145502-885`. SAB04 , and then click the `E2E_PROVIDER_HTTP_MODE=replay E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json`.2026-11-1-1 user confirm manual review and then correct SAB04: Usage only `common.json` Play back 1/1 with this example `desktop-e2e-20261111-150938-754`) Default Playback 1/1 (`desktop-e2e-20261111-151050-649`) Neither round has a model request. The same change was made in the Windows 4/4; There's no Linux or cell phone live. Web Browser Receiving and Inspection: Sets the page line to display its own tips, does not enter a box, does not read out under sub-theme 1200px and 390px.

Dynamic Work Flow Return DWG-08 / DWG-23 By (3/3) covering the automated page Workflow Settings up to the new classification, service-end default on/off, user over and restore default; Evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261106114258831-p51494-ba572ae4a4014861`. The rest of the existing sessions that migrate only the navigational portals are not fully reruned in the current round.
