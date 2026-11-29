# Markdown Preview Selection References

## Product behavior

Markdown Preview (`.md` / `.markdown` files or directly passed Markdown text) preview bodies support mouse, keyboard, and touch selection. Non-empty valid selections show "Add to current task"; clicking adds the selected text to the current main task's pending-send references, preserving drafts without auto-send. "Ask in side conversation" is also offered, while source views keep existing code interaction.

When the current main task has no session yet, references enter that workspace's draft scope. References reuse conversation-reference chips, deletion, atomic limits, and send serialization: at most 8,000 characters per item, at most 8 items, 16,000 characters total; duplicate sources and text are not re-added. Markdown sources explicitly record file paths or text-preview identity without fabricating message rows/sessions; sending reuses userselect blocks: file selections include path/text, while pathless text and conversation selections include only text.

Both selection endpoints must lie within the same preview body, rejecting whitespace, buttons/input controls, and cross-preview selections. Cross-paragraph and table selections in the body are valid. Scrolling, Escape, collapsed selections, file switches, body updates, task/workspace switches, or hiding the preview close the popover. Popovers must not overflow narrow screens, reusing theme tokens and Chinese/English copy.

## Data flow and boundaries

```text
AnimatedSidePanePanel (activeTaskId + workspaceKey)
  -> PreviewPane -> MarkdownPreviewContent
                     -> Selection action
                        -> reference scope[workspaceKey, taskId | draft]
                           -> Composer draft + reference chips
                              -> user sends -> existing userselect serialization
```

workspaceKey strictly uses workspaceIdentity?.trim() || workspacePath; when preview sources mismatch target workspaces, no entry is offered. "Add to current task" targets the current main task, never guessing by the most recently focused side input. All changes live in the UI pending-send reference layer; desktop desktop-continuous and mobile web-remote-replayable keep their existing transport and recovery boundaries, with no new runtime/host state or queues.

## Validation contract

- MPS01: after selecting body text in file/text previews and adding, drafts persist, chips are correct and deletable, and nothing auto-sends.
- MPS02: source distinction, same-source same-text deduplication, atomic limit rejection, file sends path/text, pathless text contains only text.
- MPS03: cross-region/control/whitespace rejection; scrolling, Escape, and source or target changes clear popovers.
- MPS04: mobile touch selectionchange, narrow-screen layout, light/dark themes, and i18n.
- MPS05: same-path different remote identity isolation; draft/task isolation.

The semantics above are accepted; new desktop E2E remains manual-review/pending, with formal promotion independently following the manual review process.

## Validation record (2026-09-04)

- 80 related UI unit tests passed: covering source/serialization/limits, touch selectionchange, narrow-screen positioning, draft and remote identity isolation, source/target changes and close behavior, plus existing preview and conversation selection regressions.
- macOS Desktop E2E passed: opening a real Markdown file from the project file tree, selecting text, adding references, preserving drafts, deduplicating, and removing; drafts persisted throughout without auto-send.
- E2E artifact: `desktop-e2e-20260904025826214-p12794-fec18ab46a7b3c1d`; `markdown-selection-tooltip.png` and `markdown-selection-composer.png` checked (dark theme).
- `pnpm typecheck` and `pnpm --filter @pixcode/desktop typecheck:e2e` passed; `pnpm lint` had no errors, with the repository's existing 40 warnings.
- Pending environment validation: real-device mobile native long-press, real remote attachment paths, Windows/Linux, and light-theme visual checks. Mobile events/narrow screens and identity isolation have unit tests; both themes use existing semantic tokens, with Chinese/English reusing existing copy. No host/runtime/protocol changes.
- New E2E remains a pending candidate, without formal case promotion or Docker suite admission.

## Side conversation entry

MPS06 (accepted): Markdown selections route through workspaceKey + the current main task's sessionId to the registered main SessionPane, passing Markdown references. It reuses message selections' active-child reuse, no-active-child creation, invalid-child replacement, and pending-creation deduplication rules; main/side drafts persist without auto-send. With Markdown tabs active there is usually no active child, and the most recently used side tab is never guessed.

MPS07 (accepted): with no main session yet, read-only/mobile viewports, or the main controller not ready, side actions disable with localized explanations; when main tasks or target side conversations have blocking interactions, reference actions disable. The original "Add to current task" stays available. Existing reference-free launchers still force creation, unaffected by reference actions' blocking state.

2026-09-07 merge re-review: `0ed79bae571` manually adapting SessionPane missed the registration callback's reference parameter and blocking flag. Restore MPS06/MPS07 above without restoring the old Provider Store, pre-send Registry sync, or account batch model switching. Real SessionPane-registered callbacks must be validated, not only Runtime helpers; reuse the formal Markdown E2E to verify side inputs actually receive references. Workspace Hook soft review does not count as a blocking interaction.

```text
Markdown reference -> scoped registered main opener
  -> reference present: existing selection creation/reuse route
  -> no reference (existing launcher): force new child
  -> child composer references; never auto-send
```

Only extend existing renderer controller entries' optional reference parameters; add no protocols or Host/CLI state, and do not expand mobile side-conversation boundaries.

