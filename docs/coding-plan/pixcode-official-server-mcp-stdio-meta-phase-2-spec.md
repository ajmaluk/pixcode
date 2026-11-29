# PixCode Official Server MCP: stdio Plugins Obtaining Identity Headers via `_meta` (Phase 2, Historical Decision Log)

> Current implementation facts are unified in `pixcode-official-server-mcp-auth-spec.md`. This document retains only the stdio approach's historical background.

- Status: implemented; current facts merged into the unified spec
- Prerequisite: `pixcode-official-server-mcp-client-phase-1-spec.md` (hereafter "phase-1"). This document describes only the delta;
  everything unmentioned (trust judgment caliber, identity-header sets, credential resolution, in-flight deduplication, log constraints) follows phase-1
- Driving need: the `video-agent-kit` plugin's `transcribe` / `tts_generate` must switch to `pixcode-server`'s
  `speech_transcribe` / `speech_synthesize` (group `video_edit`), removing user-configured Volcengine keys

## 1. Goals

Let **stdio**-form Plugin MCP servers also call official Server MCP endpoints as the current user, with credentials never persisted,
never in env, and never invalidated by JWT rotation.

Phase 1 solved only `type:"http"`: hosts inject identity headers per request in fetch wrappers (`official-auth.ts`),
with credentials never entering plugin-controlled processes. stdio cannot take that path — its requests issue from plugins' own processes.

## 2. Why agents cannot simply substitute http official MCP

A natural idea: leave stdio unchanged, declare another `type:"http"` official MCP in the plugin, expose
`speech_transcribe` / `speech_synthesize` as tools to agents, and let models orchestrate themselves.

That path fails this need for reasons unrelated to auth: both tools' audio is `audio_base64` in, `audio_base64` out
(`internal/domain/servermcp/gateway.go`). Once they become agent-visible tools, parameters and results must pass
model context — tens of MiB of base64 on the ASR side, hundreds of KiB on the TTS side. **Calls must therefore happen in processes able to read/write local
files directly**, namely plugins' own stdio servers.

The same reasoning excludes variants where "plugin tools exchange only file paths and agents forward bytes": bytes still pass context.

## 3. Scope

### 3.1 In scope

- `McpStdioServerConfig` supports `auth: { type: "pixcode_official", provider: "jwt_token" }`;
- For stdio servers declaring that auth, **every `tools/call`** carries current identity headers on `params._meta`;
- stdio scenarios' targetOrigin resolution caliber and failure semantics;
- Corresponding Plugin loader parsing, adapter injection, and tests.

### 3.2 Out of scope

- `sse` forms (no corresponding channel; still rejected);
- Injecting identity headers into stdio processes' **env**: env is dead values across process lifetimes, while Plugin MCP servers live whole
  sessions, so JWT rotation inevitably 401s without self-recovery. That is exactly the problem this plan avoids, explicitly rejected;
- Hosts sending plugins' whole HTTP requests on their behalf (credentials never leaving hosts). That is the more thorough direction phase-1 §5.1 residual risk 3 points to,
  but requires hosts forwarding hundreds of MiB of chunked traffic, with mismatched cost/benefit, deferred;
- Server→client reverse custom requests (e.g. `pixcode/officialMcpAuthHeaders`). Freshness is stronger (re-fetchable within single tool calls),
  but Python SDK `send_request` is a typed union; non-standard methods require bypassing to raw JSON-RPC layers
  with self-managed ids, and other MCP hosts uniformly Method-not-found. Not done in Phase 2; see §7 known gaps;
- Backend changes. Zero `pixcode-server` changes.

## 4. Configuration contract

```json
{
  "mcpServers": {
    "video-edit": {
      "type": "stdio",
      "command": "python3",
      "args": ["${CLAUDE_PLUGIN_ROOT}/mcp/video_edit_server.py"],
      "auth": { "type": "pixcode_official", "provider": "jwt_token" },
      "timeoutMs": 900000
    }
  }
}
```

- Strict `auth` parsing fully reuses phase-1 §4.2's `parsePixCodeOfficialAuth`: exact values, case-sensitive,
  no aliases, with malformed shapes yielding `plugin_mcp_server_disabled`;
- **stdio has no `url`**, hence no "plugin-declared origins". That is tightening, not a defect: see §5;
- `oauth` coexisting with `pixcode_official` remains a configuration error (stdio never supported oauth; invalid declarations reject together);
- `official` provenance is still host-generated (`pluginId` / `mcpKey` / `source`), overriding anything written in `.mcp.json`;
- Static reserved-header blacklists (phase-1 §5.2) do not apply to stdio — it has no `headers` fields. stdio `env` is **not** blacklisted:
  plugins carrying third-party credentials through env is existing legal usage (e.g. degradation fallback paths), unrelated to identity-header injection channels.

