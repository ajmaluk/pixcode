# S4.4 scroll background feasibility probe report

> Status: evidence completed (2026-10-19). Plan: [S4 plan §5-1](./2026-10-19-windows-input-s4-plan.md).
> Probe script: `packages/pixcode-cua/scripts/windows-scroll-postmessage-probe.ps1`.
> Raw evidence: `test/fixtures/reports/scroll-probe-2026-10-19T17-45-53Z.json` (34 combinations ×
> 5 hosts, `backgroundHeld=true` evidence throughout).

## 1. Purpose and method

S4 plan §5 requires separately verifying the real reachability of background wheel messages and the SB code family.
Existing fixture hooks cannot prove real apps consume these messages; probe evidence must come before integration.

Methodology reuses the S3 gtk3 probe: controlled fixture + state-file oracle (`scroll_offset=N`)

- per-combination records of offset deltas before/after delivery. Before each delivery round, the probe console is brought to the foreground and
  `GetForegroundWindow ≠ target root window` is verified (retrying 8 times in foreground posture; all combinations bg=true),
  guaranteeing conclusions are **background reachability**, not foreground behavior.

Combination matrix: 5 hosts (wpf / winui3 / winforms / qt6 / gtk3) × 7 combinations:

| Combination                   | Target HWND                                           | Message                                                        |
| ----------------------------- | ----------------------------------------------------- | -------------------------------------------------------------- |
| root_vsb_line / root_vsb_page | Root window                                           | WM_VSCROLL + SB_LINEDOWN×3 / SB_PAGEDOWN×1                     |
| child_vsb_line                | Deepest child window at viewport center               | WM_VSCROLL + SB_LINEDOWN×3                                     |
| sbar_vsb_line                 | Child control with class name `ScrollBar`             | Same as above (no_target if the host lacks it)                 |
| vsty_vsb_line                 | Window with the WS_VSCROLL style bit (including root) | Same as above                                                  |
| root_wheel / child_wheel      | Root window / deepest child window                    | WM_MOUSEWHEEL (delta=-120×3, lParam=center screen coordinates) |

## 2. Conclusion table

| Host     | SB family → root window              | SB family → child window                                | Wheel family | Judgment                                                    |
| -------- | ------------------------------------ | ------------------------------------------------------- | ------------ | ----------------------------------------------------------- |
| wpf      | **Consumed** (line 3→48, page 1→96)  | Consumed (same as root, single HWND)                    | Ignored      | SB family reachable in background                           |
| winui3   | **Consumed** (line 3→48, page 1→100) | Ignored (posting to DesktopChildSiteBridge ineffective) | Ignored      | SB family reachable in background (root-window target only) |
| winforms | Ignored                              | Ignored                                                 | Ignored      | Background scrolling unreachable (see §3)                   |
| qt6      | Ignored                              | Ignored                                                 | Ignored      | Background scrolling unreachable                            |
| gtk3     | Ignored                              | Ignored                                                 | Ignored      | Background scrolling unreachable                            |

(Values are scroll_offset deltas; the wpf hook's LINE=16px, PAGE=96px, the winui3 hook's
LINE=16px, PAGE=100px — 3×16=48 and 1×96/100 match the consumption semantics.)

## 3. Key findings

1. **The SB family is reachable in the background for "hosts that explicitly handle WM_VSCROLL"**: wpf/winui3 consumption
   depends on fixture-side hooks (WPF `HwndSource.AddHook` / winui3 `SetWindowSubclass`
   translating WM_VSCROLL into ScrollViewer.ChangeView). Real WPF apps must explicitly handle
   WM_VSCROLL to consume it; posting to windows that do not handle it equals ignoring. Product integration: **post the SB family to the
   root window**; the reachable surface = host-side explicit handlers.
