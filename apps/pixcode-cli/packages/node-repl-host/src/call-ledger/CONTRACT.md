# node_repl calls the ledger

Spec: `apps/pixcode-cli/docs/design/v2/tool/20-node-repl-call-ledger.md`.

```text
tools/call → ledger.open(requestMeta) → token (passed to Worker via workerData)
CUA broker / browser proxy broker receives the request → ledger.resolve(token) → session information is taken from the entry, and facts are written into the entry
toMcpRunResult(run, facts) → trusted key only takes facts
tools/call ends → close(): subsequent requests with this token will be rejected.
```

- The ledger is the only source of credible facts for this call; the result message sent by the Worker is only regarded as content, not as fact.
- Facts include CUA target applications, browser screenshots, and session capabilities tags using `browserUse` / `computerUse`: The broker receives a request with a valid token, regardless of success or failure (`docs/design/v2/model/session-features-header.md`).
-Token is called one at a time and is only valid while the entry is open; the cell only gets its own token.
- The broker only uses the `requestMeta` of the entry (MCP request from core) to construct the session information, and does not accept the value self-reported by the Worker.
- The browser agent only forwards and records successful screenshots without changing the upstream verification and errors; the cost of reading rows increases linearly with the amount of data (the main thread is shared by all sessions).
- Known gap: cells can affect the main thread through `node:inspector`, and the ledger only prevents impersonation of Worker result messages (see the specification "Trust Boundary").

The behavioral regression is located in `test/call-ledger/` and the CUA broker side is located in `test/cua-bridge.test.ts`.
