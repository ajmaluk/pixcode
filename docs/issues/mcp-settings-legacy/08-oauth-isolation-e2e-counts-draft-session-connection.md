# 08 — MO01 I expect that after only one authorization, initialize, the draft session will be joined.

Status: needs-triage

## phenomena

- E2E `conversation-session-mcp-oauth-status-isolation` It's... MO01/MO03 Upon completion of Plugin OAuth authorization on the settings page `authorizedInitializeCount: 1` Actually, it's two, and the example fails.
- One more draft session from application preheated on startup (default item) `PixCodeProject`: It's in `session/create` , and then connect it all. MCP Servers, including plugins authorization-code HTTP server.

## Time series (release baseline running) `desktop-e2e-20261026-214541-765` It's... Agent Log)

```
Time (ms) Draft session lease Set page lease
0 session/create (warm-up draft when app starts)
+263 Connect plug-in OAuth server → 401 → Initiate authorization
+709 connection → 401 → "already in progress elsewhere", follow
          The user authorizes on the setting page → callback completed
+4762 Credential Release
+4771 initialize(authorized)#1 → connected
+4986 initialize(authorized)#2 → connected
```

Who initiates the authorization depends on the sequence: release of draft sessions on the baseline, start and set up a page to follow; Set the page on the current branch to start first, draft session to follow. In both cases, both leases are based on new evidence and initialize once.

## Evidence

- Release of baselines `2a04205f08` Independent worktree: `desktop-e2e-20261026-214541-765` The same claim fails (expected 1, actual 2). Agent Log: `session_87dd…` Yes. `session/create` Post 260 ms Record `MCP OAuth authorization required`, set up a page lease record `already in progress elsewhere` And then both. `MCP server connected`.
- Current branch workspace: `desktop-e2e-20261026-212859-631`,`desktop-e2e-20261026-213109-679`(the latter helps back) HEAD version), same failure.
- Branch HEAD `2e67d50cc3` Can not be used for comparison: set page `mcp-sync.listWorkspaceMcpServerStatuses` Because of the agreement `unrecognized_keys` Failure, for example, one step earlier (`desktop-e2e-20261026-214202-827`).

## Impact

- It's... E2E The release of the baseline has failed and cannot be used as evidence of return.
- Product side: A pre-heat session that is not yet used by the user will also involve OAuth authorization (starting or following). Whether this should be the case or not needs to be confirmed.

## Direction of disposal (undetermined)

- (a) Re-use only: separate counts based on the lease or exclusion of links to draft sessions before assertions are made; or
- Change product: The pre-heat draft session does not initiate interactive authorization and only enters the authorization process when it is actually sent.

## Source

2026-10-27 Development MCP Branch Return MO01 It's discovered.(a) The release of baselines already exists and is not introduced by the branch; The branch is not repaired.

## Comments

- 2026-10-27: The user decided to use only the example and not the product. MO01 was replaced by: authorization, registration, change of token each 1 time; (a) Use of new proof initialize 1-2 times (page lease, preheated draft session lease); The next two statuspoles will not be added. Run `desktop-e2e-20261027-035558-255` These assertions were adopted.
- The second half of the same operational discovery has expired: waiting after returning to the work area `TID_CHAT_VIEW`, but this test id is on the old ChatView layer `ac897fb5f69`(2026-07-05, earlier than the release of the baseline) deleted and stopped in the " Manufactured" MCP The jobspace was not restored before the configuration failed to read it."The second half of the paragraph is still supported by the old ChatView auxiliary function (`startNewTask`,`sendPrompt`,`waitForChatState`) needs to be moved to the v4 auxiliary function as a whole. Unprocessed, Ben Issue maintains `needs-triage`.
