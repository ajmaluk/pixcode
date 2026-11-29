# Layout expenses for the left-side bar switch

## Scope and constraints

Optimizes the spread and closing of the left navigation and right side Side Pane of the workspace. Accesses, label attribution, width memory, keyboard operation and content life cycle will follow the existing contract. Cell phones continue to use drawers. Bottom terminal reuses the same size to control hook to include return.

Left and right columns must be kept at 200 ms. ease-out Expand, close animated: left flex-grow + opacity. The main session area changes continuously with the sidebar size, and cannot be replaced by instantaneous size switching, transparency only, or tailoring to show."Systems in hand" strategy for 2026-11-02 withdrawn; Interactive equivalence is a prerequisite for performance optimization.

The right size transition is only enabled when a visible switch is activated and the temporary style is cleaned after the animation is finished or cancelled; Numerical windows that drag and do not trigger the automatic recovery policy resize do not use size animation; The existing automatic closing of windows that are too narrow to trigger is still a switch and does not change the original policy. Keeps the width of the right content during the switch and avoids the frame-by-frame compression and line break before it fades out of Tabs / Browner / Terminal. The temporary width belongs only to the animation stage, does not copy the switch business state and does not need to be completed over time. Quick reverse follows the size of the current plug and final state is based on the last switch.

Retains the existing optimizations of the item tree memo, the stable echo and the title bar, which are not related to the sidebar switch. Before greeting continues to be valid and cannot be restored RAF React character state link.(b) Direct reduction of animation in the system; Full view content positioning, cell phone drawers transform / stack layout and Browner screenshot screens are not affected by temporary width.

```text
Button/shortcut key/tool ​​open → useAppPanels (existing switch owner)
                              ↓
                Shell submission target size and display
                   ├─ Left: width + opacity transition 200ms
                   ├─ Right: Panel size + opacity transition 200ms
                   │ └─ Animation completed/cancelled → Release temporary content width
                   └─ Mobile phone: existing drawer transform
Input box: ResizeObserver → Adapt font size before drawing (retain original anti-shake repair)
```

Panel The order is still to be executed after the registration of the bank; Cancels the old frame loop and fast reverses are based on the last switch. The first visible mount cannot overwrite the saved width. Collapse and open does not allow existing labels or terminals to be rebuilt.

The layout returns to the condition that the draft projection is ready.(a) The scope backfilling, when the cold start preheating has not been completed, synchronizes with the panel preferences as an independent state path and does not count as the current performance overlay; Test should wait. `data-session-lifecycle=ready` and the non-empty projection serial number, which does not replace the initialized signal with a fixed delay.

## Repetitive acceptances

### Rich Session (Full Session)STF05–07)

The Markdown table follows the currently available width directly during the sidebar ' s continuous dimension animation, and cannot start a further dimension transition to the target width of each frame. Keeps the original size animation when the user initiates and withdraws the table scroll area. Tables have the same ability to scroll horizontally, borrow left and right, sticky scrollbars, copy, download and preview. Size notifications are combined, and size changes cannot unconditionally lead to re-rendering of the toolbar.

Timelines remain responsible for virtual line heights and rolling anchor points. Maintaining the semantics of bottom following, user off-site reading and searching for location cannot increase frame ratio by freezing the text, closing the line or delaying it to the end of the animation. Synchronization is used only for the necessary high level of submission barriers and cannot be directly removed from the existing anti-vulnerability barrier.

Achieving restraint: the general table by CSS Percentage follows Africa; The enhanced mode retains the borrow geometry calculation. Only the table mode buttons enable temporary size transitions, either by real animation or by canceling clean-up; The transition is terminated by changes in outer dimensions, lateral debits and unloading. The geometry of the scrollbar thumb only updates the corresponding nodes, and the toolbar changes only with the mode, language and operation. Re-use the same group for size measurements root/frame/viewport/table Observer, avoid repetition of notifications.

```text
Sidebar size per frame → the table follows the current width → the same group of observers update the scroll range and shadow
            → Timeline height measurement → Compare the latest submitted row height, coordinates, and total height
                          ├─ Differences: Submit geometry synchronously → Correct according to existing rolling attribution
                          └─ No difference: no need for synchronous React commits
Table mode button → temporary 200ms size animation → done/cancel/external resize → clean
```

