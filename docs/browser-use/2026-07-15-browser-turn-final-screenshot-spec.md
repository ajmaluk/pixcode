# Browser Use Turn-End Automatic Screenshot Specification

> Status: implemented, formal Desktop/mobile E2E pending.
> Date: 2026-07-15.
> Related: `docs/browser-use/2026-07-10-browser-use-spec.md`,
> `docs/conversation-session-case-catalog.md`,
> `docs/testing/conversation-session-e2e-coverage-matrix.md`.

## 1. Product Goals

If and only if this turn successfully called page-specific Browser APIs through Node REPL, after normal turn completion automatically capture
current active tabs as independent turn-tail image blocks. Whether this turn explicitly returned images through `nodeRepl.emitImage(...)`
does not affect turn-tail automatic screenshots; explicit images are tool results, automatic screenshots are page final states at turn end, different semantics.

Automatic screenshots are neither model outputs nor fed back into provider context. They are CLI/runtime-persisted conversation
display facts read identically by Desktop `desktop-continuous` and mobile `web-remote-replayable`.

## 2. Confirmed Boundaries

| Dimension                | Conclusion                                                                                                                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger source           | Only Browser APIs successfully executed in Node REPL with response meta associated with specific tabs                                                                                                                                  |
| Not counted triggers     | `agent.browsers.list()`, documentation, capability queries, failed calls                                                                                                                                                               |
| Existing explicit images | Do not skip automatic screenshots; explicit images remain in original tool results, turn tails still append current active tabs' final-state screenshots                                                                               |
| Tab selection            | At completion re-read browser tabs capturing only current `active=true` tabs; this `active` is main-provided effective active (including background fallback), not "UI currently visible"                                              |
| Turn terminal states     | Attempt only on normal completion; Stop, cancellation, failures skip                                                                                                                                                                   |
| Display position         | Same-turn content area last: after final assistant/Website preview cards and file diff summaries, before message action bars; do not reattach existing tool cards                                                                      |
| Display style            | Reuse Node REPL tool-result screenshot image rendering logic, sizes, left alignment, rounded corners, image-hugging borders, and large-image viewers                                                                                   |
| Failure policy           | Browsers closed, no live tabs in scopes, screenshot failures, or post-compression still over budget silently skip using service/runtime logger logs; scopes with live tabs do not take this row, effective active necessarily nonempty |
| Model context            | Automatic screenshots enter no message history/provider content and add no model tool calls                                                                                                                                            |

## 3. State and Timing

```text
Node REPL Browser API success
  -> turn-local marker { browserId, generation, tabId }
  -> subsequent models/tools continue running
  -> final assistant text persistence completes
  -> normal turn completion boundary
       ├─ No qualifying browser marker -> skip
       ├─ list tabs no active tab (no live tabs in scopes) -> skip + debug log
       └─ screenshot(active tab), unaffected by this turn's explicit emitImage
            ├─ failed / invalid -> skip + warn/debug log
            └─ success
                 -> over Node REPL display budgets first scale/transcode
                 -> post-compression still over budget -> skip + warn log
                 -> persist turn-tail screenshot fact
                 -> desktop continuous delta
                 -> TurnComplete
                 -> mobile replayable snapshot can restore same image blocks
  -> browser turnEnded cleanup
```

Screenshots must form persisted facts before `TurnComplete`, `turnEnded` cleanup still in main-turn completion/failure finally
execution. Cannot cleanup first then attempt screenshots, nor renderers temporarily call Browser APIs after seeing completed.

Persisted row order cannot directly serve as completed-state UI final layout order. Website preview cards derive from final assistant
bodies, file diff summaries aggregate from turn headers; renderers must place automatic screenshots after those same-turn contents:

```text
final assistant text
  -> Website / file preview cards
  -> per-turn file diff summary
  -> browser turn-end screenshot
  -> copy / feedback / fork / retry / timestamp actions
```

That reordering acts only on `source=browser_turn_end` display rows; ordinary tool-result images and
`turnTailBoundary` markers retain existing positions without global reordering by UI type.

## 4. Layering and Multi-End Constraints

- Browser API usage detection and final screenshots are CLI/runtime responsibilities; Desktop main and relay own no turn states.
- Browser execute continues existing `BrowserControlPort` and shared-host attachment without adding mobile Agents/runtimes.
- Remote workspaces continue existing request `workspaceIdentity`, `remoteSessionId`, `clientMode`; must not associate only by
  `workspacePath`.
- Desktop continuous directly receives new turn-tail facts; mobile replayable through same CLI event log/projection
  delta, gap, or snapshot restores without spreading replayable splicing rules to Desktop links.
- Automatic screenshots belong only to Browser-API-initiating sessions/turns; cross-session active UI switching changes no ownership.

## 5. Data and Security Budgets

- Images accept only strict `image/*` MIME and legal base64 reusing `node_repl_images` count and single-image budgets; original screenshots
  over single-image budgets must first scale/transcode through existing `ImageProcessorPort` before constructing display facts without directly relaxing persistence budgets.
- Browser screenshot sources are PNG. Source sizes and byte budgets both satisfied retain directly; sources only byte-over-budget may attempt one
  original-size optimized PNG. That candidate still unsatisfying budgets, compression states must unidirectionally enter JPEG: first at `maxDimension`-constrained
  maximum available sizes try quality `80 / 60 / 40 / 20`, then scale stepwise `75% / 50% / 25%` repeating JPEG
  quality, finally existing low-quality small-size JPEG fallback. After entering JPEG branches do not attempt quantized PNG or scaled
  PNG, avoiding returning low-resolution PNG when larger JPEG can satisfy budgets.