2. **winui3 child-window targets are structurally ineffective**: winui3 UI content lives on the
   `DesktopChildSiteBridge` child HWND; WM_VSCROLL posted to the root window is reachable via subclass translation,
   while posting to the child window is ignored — **the target must be the root window** (contrasting with wpf's single HWND).
3. **The wheel family fails entirely (N1 contraction)**: 5 hosts × 2 targets all ignore. S4 plan §11-N1's
   background wheel message attempt item **contracts per evidence** — it does not land as a product path; the scroll background surface =
   the SB family.
4. **winforms/qt6/gtk3 SB families are also unreachable**: WinForms AutoScroll uses non-client-area
   scrollbars (WS_VSCROLL style bit; the vsty combination falsified "posting to the styled window reaches it");
   qt6/gtk3 self-drawn scrolling does not consume Win32 scrollbar messages. The three hosts' scroll stays foreground
   (physical lane + SendInput wheel), honestly registered in the matrix.
5. **Fixture oracle channel gap (fixed)**: wpf/winui3's `lbl-scroll-offset`
   previously did not enter the state file (only on the UIA tree label, with scroll events not triggering publication) — neither the
   helperless probe nor the matrix's state-file channel could read it. Aligned to the winforms/qt6 form
   (publish synchronously where the label updates + initial value into the state dictionary); fixtures rebuilt.

## 4. Integration decisions (three tiers per evidence)

| Tier                                 | Hosts                            | Route                                                                                                     |
| ------------------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Integrate (SB family to root window) | wpf / winui3                     | Broker scroll middle level: deliverable → WM_VSCROLL/HSCROLL×amount (amount=message count)                |
| Structurally unavailable             | winforms / qt6 / gtk3            | not_sent → D1 automatic foreground escalation (physical lane SendInput wheel)                             |
| Matrix must-drop                     | Chromium direct hosts / embedded | The classification matrix wheel column already marks dropped → escalate to foreground (existing standard) |

- `element_index` targets keep the existing `element_scroll` (UIA ScrollPattern) preference;
  the middle level is only the backgrounding of coordinate raw routes (auto fallback order unchanged).
- Horizontal scrolling: the probe has no horizontal oracle control; verify after adding horizontal capability to fixtures at the matrix assertion stage
  (SB_LINELEFT/RIGHT are the same family as vertical, expected to judge the same; registered as a to-verify item, not a conclusion).

## 5. Post-integration matrix round addendum (2026-10-20)

Real-device evidence after product integration and E1 batch 1 assertions landed (baseline-2026-10-19T22-42 /
22-50 / 22-54 rounds), recording three items per the "measured contraction registration" principle:

1. **qt6's a11y scrolling carries a focus side effect**: `scroll_element_a11y` on qt6's
   SetScrollPercent path has focus_events=1 (UIA scrolling steals focus).
2. **winui3's a11y scrolling likewise carries a focus side effect** (22-55-14Z full round):
   focus_events=2 — UIA ScrollPattern's background scrolling semantics do not hold on winui3 either.
3. **wpf's a11y scrolling anchor has no valid screen point** (same round): the `scrolltarget` Group below the
   fold line has bounds beyond the screen, and the tool layer's resolveTarget rejects it ("target did not
   resolve to a screen point").
   In sum: **scroll_element_a11y is withdrawn on all three hosts** — UIA ScrollPattern's background
   scrolling semantics are unproven on the existing fixture hosts (geometry or focus constraints), to be re-celled after per-host
   evidence; coordinate-route backgrounding (scroll_background_delivery) is unaffected
   (the SB family does not depend on element screen points).
4. **Fold-line geometry constraint**: wpf/winforms scroll containers and sliders sit below the fold line of outer scrolling
   content (bounds y beyond the raster domain, unreachable by raster projection) — the two hosts'
   corresponding cells are not carried this batch (re-celled after fixture pre-scrolling/rearrangement), without forcing them.
5. **Bind observations carry no image**: the runner's coordinate endpoint computation needs the image-bearing snapshot's `image_size`
   (bind observations lack that field) — slider drag cells switch to self-contained image-bearing snapshot projection
   (endpoints = element bounds at 5%/90%).
