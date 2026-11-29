# Gen UI External Link

## Objectives and scope

Normal in Gen UI `<a href="https://example.com/subscribe">` Direct jumps; When Script Control is required, provide `window.pixcode.openExternal({ href })`, return `Promise<void>`. Two entry points are reused with the same host link, no other pages added API.

```mermaid
sequenceDiagram
    participant Page as Gen UI page
    participant Host as currently visible page host
    participant Platform as current client platform
    Page->>Host: ui/open-link {url}
    Host->>Host: Validate page instance, visibility, and HTTP(S) URL
    Host->>Platform: Consumption sandbox native user gestures
    Platform-->>Host: gesture result
    Host->>Host: Verify instance and visibility again
    Host->>Platform: openExternal(url)
    Host-->>Page: success or error
```

## Contract of conduct

- Absolutely. `http:` / `https:` URL; Relative address, `file:`,`javascript:`,`data:` Other agreements cannot be opened by the host.
- Normal links are commissioned when the page is running, including dynamically added links, icons inside links, keyboard Enter activated, left and middle-key clicks with modified keys. `target` Do not change the route of the host; The card does not jump on itself, does not create the Guest window. The right key retains the original behaviour.
- Already Paged `preventDefault()` . Click to do without repeating. Empty href with `#fragment` Retains the behaviour on the page. `download` Links are not converted to external access and download capacity is not provided this time.
- External links must be triggered by a real user operation; Synthetic clicks do not open, and pages without user gestures are either loaded or called on a regular basis are rejected. The host reverts to the existing mechanism for the consumption of recent primary gestures and rechecks the validity of the page after the check-in has been done.
- Visible API Parameters are: `{ href: string }`, Promise refuses when it fails; Normal link failed by already existing `pixcode:error` Incident report. Promise confirms that the host has called the platform portal, which does not mean that the browser has been loaded successfully.
- Page Host Declaration `openLinks` Capacity and standards management `ui/open-link` Request. External opening functions are obtained by relying on injection, without exposing the page to Desktop preload, without relaxing the original navigation, new windows and downloading intercepts.
- Open action on the client to view page by `IPlatformService.openExternal` (a) Determine the behaviour of the actual browser; Remote working area does not execute remote open commands, does not send Agent Message, no new permanence.
- Web / Cell phone continues to use the existing Gen UI sandbox when it is not available HTML Degraded behaviour; This time no new web sandbox will be added, and no change will be made to the continuous/replayable message link. No change in theme, text or layout.

## Authentication

Production of guest Bridge, primary sign registration and production in existing Electron Gen UI integrated kits CDP Credible mouse/keyboard event validation: common link, embedded content, dynamic link, `target`, Modified Keys, Middle Keys, Keyboards and Visibility API It's open only once; Snippets, cancellation of defaults, downloads, illegal URL, synthesizing clicks, no gestures and hidden pages. Stops the response and hides the page and does not open the late request. The remote workspace card must call the client opener, as it stands, follow-up, layout and page re-entry check continues to pass.

Plugin enters gestures through the Electron primary keyboard, then uses CDP Credible Click/ Enter Embedded Frame()CDP It doesn't trigger itself, Electron. `input-event`). The final platform opener is replaced by a recorder to verify that the request is spread by route and failure and does not activate the system browser. Automation coverage is not equivalent to actual browser start-up or manual input acceptance of operating systems.

Implementation `pnpm typecheck`,`pnpm lint`, structure doors are closed and `node packages/desktop/scripts/gen-ui-e2e.mjs`. The physical platform covers and the unserviceable check is recorded in the submission notes.
