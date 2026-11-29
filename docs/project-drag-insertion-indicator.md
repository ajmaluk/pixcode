# Project Drag Insertion Line

## Behavior

- When dragging a sidebar project to another sortable project, a 2px blue line is shown at the target edge, with an 8px hollow circle at the left end; it uses the `icon-blue` theme token and stretches left-right with the sidebar width.
- Upward sorting shows it before the target project and downward sorting after the target project; the position follows the original sort displacement animation, and expanded projects show it at the whole project node boundary, never falling into task rows.
- It hints only valid project sorting within the same pinned partition (cross-Host allowed); the original position, non-sortable projects, and native task drag-ins do not show it. Pointer and keyboard share the hint, and release or Escape cancellation clears it immediately.
- The indicator line occupies no layout, does not intercept pointers, and is hidden from assistive technology; project folding, menus, file entries, and the original sort animation are retained.

## Ownership and boundaries

Display is derived directly from the existing `useSortable` active / over / index, with no new React state, timers, or persistence fields added. The current control-end sidebar preference is the sole owner of display order; submission reuses preferences.reorder, saved by (hostId, projectId), local and offline remotes can be mixed in order, and no remote position is written.

```text
Pointer / keyboard -> dnd-kit active + over -> target-edge blue line
                                  -> release -> preferences.reorder -> control end -> readTree
                                  -> Escape -> clear transient state
```

Desktop and mobile share ProjectNode; the shared-host, workspaceIdentity, desktop continuous, and mobile replayable boundaries are unchanged, and no protocol or migration is involved. Acceptance uses both themes and narrow-screen layouts, and a 390px desktop simulation is not equated with real mobile remote-control verification.

## Acceptance

Extend the VP31 pending E2E: no indicator line before dragging; downward pointer drag and upward keyboard drag each show the unique correct target and direction; check line width, theme color, hollow circle, and layout boundaries; cleared after cancellation and submission, with order retained after refresh. Screenshots cover light and dark themes and the 390px layout.

## Verification record (2026-09-15)

- Electron `desktop-e2e-20260915035627450-p99736-fbdae0bb806b2ae3`: 6/6 passed; insertion-line screenshots at 1200px / 390px in PixCode Light and PixCode Dark were checked. On narrow screens, the original auto-collapse strategy is first allowed to complete, then the sidebar is re-expanded through the sidebar button.
- The actual development app confirmed through CDP that the insertion line shows during dragging and Escape clears it; no project order change was submitted.
- `pnpm typecheck`, `pnpm lint`, desktop `typecheck:e2e`, fixture check, and the HEAD incremental architecture check passed. lint retains 48 existing warnings; the full-branch architecture check already had `resolveConversationWorkspaceTarget.ts` unmanaged-new-file at the start of work, unrelated to this change.
- The case remains pending; real mobile shared-host, SSH/WSL, and Windows/Linux GUI were not executed. This change modifies only UI display and does not change host communication or persistence.

## Drag rendering budget (2026-09-15)

User Trace-20260915T121805: at startup, 41 projects rendered continuously for 4 rounds, including 656 ControlHintTooltip renders; the longest main-thread task was 1410ms, layout about 6ms, and the rest was mainly React and DEV debug recording. The cause was useSortable's context updates entering the complete project content directly.

- ProjectNode's sorting shell exclusively owns the useSortable subscription, node ref, displacement, and insertion line; title/action menu/task content are set as independent memo boundaries and do not subscribe to the drag context. Only the stable activator ref, listeners, and attributes are passed to the title; activation state changes refresh at most the current active project's content, while target and bystander project content stays reused.
- Normal shallow comparison of props is retained: project, task, availability, folding, and callback changes must update promptly; comparators that ignore functions are not used, no second copy of project data is saved, and stutter is not masked by delaying or disabling debug recording.
- Sorting data changes only with hostId/pinned. The same-pinned-partition judgment is kept, allowing cross-Host, keyboard ARIA, native task drag-in, and whole-block displacement of expanded projects.

```text
Pointer/Keyboard -> DndContext -> ProjectNode shell (transform / insertion line)
Project projection / action callbacks ---------> memo project content (title / menu / tasks)
Release -> preferences.reorder -> control-end sidebar preference; Escape -> clear transient state
```

Acceptance: unit tests simulate activation, movement, target change, and cancellation across 41 nodes, with bystander nodes not re-rendering tooltips/task content and the active item's ARIA and latest callbacks normal; VP31 adds, in an isolated HOME, at least 41 items of real pointer dragging, blue line, cancellation, and frame-interval/longtask sampling. Release-build drag sampling has a maximum frame interval under 100ms; performance values vary with environment, so raw metrics are retained and compared with same-condition development app recordings. Existing keyboard sorting persistence, both themes, 390px, and menu regressions continue to run. The shared UI takes effect on desktop/Web; mobile replayable, Host/CLI, protocol, and migration are unchanged.

### Performance fix verification

- Same development app, 41 items, same pointer activation -> upward drop point -> Escape gesture, sampled with PerformanceObserver + rAF (not directly compared with the user's original Trace carrying a CPU profiler): before the change, maximum frame interval 366.6ms, longest longtask 387ms, ControlHintTooltip 1152 times; after the change, two runs were 67.6/34.1ms, 77/59ms, and 8 times each. Project order was consistent before and after, the blue line appeared, and cancellation cleared it.
- Final release build Electron run `desktop-e2e-20260915044016567-p17170-a27487f8d3a22534`: 7/7 passed; the performance fixture actually had 42 items (including the initialization project), maximum frame interval 17.6ms, no longtask, with raw metrics in that run's `project-drag-performance.json`. Insertion-line screenshots at 1200px dark and 390px light were checked.
- The new unit tests went red first: a single activation triggered 164 tooltips; after the fix, activation/cancellation each triggered at most 4, displacement/target change 0, and project titles and the latest action callbacks still updated. 4 related test files passed 16/16.
- The old Server unit test's title ARIA assertion was synced: it follows the previous home-directory availability fix's `aria-disabled={!canOpen}`, false when the title is expandable; sorting disablement is still controlled by useSortable.disabled, and this change did not alter that product semantics.
- Root typecheck, desktop typecheck:e2e, lint (48 existing warnings, 0 errors), fixture check, formatting, and the HEAD incremental architecture check passed. The full branch still has the pre-work `resolveConversationWorkspaceTarget.ts` unmanaged-new-file, with no new violations added.
- The case remains pending; real mobile shared-host, SSH/WSL, and Windows/Linux GUI were not run. Only the shared UI rendering boundary was adjusted, without changing data/communication semantics.