## 5. Trust model: origins no longer come from configuration

Phase-1 judgment is "`URL.origin` === runtime PixCode API origin". stdio has no URLs, changing to:

```text
targetOrigin := resolveRuntimePixCodeEndpointOrigin(env) # The client resolves by itself and does not read any plug-in configuration
```

Caliber matches `pixcode-protocol-entrypoint.ts`'s existing 4 call sites (`PIXCODE_BASE_URL` issued authoritatively by host
`resolveSpawnEnv`; see commit `9c9d1683`).

**Why this is stricter than http paths**: on http paths plugins can write urls, and judgment's role is "blocking them back to official origins";
on stdio paths plugins have no channel to express origins at all, so identity headers can only resolve as "credentials for the current PixCode API origin".
`isOfficialMcpOriginTrusted` calls remain (the same `@pixcode/shared` implementation), degenerating to
tautological assertions — **still called**, because it simultaneously validates https and username/password absence, and dev loopback switches
(`PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS`) must keep working.

Host-side secondary validation (`pixcodeAgentService` validating triples with the same registry **before** reading credentials) stays unchanged:
agent-reported `targetOrigin` is the value agents resolved themselves; misses yield `official_mcp_origin_untrusted`
with `resolveHeaders` at zero calls.

**New residual risk**: all three phase-1 residual risks continue, plus one — **identity headers enter plugin process memory**.
On http paths credentials appear only in agent processes' fetch wrappers, unreachable to plugins; on stdio paths plugins read plaintext
`Authorization`, usable against other addresses. That is the same class as phase-1 §5.1 residual risks 2/3 (anyone able to run code in plugins
could already read the same credentials under `~/.pixcode`), so positioning remains **defense in depth**, not defense against compromised plugins.
Full resolution requires §3.2's "host sends on behalf" direction.

## 6. Delivery channel: reuse the existing `_meta` injection point

`callTool` in `adapters/src/mcp/index.ts` already writes
`_meta = mcpRequestMeta(trace, runtimeScope)` (trace_id / session_id / runtime_scope) on every `tools/call`. Identity headers ride that
same trip, adding no channels, ports, tokens, or listening surfaces, with remote attach scenarios working likewise.

### 6.1 Payload shape

Namespace keys only, no flat keys (unlike `com.pixcode/request-context`'s flat+namespace dual writes — identity headers
need no existing-consumer compatibility, and fewer appearances mean fewer leak surfaces):

```json
{
  "_meta": {
    "com.pixcode/official-mcp-auth": {
      "ok": true,
      "headers": {
        "Authorization": "Bearer <jwt>",
        "X-Account-Authorization": "Bearer <maas-jwt>",
        "Account-Target-Type": "TEAM",
        "Account-Organization": "<org-id>",
        "Account-Project": "<project-id>"
      }
    }
  }
}
```

Failure:

```json
{
  "_meta": {
    "com.pixcode/official-mcp-auth": { "ok": false, "reason": "official_auth_plan_required" }
  }
}
```

- `headers` key sets, Team pair atomicity, and `Account-Target-Type` values all come from
  `buildOfficialMcpAuthHeaders` single-point production, same-source as http paths (phase-1 §6.1);
- `reason` uses `OfficialMcpAuthFailureReason` enums, never free text (text-based branching prohibited);
- That key appears **only** on requests to stdio servers declaring `pixcode_official`. Ordinary stdio servers' `_meta`
  must never contain it — otherwise identity headers broadcast to arbitrary third-party plugins.

### 6.2 Freshness

`resolveHeaders` is called before **every** `tools/call` dispatch, so each tool call receives freshly resolved credentials;
phase-1 §6.2.1's in-flight deduplication and "no time-dimension caching" remain in effect.

**Known window**: during long single tool calls (e.g. 2-hour video transcription issuing dozens of HTTP requests in one call),
plugins cannot re-fetch after mid-call JWT rotation. Agreement: on 401, plugins **do not retry**, reporting
`official_auth_rejected` directly to agents, with agents retrying whole tool calls for new headers. Plugins must therefore mark 401s
non-retryable, avoiding spinning on old headers.

### 6.3 Failure semantics: **intentionally different** from http paths

Phase-1 §6.3.3 is fully fail-closed for http. stdio paths instead **deliver `{ok:false, reason}` anyway**,
because their risk surfaces differ:

