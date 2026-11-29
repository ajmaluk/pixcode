# PixCode official plugin command authentication specification

> Status: current implementation facts (2026-10-21)
>
> The identity source when command-line tools in official plugins (currently only PixCode Sites' `pixcode-site`) call the PixCode API.
> For Agent-side endpoint behavior and environment variables, see `apps/pixcode-cli/docs/design/v2/official-command-endpoint.md`;
> for official MCP authentication, see [pixcode-official-server-mcp-auth-spec.md](pixcode-official-server-mcp-auth-spec.md).
> Both share the Host's credential resolution.

## 1. Identity and responsibilities

- A plugin command runs in the user session's Bash, and any process in the same session can read its environment variables, so it **holds no credentials**: neither the PixCode JWT nor the MaaS JWT enters the command process's env, arguments, or files.
- The Agent starts a local endpoint and the command sends requests to it; the endpoint allows only that plugin's API prefix (for Sites, `/api/v1/sites/*`), fetches identity headers from the Host per request, adds `X-PixCode-App-Version`, and forwards to the PixCode API.
- The Host remains the sole credential authority, issuing through the existing reverse request `interaction/requestOfficialMcpAuthHeaders`:

```text
pixcode-site ──session token──▶ Agent endpoint ──requestOfficialMcpAuthHeaders(consumer=plugin-command)──▶ Host
     ▲                            │                                                                  │
     └──────── response streamed back as-is ◀──── adds identity headers, forwards to PixCode API ◀──────────────── identity headers (used only for this forwarding)
```

## 2. Protocol

The request parameters of `interaction/requestOfficialMcpAuthHeaders` gain an optional `consumer`:

| consumer               | mcpKey              | Credential resolution                                                                                |
| ---------------------- | ------------------- | ---------------------------------------------------------------------------------------------------- |
| omitted / `mcp-server` | required            | Existing rule: when the selected Coding Plan has no valid plan, return `official_auth_plan_required` |
| `plugin-command`       | must not be carried | Plan optional: see Section 3                                                                         |

- The schema remains strict; `plugin-command` carrying `mcpKey` and `mcp-server` missing `mcpKey` are both rejected as parameter errors and trigger no credential resolution.
- Legacy Agents send no `consumer`; behavior is unchanged.
- The Host's trust validation looks only at `targetOrigin`; `pluginId` / `mcpKey` serve logging only.
- The first-issuance log follows the official MCP format, additionally recording `consumer`.

## 3. Plan-optional resolution

Sites' free tier does not require a Coding Plan; the command needs only a login identity. When a plan exists, the MaaS JWT is still carried, and the server determines the tier from it.

- When the selected Coding Plan has no valid plan (expired, type mismatch), `plugin-command` falls back to a result carrying only the PixCode JWT.
- Before falling back, the identity snapshot is re-read; if the identity changes during resolution, a new round starts and two identity generations are not spliced.
- Not logged in, a missing MaaS JWT, or a login family mismatching the selected plan still returns `official_auth_unavailable`.
- The two modes merge in-flight requests separately and do not reuse each other's results.

## 4. Acceptance invariants

| ID          | Scenario                                           | Assertion                                                                                         |
| ----------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| OPC-AUTH-1  | A valid Coding Plan exists                         | The command request carries the PixCode JWT and the MaaS JWT                                      |
| OPC-AUTH-2  | Logged in, plan invalid or no plan selected        | Only the PixCode JWT is carried; `mcp-server` still returns `official_auth_plan_required`         |
| OPC-AUTH-3  | Not logged in / family mismatch / MaaS JWT missing | `official_auth_unavailable`; the endpoint returns a bodyless 401 (error header `unauthenticated`) |
| OPC-AUTH-4  | Identity rotation during resolution                | No spliced two-generation identity is sent                                                        |
| OPC-PROTO-1 | Illegal consumer and mcpKey combination            | Parameter error; no credential resolution is triggered                                            |

Corresponding tests: `packages/shared/test/officialMcpAuthProtocol.test.ts`, `packages/services/test/officialMcpCredentials.test.ts`, `packages/services/test/officialMcpAuthRemoteRouting.test.ts`.
