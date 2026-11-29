# Working Timer Display

## Current Contract

The running timer displays whole seconds and refreshes every 1000ms, for example, the Chinese format uses a seconds unit and English uses `13s`. It floors to fully elapsed seconds, then splits into hours, minutes, and seconds. Completed elapsed time keeps the existing format.

ChatLoading is the sole holder of the local display clock: upstream `initialElapsedMs` calibrates this round's elapsed baseline, and `performance.now()` fills in real elapsed time. Upstream updates do not rebuild the timer; calibration within the same round must not make the timer go backward. Clean up the timer on stop or unmount, and use a new baseline when restarting. Desktop and mobile Web share the component; no protocol, persistence, or remote clock is added.

```text
Upstream elapsed -> calibrate baseline -> stable 1000ms refresh -> whole seconds
Stop / unmount -> clean up refresh
```

On 2026-10-30 it was changed to whole seconds with 1000ms refresh. The old effect depended on upstream elapsed time, and every change canceled and rebuilt the timer. When upstream updates were faster than the refresh period, the callback could never execute. On 2026-11-03 the timer stall was fixed by decoupling upstream updates from timer lifecycle; display uses whole seconds.

## Orbs Z Loading Icon

The "Working" text uses regular weight `font-normal` and reuses `animated-gradient-text animated-gradient-text-foreground`, with the same gradient colors and 4-second shimmer cycle as thinking and tool calls; no dedicated text shimmer style is maintained. The whole-second timer and Orbs Z icon independently keep their existing behavior.

The left side uses Orbs Z: a rotating dotted sphere gradually gathers into a dotted Z, then disperses back into a sphere, with an 8.24-second cycle: first rotate the sphere for 5 seconds, then gather into Z over 1.296 seconds, stay for 0.864 seconds, disperse back into the sphere over 0.792 seconds, and keep the sphere for the remaining 0.288 seconds before the next round. It follows the design-provided point coordinates, spherical distribution, depth transparency, and arc interpolation; sphere radius is adjusted from 7.5 to 8.5, and Z dots are resampled on a 2px grid within the original glyph using 28 points: dot diameter 1px, 1px clear space between adjacent horizontal/vertical grid points, with larger gaps retained at glyph stroke breaks; the sphere independently keeps 105 sample points, radius 8.5, and the existing distribution showing one of every three points; the 28 Z points map evenly to sphere indices, other points fade out when gathering into Z and recover when returning to the sphere; under a 20px SVG, sphere and Z dot diameters are uniformly 1px (radius 0.5), the sphere expresses depth only through transparency, rotation angular velocity is 0.8πrad/s, i.e. one revolution every 2.5 seconds, without changing the 5-second sphere stay duration. The 20px SVG is centered in a 16px icon slot, keeping text alignment. Color follows the current theme through `text-brand` and currentColor: PixCode Light is pure black, PixCode Dark is pure white; sphere depth transparency remains unchanged. Each frame updates only SVG dot attributes and does not trigger React state updates. Each instance independently holds animation frames and cancels on unmount; reduced-motion mode shows a static Z and responds to setting changes. The whole-second timer runs independently.

## Repeatable Acceptance

- Real component initial 13000ms, upstream advances elapsed every 50ms for 2 seconds: display keeps increasing, refresh timer remains one, and cannot stop at 13 seconds.
- After upstream stops updating, local timing continues advancing; upstream returning a smaller elapsed value cannot cause same-round rollback, and a larger elapsed value should calibrate.
- No timer remains after stopping; when the same component reruns or remounts, it uses the new initial elapsed time.
- Check whole-second, minute, and hour carry for 0, 999, 1000, 59949, 59950, 60000, 3599950, and 4673400ms; Chinese/English units follow internationalized formats.
- Observe the complete Orbs Z cycle and timer under desktop and mobile viewports and PixCode Light / PixCode Dark. Multiple instances on the same screen animate independently; in reduced-motion mode the glyph is visible with no looping animation.

Controlled component acceptance and desktop/mobile end-to-end acceptance are reported separately and do not substitute for each other.