- http path pass-through = anonymous requests truly hitting official endpoints, requiring fail-closed;
- stdio plugins without headers **never call official endpoints at all** (taking their own fallback paths or erroring directly), so no
  anonymous requests exist; conversely, giving reasons to plugins lets them present "not signed in" vs "no Coding Plan" truthfully to users,
  rather than silently degrading to inexplicable failures.

Therefore:

| Situation                                   | Delivered                                            | Agent side                                   |
| ------------------------------------------- | ---------------------------------------------------- | -------------------------------------------- |
| Host auth port unavailable (standalone CLI) | `{ok:false, reason:"official_auth_unavailable"}`     | Connections stay normal; only that key fails |
| Not signed in / no selected connection      | `{ok:false, reason:"official_auth_unavailable"}`     | Same                                         |
| Start Plan or no Coding Plan key            | `{ok:false, reason:"official_auth_plan_required"}`   | Same                                         |
| Host secondary validation miss              | `{ok:false, reason:"official_mcp_origin_untrusted"}` | Same, zero credential reads                  |

Note "connections stay normal" also differs from http paths' "connections marked failed": stdio servers usually host many tools unrelated to
official MCP (`video-edit` has 30+), and marking whole servers failed over unavailable identity headers would harm
them. Identity-header availability is a **per-tool-call** property, not a connection property.

### 6.4 OAuth isolation

Phase-1 §6.3.1's short-circuit (`resolveAuthorizationCodeOAuthConfig` returning undefined on `pixcode_official`)
holds naturally for stdio (stdio never takes OAuth branches), but existing `isOfficialAuthConfig(config)` short-circuit points must not be bypassed by new
stdio branches.

### 6.5 Logs

Follow phase-1 §5.2 and `official-auth.ts:summarizeIdentityHeaders`: record only header **names**,
`Account-Target-Type`, pairing, and failure classification; **never** header values, JWTs, or Coding Plan keys, and never
write full `_meta` into any logs (existing `describeJsonRpc` takes only structural fields, never `params.arguments`;
new fields must not break that constraint).

## 7. Implementation placement

| Responsibility                                       | File                                                                                                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| stdio configuration types                            | `apps/pixcode-cli/packages/contracts/src/interfaces/mcp.port.ts` (`McpStdioServerConfig` gains `auth?` / `official?`)                                               |
| Plugin loader parsing                                | `apps/pixcode-cli/packages/adapters/src/plugins/mcp.ts` (`officialAuth && type !== "http"` changes to rejecting only `sse`; stdio branches carry auth + provenance) |
| Identity-header resolution and injection             | `apps/pixcode-cli/packages/adapters/src/mcp/index.ts` (`callTool` `_meta` injection points; `mcpRequestMeta` parameter expansion)                                   |
| Credential resolution / identity-header construction | Reuse `packages/services/src/official-mcp/officialMcpCredentials.ts`, zero changes                                                                                  |
| Trust judgment                                       | Reuse `packages/shared/src/official-mcp-auth.ts`, zero changes                                                                                                      |
| Host secondary validation                            | Reuse `packages/services/src/pixcode-agent/pixcodeAgentService.ts`, zero changes                                                                                    |

No `SANITIZED_RUNTIME_ENV_KEYS` changes needed: identity headers never enter env, with no new subprocess leak surfaces.

## 8. Acceptance criteria

- stdio Plugin MCP declaring `auth` loads normally, with host-generated `official` provenance unforgeable through `.mcp.json`;
- `sse` + `pixcode_official` is still rejected with `plugin_mcp_server_disabled`;
- On every `tools/call` to that server, `_meta["com.pixcode/official-mcp-auth"].headers` contains phase-1 §6.1's
  specified header sets; Team scenarios pair org/project;
- On `resolveHeaders` failure, `{ok:false, reason:<enum>}` delivers **without** `headers` keys; connections never mark failed;
- Ordinary stdio servers' `_meta` never contains that key;
- No header values appear in logs;
- `pnpm lint`, `pnpm typecheck`, and `pnpm test` pass; `packages/ui` zero changes.

## 9. Known gaps

1. §6.2's single long-run window. Full resolution needs §3.2 reverse custom requests or host-on-behalf sending; this phase covers it with "401 no-retry +
   agent-layer retry";
2. Identity headers entering plugin processes (§5's new residual risk). Positioned as defense in depth, with mitigation depending on server entitlement and quota validation;
3. `_meta` delivers with **all** that server's tool calls, not only tools truly needing it. Tightening requires
   configuration-declared tool allowlists; current judgment finds insufficient benefit (within one process, granularity tightening changes no leak surfaces).