- Display data uses strict schemas; unknown/corrupt payloads fail closed without fallback displaying `[Attached image/png: MCP image]`.
- Logs record no image base64, page bodies, or complete URL query/hash; high-frequency call markers use `debug`, single automatic screenshot failures use
  `warn`, normal skips use `debug`.
- fork/compact/cold resume copy or restore only persisted turn-tail facts without re-screenshotting.

Compression candidate state machines:

```text
PNG source
  ├─ Original PNG satisfies size and byte budgets -> original PNG
  ├─ Original-size optimized PNG satisfies budgets     -> optimized PNG
  └─ Original-size optimized PNG still over budget
       -> JPEG-only
            ├─ Maximum available size × quality 80 / 60 / 40 / 20
            ├─ 75% × quality 80 / 60 / 40 / 20
            ├─ 50% × quality 80 / 60 / 40 / 20
            ├─ 25% × quality 80 / 60 / 40 / 20
            └─ aggressive JPEG fallback
```

Representative combinations prune by invariants without full permutations with tabs, turns, client modes:

| Case    | Setup                                                     | Action            | Assertion                                                                          | Evidence              |
| ------- | --------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------- | --------------------- |
| BTA-C01 | PNG originals satisfy size and byte budgets               | `prepareForModel` | Bytes, MIME, dimensions unchanged, strategy=`original`                             | adapter unit          |
| BTA-C02 | PNG originals over budget, original-size JPEG satisfiable | `prepareForModel` | Output `image/jpeg`, width/height unchanged, return no scaled PNG                  | adapter unit          |
| BTA-C03 | PNG originals and original-size JPEG both over budget     | `prepareForModel` | Subsequent candidates remain `image/jpeg`, scaling by existing ratios into budgets | adapter unit          |
| BTA-C04 | JPEG, GIF, WebP inputs                                    | `prepareForModel` | Reuse existing format entries and failure contracts                                | existing adapter unit |

## 6. Acceptance

1. Browser API success + normal end: after same-turn Website/file previews and file diff summaries, before message action bars, one active tab screenshot appears.
2. This turn explicit `emitImage`: tool results retain explicit images, after final answers still independently append active tab automatic screenshots.
3. Documentation only, browser discovery, capability, or failed calls: append no screenshots.
4. Stop/cancellation/failures, no live tabs in scopes, screenshot failures: conversation terminal states unaffected without blank placeholders.
5. After refresh, cold recovery, and mobile replayable snapshots, screenshots remain same turn tails appearing once.
6. Screenshots reuse existing Node REPL image styles: left aligned, borders hugging actual images, Desktop and mobile narrow screens no horizontal overflow.
7. Same sessions consecutive multi-turn Browser API calls each independently detect, screenshot, persist; previous turns' screenshots or cleanup
   must not suppress next turns. Complex pages original PNG over display budgets must still display normally after compression.
8. After original-size optimized PNG over budget, subsequent persisted candidates only JPEG; if original-size JPEG satisfies budgets, do not reduce image width/height.
9. Sessions entirely background (side panes unexpanded or browser tabs unselected): still append turn-tail screenshots per above rules. Renderers
   in background report only `attachGuest({ active: false })`, **not** constituting item 4 "no live tabs"—main
   effective active fallback guarantees scopes with live tabs have unique `active` in `tabs.list()`, see
   `2026-07-12-browser-tab-selection-activation-spec.md` "System Effective Active Fallback".

## 7. Large-Image Viewing Interaction

Node REPL tool-result screenshots and automatic turn-tail screenshots must reuse one renderer-only large-image viewer without adding
conversation facts, protocol fields, or persisted states:

```text
Thumbnails
  -> click
  -> fullscreen overlays + current images proportionally fitted to viewports
       ├─ Click images or overlay blanks -> close
       ├─ Click top-right close     -> close
       └─ Escape              -> close
```

- Desktop, ordinary Web, and mobile `/remote` use identical interaction; mobile replayable restores only original image facts
  without syncing overlay switch states.
- Large images retain original proportions, maximum width/height cannot exceed current viewports; height direction reserves at least 96px viewer safety space
  avoiding images filling windows competing with close buttons and Desktop title bars for top-right; wheel zoom, drag, pan unsupported.
- Thumbnails retain left alignment, image-hugging borders, narrow-screen no horizontal overflow contracts; opening large images changes no original tool-block or turn-tail block layouts.
- Thumbnail entries, top-right close buttons, and Escape all accessible; after closing focus returns triggering thumbnails.
- Multi-image results open separately by clicked images, overlays display only current images, image data consistent with original `node_repl_images` facts.
- Windows Desktop close buttons must lie below native `titleBarOverlay` with extra inward viewport spacing;
  positions prefer Window Controls Overlay real `titlebar-area-height` without DPI or PixCode page zoom
  returning to native close-button hit areas. Windows large-image maximum heights must synchronously deduct upper/lower title-bar safety heights
  keeping image tops and close-button bottoms at least 8px apart; cannot move only buttons retaining original image heights. macOS, Linux,
  ordinary Web, and mobile `/remote` inherit no Windows safe areas.