### Side entry validation (2026-09-04)

- 86 related unit tests passed, newly covering reference pass-through, exact workspace/parent routing, not-ready disabling, blocking rejecting only reference actions, and reference-free launcher compatibility.
- macOS Desktop E2E (case-local replay) passed; artifact `desktop-e2e-20260904031854602-p40021-80167b00527a3467`, with `markdown-side-conversation.png` checked: main draft preserved, side conversation input carrying one Markdown reference with empty body, no auto-send.
- typecheck, E2E typecheck, lint, and fixture check passed; lint remains the existing 40 warnings. Fixtures' unmatched markers correspond to unsent draft/preview body/reply assertions.
- Mobile side conversations keep the existing unavailable boundary; real mobile devices, real remote attachments, Windows/Linux, and light-theme visuals remain unverified. No new protocols or runtime queues.

### Selection menu visual consistency (MPS08, accepted)

Markdown and conversation flow reuse one selection menu: horizontal layout, content-adaptive width, vertical dividers, unified fonts, spacing, themes, corner radii, and hover/disabled styles. Viewport boundaries constrain by actual menu size, with narrow screens keeping horizontal layout while allowing button text wrapping. Only menu presentation and positioning are shared; reference sources, routing, and side-action disabling conditions stay unchanged.

Validation: extend the same pending E2E, checking two-button horizontal layout, menu adaptivity, and viewport boundaries; existing add/side reference paths keep regressing.

- 27 related unit tests, typecheck, E2E typecheck, and macOS Desktop E2E passed; lint had no errors, remaining the existing 40 warnings.
- E2E artifact: `desktop-e2e-20260904033127818-p66016-259b1e7c9730d08e`; `markdown-selection-tooltip.png` visually checked, with the menu horizontal above the selection. Draft side actions remain disabled per original rules.
- Real mobile devices, Windows/Linux, and light-theme visuals were not retested; the pending environment validation scope above applies. E2E remains pending.

### English button copy

Conversation flow and Markdown Preview share the English copy: `Add to chat`, `Add in side chat`. The same i18n keys are reused, adjusting only English display, with Chinese and action behavior unchanged.

### File source retention (MPS09, accepted)

File Markdown references explicitly carry optional path (real paths, never substituting workspaceIdentity or sourceKey). Single items show "filename · reference", multiple items including files show generic reference counts; details show each path and selection. Pathless text previews stay text-only. Sending still reuses userselect text blocks, file items as {path,text} and conversation items as {text}; history parsing retains valid non-empty string paths, with old text-only and legacy formats compatible and invalid structures never swallowing body text.

```text
preview source.path -> reference.path -> userselect JSON -> history parser -> shared chip
```

No Host/protocol/queue changes, with desktop continuous and mobile replayable paths unchanged; paths serve only as sources, while workspace scope still uses identity isolation. Chinese/English, narrow-screen truncation, and Windows path separators must all be compatible. MPS09 covers unit-test round-trips and pathless/invalid data, plus the existing pending E2E's main/side filename display.

Validation (2026-09-04): 35 related unit tests, typecheck, E2E typecheck, lint (existing 40 warnings), and macOS Desktop E2E passed. Artifact `desktop-e2e-20260904034329498-p80782-46211801b16015b3`, with filename labels visually checked and provider capture userselect verified to contain real path and selection text; E2E also asserts main/side inputs and post-send history filenames. Pathless and invalid paths are unit-test covered. Real mobile devices, real remote attachments, Windows/Linux, and light-theme visuals were not retested; E2E remains pending.

MPS09 send-evidence strengthening: E2E extracts userselect JSON from real provider requests' user text, precisely asserting the unique reference equals `{path: filePath, text: marker}`, rejecting missing/wrong paths, selection changes, and extra internal fields; filename appearance anywhere in evidence is not a pass basis.

Precise-assertion validation (2026-09-04): macOS Desktop E2E passed, artifact `desktop-e2e-20260904040834255-p21311-c0e910d3b5a7b258`. The first run failed at the file-tree entry, with logs showing the focus-trigger button not yet mounted; the test changed to click after waiting for React mount and passed on rerun. typecheck, E2E typecheck, fixture check, and lint passed (existing 40 warnings). No product code, fixture responses, or formal case admission status changed.

### Formal case promotion (2026-09-04)

After user-confirmed promotion, promote dry run/apply and coverage admission audit passed, with the formal path `packages/desktop/test/e2e/conversation-session/presentation/conversation-session-markdown-preview-selection.test.ts`. Independent common + case-local replay passed (`desktop-e2e-20260904042625480-p37746-25eba58058f16338`), and default replay passed (`desktop-e2e-20260904042658298-p39023-d345d8e8f357eb39`). Fixture check, E2E typecheck, typecheck, and lint passed, with lint at the existing 40 warnings.

The admission audit found existing assistant-preview-cards and hooks-lifecycle manifest order/descriptions inconsistent with provider fixtures; mechanically synced per provider fixtures without changing responses or test behavior. Per user request, no Docker validation set inclusion and no Docker admission executed; earlier pending records are historical, superseded by this section.
