# Windows input dispatch: electron direct Chromium host PostMessage reachability probe report

> Status: evidence completed (2026-10-20). Plan: [S4 implementation plan §7](./2026-10-19-windows-input-s4-plan.md).
> Probe script: `packages/pixcode-cua/scripts/windows-electron-postmessage-probe.mjs`.
> Raw evidence: `test/fixtures/reports/electron-postmessage-probe-2026-10-20T02-27-01.json`
> (3 postures × 3 repetitions, journal oracle + focus evidence).

## 1. Purpose and method

This batch verifies the reachability of Chromium element left-clicks directly posted via PostMessage at the element center.
This repository's old evidence (2026-10-17, commit 61c51031ee, four baseline rounds) showed coordinate clicks
`post_message:sent` but no counter change. Evidence must be retaken under the current primitive form
before deciding whether to adjust the direct-Chromium matrix gate.

Methodology aligns with the scroll probe (S4 plan §5): do not write the product path first; use the **current complete-form
product primitive** (`postMessageClickAsync`: deepest-child resolution + NoActivateGuard +
burst DisabledHwndGuard + 35ms dwell cadence + per-root queue) to retake evidence on the real path.
Path: dist helper (dev pipe) + broker + `ax_native.node` calling the primitive directly;
fixture is `harness-electron` (`--force-renderer-accessibility`); the oracle uses
journal (DOM MutationObserver → loopback POST, independent of UIA/CDP readback channels).

Three postures (3 repetitions each, btn-increment element-center screen coordinates):

| Posture | Preparation                                                                               | Question verified                                            |
| ------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| bg      | Focus sentinel holds foreground; checkpoint re-verifies the target is not foreground      | Background reachability (target scenario)                    |
| occl    | Sentinel holds the stage + a borderless topmost window (240×160) covering the button area | Reachable under occlusion (acceptance variant cell scenario) |
| fg      | The target window itself is foreground (control group)                                    | Excludes the "delivery itself is broken" explanation         |

## 2. Conclusion table

| Posture | Consumed (counter +1) | Primitive ok | Focus events                        |
| ------- | --------------------- | ------------ | ----------------------------------- |
| bg      | 3/3                   | 3/3          | 1 (target pid, first click, see §4) |
| occl    | 3/3                   | 3/3          | 0                                   |
| fg      | 3/3                   | 3/3          | 0                                   |

**Verdict: on electron (direct Chromium host), PostMessage left-clicks are reachable in the background and
reachable under occlusion.** The element-center direct-post path lands as planned, with no contraction needed.

## 3. Relationship to the 10-17 noop evidence (overturn statement)

The 10-17 four-round noop (at 61c51031ee) **no longer represents current behavior**. The primitive form then versus
now differs (git archaeology): `DisabledHwndGuard`'s posted_burst whole-host enablement was
introduced on 10-18 when fixing focusViolation (before that, WebView host event handlers during bursts could
SetForegroundWindow self-activate/self-disturb); the per-root queue and cadence constant consolidation
(kInputPacing) were introduced on 10-19 during lock splitting. This probe round on the current HEAD (40dbe6d0d9 line)
consumed 9/9, and the new round's evidence governs — the matrix gate's judgment that "direct Chromium delivery necessarily drops" is
thereby falsified; the element routing path bypasses that gate (routing precedes matrix judgment), and the coordinate path's matrix gate stays unchanged (coordinate-path behavior is regression-verified separately).

## 4. Chromium asynchronous self-activation residue (the real focus-contract situation)

Real-device matrix evidence (2026-10-20, stable across rounds): on the electron direct host in the **unoccluded**
background posture, the first PostMessage element click is accompanied by 1 target-pid focus event —
Chromium/Electron's asynchronous click handler explicitly calls `SetForegroundWindow(self)`,
`WS_EX_NOACTIVATE` cannot block explicit self-foregrounding, and message consumption can lag delivery by tens of milliseconds; the EnableWindow
shield likewise protects only until the delivery function returns. In the occluded posture (a TopMost window covering the button area),
activation is rejected by the Windows foreground lock, with zero events.

**Disposition (user decision 2026-10-20)**:
`ExecutePostMessageClick` (ax_win.cc) performs conditional correction at the end of settle — only when all three conditions
hold (an original foreground exists, it is not the target itself, and the foreground has now been seized by the target) does it use
AttachThreadInput to borrow the foreground-lock token and post twice to restore the original foreground (12ms apart). That is **post-hoc restoration, not prevention**: the seizure transient event itself is unavoidable.

**Matrix acceptance standard (registered exemption)**: for electron's post_message path cells, focus
events ≤1 with a non-target terminal state (restoration succeeded) count as correct behavior; more than 1 event or a terminal state still
occupied by the target is judged a violation as before.

**Honestly registered known residue (red lights kept)**: the press_gated / hover_gated cells' terminal states are
still occupied by the target (restoration failed) — gated controls run a ≥15ms timer after the click, and consumption
lags the single-point detection window of the 50ms settle, which single-point restoration cannot cover. A bounded-polling form (100ms×6
detection window) was measured to cover that timing but makes occluded-cell event forms unstable (events in one round);
it was rolled back per user decision, not trading polling for stable cells.

## 5. Inputs to implementation

1. Trigger surface (user ruling): only direct Chromium top-level hosts
   (`Chrome_WidgetWin_` / `CefBrowser` prefixes; Electron matches);
   embedded hosts (WebView2/Tauri, `has_chromium_descendant`) do **not** route and
   keep the UIA ladder.
2. The plan acceptance row "webview occluded cell" is corrected per template: webview element cells keep path=ax,
   and the occluded variant cell hangs on electron.
3. Pre-delivery validation (N7 increment) lands per plan §7-2.

## 6. Final acceptance results (2026-10-20 real-device matrix)

- **Occluded variant cell `click_counter_element_occluded` (this batch's acceptance target)**: stably
  all green — delivered + `path=post_message` + attempts carrying the
  `chromium_element_downgrade` marker + zero focus violations (baseline-
  2026-10-20T02-56-43 / 02-58-15 / 03-29-22 rounds);
- **Ordinary element cell `click_counter_element`**: delivered + post_message path,
  1 focus event + terminal restoration → passes under the registered exemption;
- **press_gated / hover_gated**: delivered + post_message path, but terminal states still
  occupied by the target (§4 residue) → honestly kept red under supervision;
- Other cells (coordinate/double-click/right-click families) behave as before the change.
