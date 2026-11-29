# Ghost cursor overlay multi-display visibility (window follows the target screen)

## Problem

The ghost cursor's overlay was originally **one** borderless window covering the union of all displays (`ComputeDisplayUnion()`).
macOS enables "Displays have separate Spaces" by default (`com.apple.spaces spans-displays`
unset / false), and in that case a window spanning multiple screens appears only on **the screen where it occupies the largest area**; the canvas portion on the other screens never reaches the screen at all.

Measured (2026-10-10, main screen 1512×982 + external 2560×1440 on the left): the union window was
`[-2560,-458, 4072×1440]` and appeared only on the external screen; all CUA action feedback on the laptop screen (glide, ripples,
focus-rect, keyboard cues) was forever invisible, while native `ghostState().shown` still reported `true`. With a single screen the union
is that screen, so the problem appears only with multiple screens + the default Spaces setting.

## Decision

The overlay remains a **single window**, but the window frame changes from "the whole union" to "**the screen containing the current feedback point**":

1. Before landing feedback on a global DIP point (pointer moves, click ripples, focus-rect, screen configuration changes),
   first compute the `NSScreen` containing that point, and if it differs from the window's current frame, `setFrame` to that screen.
2. When changing frames, reuse `ScreenParamsChanged`'s position-preserving logic: first read the dot/bloom positions back to global DIP under the old frame,
   then map them back to the new content-local coordinates after the frame change.
3. When the point falls on no screen (races such as a screen just unplugged), fall back to the nearest screen, then to the main screen, without throwing.
4. The coordinate system is unchanged: layer writes continue through `GlobalDipToContent` (converted from the `g_window.frame` origin),
   and the flip baseline between CG global coordinates and NS global coordinates remains the main screen height.

### Known cost

Cross-screen glides jump once at the screen boundary: after the window switches to the new screen, the animation path segment on the old screen is not in the window. CUA actions
usually land within a single target window, and cross-screen moves are rare, so this is acceptable.

## Second root cause: flip baseline misusing the key window's screen

After the window-following fix, real devices still reproduced "clicking the search box on the external screen shows no cursor, while scrolling in the map area does". The reason is that when converting between CG
global coordinates (top-left origin) and NS global coordinates (bottom-left origin), the flip baseline height was taken from
`NSScreen.mainScreen`. Its semantics are **the screen containing the key window**, not the primary display at origin (0,0): with focus on
the external screen it returns 2560×1440, so the baseline wrongly changed from the main screen's 982 to 1440, shifting all feedback down 458px. The top strip of the external screen
fell outside the overlay window, so clicks on the top search box were invisible while the lower map area was visible.

Decision: all flips, frame readbacks, and fallback frames uniformly use `PrimaryScreenFrame()` (the first screen of `[NSScreen screens]`,
i.e. the primary display). CG global coordinates inherently take the primary display's top-left corner as origin. This problem depends on which screen has focus;
earlier live cases passed only because focus happened to be on the main screen at the time.

### Option not chosen

"One overlay window per screen" could preserve cross-screen animation, but show/hide, layering, the occlusion probe's exclusion of the overlay itself
(`g_window_server_id`), and capture switches would all become multi-window, with clearly larger change surface and risk.

## Invariants

- The feedback point's screen matches the overlay window frame: `ghostState().windowFrame` equals the frame of the screen containing that point
  (CG global DIP, top-left origin).
- The dot's screen position is unchanged across frame changes (no jump).
- The overlay window identity (window number) is unchanged, so the occlusion probe's self-exclusion logic needs no changes.

## Verification

- Source contract: the window frame no longer takes `ComputeDisplayUnion()`; `MoveGhostTo` / ripples / focus-rect /
  `ScreenParamsChanged` all go through `EnsureWindowOnScreenForGlobalDip` first.
- live (`PIXCODE_CUA_LIVE_NATIVE=1`): `ghostMove` to each active display's center point, asserting
  `windowFrame` equals that display's bounds.
- Real device: with multiple screens + default Spaces, the cursor is visible to the naked eye on both screens (screenshots are ineffective for this window, which defaults to
  `NSWindowSharingNone`).
