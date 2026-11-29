# TUI Network Status Projection

Update date: 2026-07-15

## Current behavior

TUI combines the `network_request_status` of the generic HTTP boundary with the provider model request
`model_network_status` is normalized into the same set of memory `NetworkRequest`. These statuses are displayed on the right sidebar of
`APIs` section no longer maintains a separate network panel below the input box.

```text
session event
  -> app-session-event-handler
  -> app-network-events (normalized, merged by request id, retain up to 8 items)
  -> app.tsx networkRequests state
  -> app-sidebar-api.tsx (summary + last 5 items, remaining will show more)
```

The sidebar summary also displays:

- The number of model requests in the current session usage;
- WebFetch / WebSearch times;
- Number of pending, error and recent memory network requests;
- Up to 5 recent requests when expanded, including status, method, target and available duration.

## Events and Identities

- Generic HTTP events must contain stable `requestId`, `method`, `url` and
  `pending | complete | error` status.
- Provider model events are mapped to `source=model`, `method=POST`, and the target is from provider/model/base URL
  Metadata parsing.
- The current merge key is `request.id` (constructed from `requestId`); the new state with the same id replaces the old row and moves it to the top.
- The memory can save up to 8 items, and the sidebar can render up to 5 items; these numbers are UI capacities, not persistence protocols.
- `model_retry_scheduled` also updates footer status; request lines are formed only after new outbound attempts arrive.
- WebFetch on cache hit does not generate network rows because there is no outbound request.

## Authority Boundary

The network list is a live TUI projection that does not drop disks, does not poll the debug proxy, and does not serve as the second authority for runtime network status.
After resuming the session, only the live network events received since the resumption will be displayed. The usage summary can persist the cumulative count, but cannot reverse each item.
History requests.

## Layout

`APIs` is a collapsible section of sidebar, and the expanded state is saved by sidebar state. This is not rendered when a narrow terminal or sidebar is closed
section; this does not affect request execution or event collection. Description of the old "three lines of network panel are fixed below the input box, and short terminals are folded according to priority"
Has expired.

## Current code and tests

- `packages/contracts/src/events/session.events.ts`
- `packages/tui/src/app-network-events.ts`
- `packages/tui/src/app-sidebar-api.tsx`
- `packages/tui/src/app-session-event-handler.ts`
- `packages/tui/tests/tui-sidebar.test.ts`
- `packages/tui/tests/tui-sidebar-render.test.ts`
- `packages/core/tests/webfetch-tool.test.ts`
- `packages/core/tests/websearch.test.ts`

## Not yet covered

- Cold recovery of network request list (the current product semantics clearly indicate no recovery);
- Explicit composite identities across attempts. If the same requestId can be used for multiple concurrent attempts in the future, the merge key and
  event contract cannot just add a column to the UI.
