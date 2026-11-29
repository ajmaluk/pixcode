# CUA Dev node_repl SDK Runtime asset closure

## Goal

CUA no longer has an independent MCP launcher. Desktop Dev only needs to seed the CUA SDK, Skill, and on-demand docs, reusing the shared `node_repl` MCP shared by Browser Use and Computer Use (with the single tool `js`). The native Helper, frame registry, kill switch, input hold, and `possibly_sent` remain held by the shared-host `CuaControlPort`; the phone side can only attach to an existing host.

```text
pnpm dev:desktop
  |
  +-- stage Browser node_repl runtime (the only MCP server)
  +-- stage pixcode-cua SDK/docs/skill (no mcpServers entry)
  `-- build Agent bundle and filesystem seed
          |
          v
      node_repl MCP (3 model tools)
          |
          `-- Worker bootstrap -> agent.computerUse -> local bridge
                              -> CuaControlPort -> BrokerClient -> Helper
```

With no broker/permission, the SDK returns an explicit unavailable; it does not start a separate Helper/CUA runtime in the relay, on the phone side, or per session. The desktop uses `desktop-continuous`; the phone uses `web-remote-replayable`.

## Asset and state boundaries

| Fact                        | Authoritative owner           | Artifact/validation                                                                    |
| --------------------------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| CUA SDK                     | `@pixcode/pixcode-cua-plugin` | `scripts/computer-use-client.mjs` + `scripts/check-sdk.mjs`                            |
| CUA documentation and Skill | producer plugin               | `docs/computer-use.md`, `skills/computer-use/SKILL.md`                                 |
| node_repl MCP               | `@pixcode/browser-use-plugin` | `dist/mcp/server.js` + `scripts/computer-use-client.mjs` (shared host runtime)         |
| CUA runtime/session/frame   | shared-host `CuaControlPort`  | `createComputerUseRuntime()`; isolated by `workspaceKey`/`remoteSessionId`/`sessionId` |
| native capability           | CUA Helper + TCC              | broker token, frame freshness, kill switch, input cleanup                              |

## Constraints that must hold

- The model tool projection of a new session contains only `mcp__node_repl__js`; legacy `mcp__computer-use__*` configuration and the removed `js_reset` / `js_add_node_module_dir` are discarded in bootstrap, and historical transcripts replay read-only.
- Every `js` Worker re-bootstraps the SDK, but does not destroy the shared-host CUA runtime or frame state.
- A node_repl bridge request must carry `workspaceIdentity`, `workspacePath`, `workspaceKey`, `sessionId`, `remoteSessionId`, `turnId`, `traceId`, `clientMode`, and `deliveryKind`; a subagent fails closed at the bridge entry.
- Broker credentials are injected only into the trusted shared node_repl; the plugin host no longer accepts the legacy CUA argv socket entry point.

## Acceptance cases

| Case                   | Verification                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| SDK 30-method contract | The producer manifest/schema correspond one-to-one with the SDK method union                                     |
| Worker rebuild         | Multiple `node_repl js` calls can re-bootstrap while CUA runtime/session state is preserved                      |
| Image result           | The SDK sends the CUA image block into the generic `nodeRepl.emitImage` and does not turn base64 into text       |
| No broker/permission   | Returns an unavailable/permission error and starts no independent MCP/Helper                                     |
| Remote boundary        | Desktop continuous and web remote replayable share the attachment; CUA state is not placed in the relay/snapshot |
| Historical records     | Legacy `mcp__computer-use__*` entries can be viewed but cannot be re-executed or re-injected                     |

## Related implementations

- `apps/pixcode-cli/packages/browser-use-plugin/src/cua-bridge.ts`
- `apps/pixcode-cli/packages/browser-use-plugin/src/mcp/cua-broker.ts`
- `apps/pixcode-cli/packages/browser-use-plugin/src/mcp/server.ts`
- `apps/pixcode-cli/packages/pixcode-cua-plugin/scripts/computer-use-client.mjs`
- `apps/pixcode-cli/packages/bootstrap/src/app/built-in-node-repl.ts`
- `docs/cua/2026-08-24-cua-node-repl-sdk-migration-spec.md`