Benchmarks for comparison must have been submitted DOM Geometry; Virtual list caches may change ahead of schedule, and the submission barrier before the drawing cannot be removed from the cache. The current reading position logic holds the scrolling rights when the user is out of the bottom.

| ID    | Setup / Action                                                                                                              | Assertions                                                                                                                                                                                                                                                         |
| ----- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| STF05 | Open long sessions with at least 7 tables from a persistent quarantine copy, expand/ close the left/ right sidebars         | (b) Existence of animations of the original size; Tables follow sizes without stacking and catching up;(a) The final dimension is correct;(a) The text and table examples are retained; Record frame spacing, main line long tasks and style/layout Time-consuming |
| STF06 | (b) Following/defeating reading at the bottom of the same session, fast reverse switches, drags; Tables initiated/recovered | (a) Following and reading in the correct position;(b) The final state of the reverse operation is correct; The table itself is still active for animation, scroll range and scrollbar                                                                              |
| STF07 | Production construction, same session copies, windows, themes and operations, A/B At least 5 rotations                      | Data sources and buildability; Recording of the number of errors per round and actual tables; Number and scope of reports; Do not record expenses as productive energy                                                                                             |

Official entrance:`packages/desktop/test/e2e/ui-shell/navigation/sidebar-rich-content-performance.test.ts`.(a) The default certainty content package is returned only; True performance contrasts require visible local only-read-exported session copies. The original text is not available, and the evidence is only for summary Hash, number of messages/forms and indicators. Original session does not participate in writing. STF01–04, DGJ01–03, table layout/enhanced scroll and timeline resize to use examples to protect existing interactions.2026-11-10 has been manually reviewed and corrected; Two rounds of fixed clips are officially released.[RETURNING LIST](../testing/e2e-business-scenarios.md#2026-11-10-manual-review-and-correction), the pass record of the old plain-text load cannot be followed, nor can the results of the fixed binder be compared as true performance.

The following example is used as accepted and the official entrance is `packages/desktop/test/e2e/ui-shell/navigation/sidebar-toggle-performance.test.ts`.

| ID    | Setup / Action                                                                                                                    | Assertions                                                                                                                                                                                                   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| STF01 | Empty draft, left spread/take-out, open right for the first time, and switch when both the right and the left exist               | 2 ms of continuous middle width for extension and collection ease-out (b) After reaching the target; Original DOM Reservations                                                                               |
| STF02 | There are terminals on the right / Browner; Recovery/restoration; Full view on the left side of the switch; Fast Reverse Switches | Original tab id retained;(b) The content does not compress during the transition period;(a) Restoration of width; Quick reverse remains continuous and is based on the last operation                        |
| STF03 | Attach 800 line composite text loads to the real shell session frame, and switch to the right and right sidebars                  | The same load record frame spacing, change in width, CDP layout/style Number and time-consuming; Do not treat synthetic loads as real long sessions                                                          |
| STF04 | 1400 px light Chinese, 1000 px dark English; Drag, full view and mobile drawer return                                             | A window that drags and/or does not cross the automatic closing threshold resize does not generate a size transition; Full view, mobile phone maintenance behaviour; Reduce direct contraction of animations |

Performance sampling in production of renderer quarantine, Electron. E2E Internal implementation; STF01–04 Fixed 500 ms window, STF05–07 Fixed 1000 ms window. Sampling data are used for comparison with equipment;(a) A definitive assertion to examine the existence, direction, duration, final dimensions and life cycle clean-up of animations; Intermediate width shall not be prohibited as a condition for adoption. The frame rate does not have a hard threshold that depends on the machine ' s speed. Initial buildable `PIXCODE_SIDEBAR_PERF_RECORD_ONLY=1` Taking negative contrasts cannot be recorded as a regression pass. Platforms, loads and unvalidated ranges with running evidence records.

## Comparison of content-rich production construction (2026-11-05)

A with `75e035372d037cb15cbe82c9e2d719ad90610392`; B Achieved for this time.macOS Arm64 / Apple M1 Max, Electron 44.7.0 / Chromium 152, Production Enderer (enabled) E2E Steve Bridge, not enabled DEV/react-scan1400 x 900, light Chinese. Use both versions of the same dependent installation with CLI A product, A1/B1…A5/B5 Run alternately, each time the quarantine application is restarted. Switch right-bar round preheating, then perform six actions, each sample 1000 ms; The main indicator below is 6 sample windows CDP `TaskDuration` Total, not the waiting time to open the panel. No trace recorded to avoid comparison of expenditures for profiller.

Real sessions are only read and exported, 12 message, 22 part, import quarantine before startup HOME, seven tables shown by the actual history of loading links. Copy SHA-256:`5514ee90bfb5820e6412990fe5848bb65a57333d6fe5aa21d2896a2d259cbe32`. Original body is not in the library.10 The source summaries were consistent, the actual tables were 7 and the exit codes were 0; A uses record-only, only skips the assertion that the extra table has been converted to 0 and is not recorded as a restoration return pass.

| Total indicators per round             | A Medium (range)      | B Median (range)   |
| -------------------------------------- | --------------------- | ------------------ |
| Main Thread Job / ms                   | 1220.6(1126.3–1267.9) | 947.7(928.6–972.3) |
| Style Calculating / ms                 | 234.2(201.9–242.8)    | 189.0(184.5–191.8) |
| Layout / ms                            | 103.9(102.2–112.1)    | 106.1(102.9–112.8) |
| Layout Number                          | 239.0(237.0–242.0)    | 475.0(470.0–484.0) |
| Number of extra table size transitions | 735.0(728.0–735.0)    | 0.0(0.0–0.0)       |

**22.4 per cent** and group by group 15.9 per cent-26.8 per cent; Style calculation decreased by **19.3%**. The total length of Layout is almost flat, the number of times has increased and it cannot be claimed that the number of re-alignments has decreased. Frame spacing of 30 action samples P95 Both editions of the median version are 17.5 ms and none of the long missions of thorium 50 ms have been observed; There is no proof this time. FPS Raise. All optimized samples still have 200 ms of size animations and multiple continuous middle widths, extra table catching transition to 0, text DOM Follow the bottom to keep. The machine is running on other tasks at the same time and at 1 minute of start-up is 13.10-62.71; Keep all the rotations and keep the machines or other loads alone. SLA.

| Action Sample Window Main Thread Job / ms | A Medium (range)   | B Median (range)   |
| ----------------------------------------- | ------------------ | ------------------ |
| Close left.                               | 185.5(167.8–202.7) | 143.8(120.7–144.9) |
| Expand Left                               | 142.1(135.9–152.8) | 110.8(106.6–130.9) |
| Expand Right                              | 239.7(223.5–244.2) | 181.1(163.1–192.7) |
| Close left when right opens               | 223.9(190.2–225.5) | 164.7(163.0–176.6) |
| Expand left when right opens              | 238.6(227.6–259.7) | 177.2(167.3–191.6) |
| Put it on the right.                      | 188.0(177.4–207.8) | 164.3(158.5–181.5) |

It's all in evidence. `packages/desktop/.e2e-artifacts/`; Summarized as `sidebar-rich-comparison-20261105/comparison.json`, with the build file Hash, round load and comparison script.

| Round | A artifact                                              | B artifact                                              |
| ----- | ------------------------------------------------------- | ------------------------------------------------------- |
| 1     | `desktop-e2e-20261105121855479-p57363-edcfd6c59a473e41` | `desktop-e2e-20261105121953293-p67974-bba0c07b76bc16e7` |
| 2     | `desktop-e2e-20261105122048391-p71409-016810cd86b783f8` | `desktop-e2e-20261105122200785-p74901-46a13ae7888961cc` |
| 3     | `desktop-e2e-20261105122251566-p77026-5bb129295c2dcae6` | `desktop-e2e-20261105122343445-p79684-94eec52c5284f325` |
| 4     | `desktop-e2e-20261105122432219-p81212-f2e99f7980b7c4c2` | `desktop-e2e-20261105122519542-p82107-c459186a94b24e34` |
| 5     | `desktop-e2e-20261105122603675-p87339-1db06401a3af068a` | `desktop-e2e-20261105122650569-p89255-2a9f7ff6ad38bbb9` |

Negative control `desktop-e2e-20261105120334720-p121-17eec9618444a855` Rejected by the new assertion on the original construction: The first action saw an additional table size transition of 133 with an expectation of 0.5 The bottom of Round B is followed, read from the bottom, and fast reverses are passed; The rest of the tables, input boxes, labels, drag, full view and share components returned to view [Overwrite Matrix](../testing/side-pane-tabs-e2e-coverage-matrix.md). Unverified native Windows/Linux, remote control of mobile phones, distribution of installation packages and larger form loads.

Use default replay for official entry; Real versus extra. `PIXCODE_SIDEBAR_HISTORY_SNAPSHOT`, the value is a local session copy JSON path, when not available, using a composite package and without taking into account real performance results. A/B It's through. `VITE_PIXCODE_E2E_STORE_BRIDGE=1 pnpm --filter @pixcode/desktop build:no-runtime-assets` Build, run in turn the same `sidebar-rich-content-performance.test.ts`; A uses `PIXCODE_SIDEBAR_PERF_RECORD_ONLY=1`B, off that switch.

## Historical running evidence (2026-11-02, instantaneous strategy withdrawn)

The following performances are taken from the original development baseline; Only this performance submission is transplanted when you are published to status and does not include other submissions such as the sidebar hover preview of the original branch. Stagging baseline validation is also recorded in the overlay matrix.

macOS Electron, production of renderer, 1400 x 900, light Chinese, real shell 800 lines of synthetic text. Sampling 500 ms per action, running once each; The following table shows the layout of the equipment and cannot be converted to a real long session. FPS Raise.

| Actions                      | Number of Layout / Total time taken before modification | Modified Layout Number / Total Time |
| ---------------------------- | ------------------------------------------------------- | ----------------------------------- |
| Close left.                  | 20 / 34.76ms                                            | 2 / 2.26ms                          |
| Expand Left                  | 19 / 36.51ms                                            | 2 / 3.63ms                          |
| Expand Right                 | 17 / 39.01ms                                            | 4 / 12.09ms                         |
| Put it on the right.         | 16 / 49.02ms                                            | 2 / 7.98ms                          |
| Close left when right opens  | 20 / 50.06ms                                            | 2 / 5.14ms                          |
| Expand left when right opens | 20 / 50.75ms                                            | 2 / 4.67ms                          |

The first single action is usually a change in width of 11-13 times, and the above scenario is revised to 0-1 times. Frame Interval P95 Both editions are mainly located around 17 ms; This machine has not proven a doubling of the frame rate. These data are derived from price differential interactions after the removal of size animations and cannot be used as performance benefits to preserve the original experience;2026-11-05 is no longer the object of acceptance and inspection.

List of evidence in `packages/desktop/.e2e-artifacts/`:

- Before the change:`desktop-e2e-20261102095234418-p23517-e3244b0addb1d0a2`, record-only Negative.
- With modifications:`desktop-e2e-20261102100025431-p47950-a12eb481c8c926f6`40 action samples;`sidebar-performance.json`,`comparison.json` And a bi-themed cut-off.
- The full view adds the assertion that the left column of the switch is still floating:`desktop-e2e-20261102100814725-p55068-e2a6d5cff04952ce`Pass.
- Final performance and label/drive return:`desktop-e2e-20261102101504827-p66493-20a5aa6a24a39b0b`, performance candidate pass (40 samples with bottom terminals restored), labels/drives 10 pass, and 1 Windows condition skips; Full View Final `desktop-e2e-20261102102024512-p79752-961de5b73403c715`7/7 adopted.
- 1200px light in English / 390px shared side pane browser accepted; Logs and screenshots saved in modified directories `mobile-browser/`. Cellular routing uses service kits that do not represent a remote control of the real device.

Unverified native Windows/LinuxThe first time that a real cell phone is remotely controlled, a real streaming session, and a frame rate for the first analysis of heavy content such as Office. These historical results do not cover post-recovered size animations and do not mean that the initialization costs of the tools themselves have been eliminated. Interactive regression status [Overwrite Matrix](../testing/side-pane-tabs-e2e-coverage-matrix.md) Yes.
