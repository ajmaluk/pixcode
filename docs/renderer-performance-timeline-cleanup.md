# Renderer Performance Timeline Cleanup

## Background

When analyzing `Heap-20260518T115447.heapsnapshot` on 2026-05-18, the renderer page `http://localhost:5174` heap contained about 10,605,795 `native:PerformanceMeasure` entries, with a self size of about 1.2 GB. The retention path came from the native Performance timeline of `window.performance`, not from business arrays, React Fiber, or monitoring SDK span caches.

## Cause

The project uses the React 19.2 development build. React 19.2 enables React Performance Tracks by default in development mode and records component rendering and scheduling traces through `performance.measure(...)`. When a long-running development window is not refreshed, these entries continue to remain in the browser Performance timeline.

The main cause of this heap was not monitoring SDK performance collection, but Performance timeline entries written by the React development build itself.

## Handling

At renderer startup, timed cleanup is enabled only in Vite dev mode:

- Call `performance.clearMeasures()` every 10 seconds
- Also call `performance.clearMarks()`
- Production builds do not enable it, avoiding effects on online diagnostic data

This retains the React development build's behavior and does not monkey patch `performance.measure`, so the risk is low; the cost is that the DevTools Performance panel can only see measure/mark entries from a recent short period.

## Verification Suggestion

After long-running development mode, check in the DevTools Console:

```js
performance.getEntriesByType("measure").length;
```

That count should remain in a low range and no longer grow unboundedly with runtime.
