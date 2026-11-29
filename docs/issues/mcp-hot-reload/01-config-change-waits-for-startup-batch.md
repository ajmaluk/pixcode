# 01 — Session MCP The start connection is not over, the configuration changes are to wait until it's over.

Status: needs-triage

## phenomena

The mission just opened. MCP Start connection is not yet finished. User modify MCP Configure (e.g. by adding a new server) the task will not immediately connect to a new server. The new configuration will not become effective until the start-up connection has been fully completed (the slowest server connection, or 15 s). Queued during:

- The model searches the tools in this mission and cannot find the tools for the new server;
- The search results do not indicate that the new server is connected, and the model will think it does not exist.

Reconfiguring the configuration once the connection has been activated will take effect immediately and will not be affected.

## TimeSequence`desktop-e2e-20261105102132133-p44915-45ddc399ec796406`, macOS, load approximately 33)

```
10:23:01.867 Task B created, startup connection started (official pixcode-site plugin is slow under high load)
10:23:04.620 The new configuration (newly added shared09) is sent to the configuration view of task B
              → Session reconcile calls connectConfiguredServers
              → mutate queue of workspace trust layer: queued behind startup batch
10:23:05.719 Task B prompt; 10:23:06.142 ToolSearch returns
              "No matching deferred tools found. Some MCP servers are still connecting: plugin:pixcode-site:sites"
              (no shared09)
10:23:07.255 pixcode-site is connected and the startup batch ends
10:23:07.346 Task B just started connecting to shared09
```

Another one. `desktop-e2e-20261105095819580-p47126-032d588975d5839a`): One of the stdio servicers that has been stuck throughout the start batch, and the configuration changes for task A are exactly equal to 15.0 s (09:59:42.941 09:59:59:57.944).

## Evidence

- Queue points: `apps/pixcode-cli/packages/bootstrap/src/workspace-mcp-trust/index.ts` It's... `mutate`.`connectConfiguredServers` The whole thing's in line, including `raw.connectConfiguredServers` The handshake waits; The next change will await the complete end of the previous one.
- Maximum waiting limit for start-up of batch: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts` It's... `MCP_SESSION_OAUTH_WAIT_MS`(15 s), Aadapter `waitForSharedConnection` Use it to limit the waiting of every server.
- New server during queuing without room case, so... `getToolSnapshot` Without it, ToolSearch can neither be listed as a pending nor find its tools.
- Configure the delivery itself is on time: twice in operation, each view received a new snapshot within 30 ms.

## Impact

"The mission has just been opened, MCP Changes the configuration during the connection period. When the official plugin or user server is slow to connect (high load, slow network, sserver jammed), the new server is not available until at most 15 s, and the model is not visible during the period.

## Direction of disposal (undetermined)

- The queue only protects the access section and shakes hands outside the queue; or
- The new configuration will register the new server as connecting as soon as it arrives, so that ToolSearch can list it.

Both lists first the author of the queue, the reading party and the non-variant (the order of access determination and connection, the withdrawal of the contest with the reconnection).

## Source

2026-11-05 In development MCP Branch Check MCPW09 E2E It's discovered. Queue already exists on status; Thermal update configuration in an open task is the dynamic of the branch MCP function. There's another team in the area at the time of the deposition. MCP Thermal update changes (reuse plugin found and subsequently withdrawn), which did not change the above documents, so the branch submitted `57ab975e37` Same thing on there. MCPW09 Change to wait for the start-up connection to be completed for both sessions (which measured shared configuration listening); The configuration on the startup is tracked by Ben issue.
