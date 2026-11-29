# PixCode Official Server MCP: Composer Hints When Unavailable (Quota Exhausted / No Coding Plan Entitlement) Spec

- Status: T1 (server error codes → composer hints) implemented; T2 (local classification for sign-out-to-API-Key) not implemented, see §10.2
- Current unified auth and scope facts are in `pixcode-official-server-mcp-auth-spec.md`; this document maintains only quota/banner product behavior.
- Prerequisite: `pixcode-official-server-mcp-client-phase-1-spec.md` (hereafter "phase-1"). Trust judgment caliber, identity-header sets,
  credential resolution, and failure classification all follow phase-1 without repetition here
- Repositories involved: `z-code` (client) and `pixcode-server` (server), sharing one tool error code set
- Driving need: official Server MCP has entitlement thresholds and daily quotas. When either fails, users get no interface explanation,
  seeing only the model say "tool call failed" and guessing themselves
- Line numbers come from 2026-08-20 staging, for localization only, drifting with code; §4's contract follows the server's
  `internal/domain/servermcp/toolerror.go`

## 1. Goals

When official Server MCP is unavailable due to **insufficient entitlement** or **exhausted daily quota**, show one readable hint above the composer,
stating which cause, which quota kind, and when recovery happens, with upgrade entries on insufficient entitlement.

Form reuses the existing `ConversationQuotaBanner` — the quota hint Coding Plan users currently see.

## 2. Current state: why nothing displays now

### 2.1 Both server failures are text-only

Every official MCP tool call passes `Service.authorize` (`internal/domain/servermcp/service.go:155`):

1. `CheckEligibility` — returns `ErrCodingPlanRequired` without usable Coding Plan
   (`internal/domain/servermcp/billing.go:58`);
2. `CheckQuota` — returns `ErrQuotaExceeded` when daily bucket quotas exhaust
   (`internal/domain/servermcp/quota.go:63`).

Both are flattened by `fmt.Errorf` into strings and wrapped layer by layer, with the final 5 local tool handlers directly
`return nil, nil, fmt.Errorf(...)` (`internal/interfaces/web/controller/mcp_controller.go`).
go-sdk at `mcp/server.go:381` wraps handler-returned ordinary errors into
`CallToolResult{IsError: true}` + plain-text content.

Result: **clients receive only free text**, without error codes, bucket names, or recovery times — fields that all existed in
`CheckQuota` (`used` / `limit` / `conf.NextRefreshAt(now)`), merely stringified away.

### 2.2 Clients cannot obtain "error states"

MCP in-band `isError: true` counts as **successful execution** CLI-side: `turn-tools.ts:269` passes `isError` only to
model messages, with `result.success` still `true`. v4 `toolCall` rows are therefore `status: "success"`
without `error.code`.

⇒ Hints cannot depend on row error states, only on **structured markers carried by tool results themselves**.

### 2.3 The "sign out to API Key" path never sends requests

This is the second scenario to cover, and the easiest to miss:

Users first sign in with Coding Plan and configure official MCP, then sign out to API Keys. At that point
`resolveOfficialMcpCredentials` (`packages/services/src/official-mcp/officialMcpCredentials.ts:173`)
judges `official_auth_plan_required` and, per phase-1 §6.3.3, **sends not one byte**; official MCP connections fail,
tools never enter registries, and models cannot call them.

⇒ Server entitlement error codes **never reach clients** on that path. And that failure classification currently writes only to logs
(`apps/pixcode-cli/packages/adapters/src/mcp/index.ts:898`), never entering `McpServerStatus`, unreachable to the UI.

### 2.4 MCP routes do not verify plans

`internal/interfaces/web/router.go:163` uses `WithCodingPlanContext()` — parsing identity headers only, **without verification**,
returning 400 directly on missing headers (`/api/v1/mcp/usage` uses verifier-bearing `WithCodingPlan`). Plan failures are intercepted inside tool calls
by `CheckEligibility` as in-band isError, not HTTP errors.

### 2.5 Banners have ready paradigms

`provider-limited` (`packages/ui/src/v4/sessionQuotaBannerState.ts:198`) is exactly the "display backend messages directly +
dismissible" implementation; new kinds copy it without new UI components.

## 3. Scope

### 3.1 In scope

- Servers type both failure kinds and carry structured markers on tool results;
- Clients parse those markers through tool result display → v4 rows → banners;
- Clients elevate local `official_auth_plan_required` classification into MCP status, covering §2.3 scenarios;
- Bilingual copy, deduplication and priority rules, and corresponding tests.

### 3.2 Out of scope

- Blocking input (`blocksSubmit` stays `false`): MCP unavailability does not affect model conversation;
- Quota numeric display: composer popovers already have MCP quota cells; this document does only "unavailable" hints;
- Server quota policies themselves (bucket division, per-tier quotas);
- Interfaces beyond v4 `SessionPane` (existing quota banners also live only there).

## 4. Protocol contract: `error_code` in tool error content

> This section is corrected per the server's 2026-08-20 implementation. Design drafts once assumed markers sat on `CallToolResult._meta`'s
> `com.pixcode/mcp-unavailable` key; servers finally chose rendering them into **tool error content JSON text**,
> and clients implement the latter.

### 4.1 Form

Server `ToolError.Error()` in `internal/domain/servermcp/toolerror.go` outputs one JSON line, delivered as
tool error text content (`IsError: true`):

```json
{
  "error_code": "quota_exceeded",
  "message": "daily quota exceeded for bucket search_image (5/5), retry tomorrow or upgrade your coding plan",
  "request_id": "..."
}
```

Two production paths: local tool handlers return `ToolErrorFor(err, requestID)` (go-sdk wraps ordinary errors into
`IsError` results), and upstream forwarding constructs same-shaped results directly with `ToolErrorResult`.

### 4.2 Codes

| code                   | Meaning                                                        | Client behavior                                                                    |
| ---------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `quota_exceeded`       | Daily bucket quota exhausted / no usable quota                 | Hint "today's quota is used up", dismissible, no action                            |
| `coding_plan_required` | No usable Coding Plan (missing context or failed verification) | Hint "Coding Plan required", dismissible, with upgrade entries                     |
| `internal_error`       | Fallback mask for all other failures                           | **Unrecognized, no hint** — details only in server logs, users cannot self-resolve |

### 4.3 Agreements

- `error_code` is the sole branching basis. **No copy-matching fallback**: that would silently break when servers change one sentence;
- `message` is English, for logs and troubleshooting only. Interface copy always uses i18n, so clients never move it onto banners
  (unlike `provider-limited`, whose messages are Chinese business copy);
- `request_id` reconciles with server logs;
- Strict parsing: must be JSON objects with `error_code` hitting known codes, otherwise ignored wholesale;
- Single declaration point: `OFFICIAL_MCP_TOOL_ERROR_CODES` and `parseOfficialMcpToolError` in `packages/shared/src/official-mcp-tool-error.ts`,
  consumed by CLI core, v4 row schema, and UI, avoiding one side recognizing new codes while another
  drops them.
- Clients encountering unknown `code`s, missing fields, or type mismatches **ignore wholesale**, without fallback guessing or hints;
- `IsError` stays `true` and `content` keeps the same text — model-side behavior unchanged, markers are only additional information.

## 5. Server implementation (`pixcode-server`, completed)

### 5.1 `ToolError` unified carrying

`internal/domain/servermcp/toolerror.go`:

- `ToolError{Code, Message, RequestID}`, with `Error()` rendering §4.1 JSON; `Unwrap()` returns internal
  sentinels (`ErrQuotaExceeded` / `ErrCodingPlanRequired`), preserving `errors.Is` semantics
  without exposing internal error chains to clients;
- `ToolErrorFor(err, requestID)` maps service errors to client-visible forms: existing `ToolError`s pass through directly
  (with request ids filled), two sentinels map to corresponding codes, and **everything else** (upstream, gateway, infrastructure failures)
  masks uniformly as `internal_error`, with details only in server logs;
- `ToolErrorResult(err, requestID)` serves bare handlers (upstream forwarding), constructing `IsError` results directly.

### 5.2 Interception points

- `CheckQuota` (`quota.go`) returns `ToolError{Code: quota_exceeded}` in three cases: buckets without ownership,
  tiers without quota, and daily exhaustion (copy includes bucket names and used/limit);
- `CheckEligibility` (`billing.go`) returns `ToolError{Code: coding_plan_required}` in two cases:
  missing Coding Plan context, failed verification;
- All 5 local tool handlers and upstream forwarding are connected (`mcp_controller.go`).

### 5.3 Fields clients do not use

Server copy carries bucket names and used/limit, but **no** `next_refresh_at`. Interfaces therefore promise no concrete recovery moments,
saying only "recovers tomorrow" — natural-day reset is guaranteed by `QuotaConfig.NextRefreshAt`, with precise reset dates viewable in composer popovers' MCP quota
cells.

## 6. Client implementation (`z-code`, T1 completed)

| Trigger source | Scenario                                                           | Signal                              | Status                     |
| -------------- | ------------------------------------------------------------------ | ----------------------------------- | -------------------------- |
| T1             | Credentials present, requests sent: quota exhausted / plan invalid | `error_code` in tool error content  | Implemented                |
| T2             | Signed out to API Key, not signed in: requests never send          | Local `official_auth_plan_required` | Not implemented, see §10.2 |

### 6.1 Single contract declaration point

`packages/shared/src/official-mcp-tool-error.ts`: `OFFICIAL_MCP_TOOL_ERROR_CODES` and
`parseOfficialMcpToolError`. Shared placement serves three consumers in different packages from one source — CLI core (parsing results),
v4 row schema (validating codes), and UI (deciding copy and actions by code).

`McpToolDescriptor` gains `official?: boolean` (see §6.2).

### 6.2 Trust only http official MCP (security-relevant, non-omittable)

Without source judgment, **any MCP server could stuff the same payload into results, forging Coding Plan hints**.
Credentials would not leak, but users would be misled into buying/upgrading plans.

The criterion is **who produced results**, not "which plugin" (SG-02 correction):

| Form                                   | Result producer                                                                                | Can forge `error_code`                                                                           | Marked |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------ |
| `http` + `auth.type=pixcode_official`  | PixCode backend (live connections imply per-request origin validation passed with fail-closed) | Cannot — plugins can only send requests to real PixCode; response bodies are not theirs to write | ✓      |
| `stdio` + `auth.type=pixcode_official` | Plugin processes themselves                                                                    | **Can**, arbitrary strings                                                                       | ✗      |
| Other                                  | Third-party servers                                                                            | Can                                                                                              | ✗      |

**Deliberately not judged by "whether plugins come from the official marketplace"**: that would directly break official plugins from non-official install sources (local self-tests,
pixcode-plugins-test), and it is no real barrier either (see `isOfficialMcpOriginTrusted`'s
"known residual risks" section).

Known cost: stdio official plugins' (video-agent-kit) failures no longer trigger hints. No real capability loss — it outputs its
own error copy (`[ERROR] pixcode_speech transcription failed: …`), never matching
`parseOfficialMcpToolError`'s strict parsing anyway. If stdio later must pass through server structured failures, a separate
host-endorsed channel is needed rather than relaxing this.

- `apps/pixcode-cli/packages/adapters/src/mcp/index.ts`: `normalizeMcpToolDescriptor` call sites pass official by
  `config.type === "http" && config.auth?.type === PIXCODE_OFFICIAL_MCP_AUTH_TYPE`;
  `descriptor.ts` passes through;
- `apps/pixcode-cli/packages/core/src/mcp/index.ts` carries markers into `mcpPresentation`;
- `mcpPresentation` in `core/src/tool/types.ts` gains the field in sync.

### 6.3 Result-level display → v4 rows

- `core/src/tool/executor/result-display.ts`: `createMcpToolDisplay` gains optional `output` parameters;
  for official sources it reads `error_code` from `output.content` text blocks, appending `unavailable: { code }` to `mcp_tool` displays on hits. `createToolResultDisplay` passes results through (`call-runner.ts` already
  calls it with `output`, no caller changes
  needed);
- **Two `.strict()` schemas gain the same field in sync**, or rows get validation-rejected:
  `apps/pixcode-cli/packages/contracts/src/tools/tool-result-metadata.ts` (`mcpToolResultDisplayPayloadSchema`)
  and `packages/shared/src/pixcode-protocol-v4/rows.ts` (`toolCallMcpDisplaySchema`); both code
  enums come from §6.1's single declaration;
- `product-projection.ts` already passes `payload.result.display` wholesale into `toolCall` rows, with zero projection-layer changes.

### 6.4 Banner

- `packages/ui/src/v4/mcpUnavailableBannerNotice.ts`: `resolveMcpUnavailableNoticeInPartition(partition)` produces `{ code, serverName, toolName, rowId }` from the window's
  **latest** `mcp_tool` row carrying `display.unavailable`.
  Latest rather than first: one session may hit quota first, then switch connections and hit entitlement; hints follow the most recent facts; input is rows'
  "history + tail turn" partition, with results equal to whole-window reverse scans (see "per-frame derivation cost" in `docs/ui/chat-virtual-scroll.md`);
- `sessionQuotaBannerState.ts`: new kinds `mcp-quota-exhausted` / `mcp-plan-required`,
  **inserted after `provider-limited` and before Start-Plan-only early exits** (Coding Plan sessions always hit that early exit,
  so placing after it would never take effect); new `mcpServerName` / `mcpNoticeRowId` state fields, the latter entering dismiss keys;
- `ConversationQuotaBanner.tsx`: two `MESSAGE_IDS` mappings, with `server` passed as copy variables;
- `useV4SessionQuotaBanner.ts`: new `mcpUnavailableNotice` parameter (resolved by callers from rows — it is session
  event projection, unrelated to entitlement services, never fetched inside that hook);
- `SessionPane.tsx`: `useMemo` resolves notices into the hook. Render conditions unchanged — composer errors still take
  precedence.

## 7. Display spec

| Item              | `mcp-quota-exhausted`                                                        | `mcp-plan-required`                                                                 |
| ----------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Copy              | `chat.quota.mcp.quotaExhausted` (names the server, states tomorrow recovery) | `chat.quota.mcp.codingPlanRequired` (names the server, states Coding Plan required) |
| Action            | None (await natural-day reset)                                               | Reuse the banner's existing `onUpgrade` (Coding Plan upgrade/purchase dialog)       |
| Dismissible       | Yes                                                                          | Yes                                                                                 |
| Blocks input      | No                                                                           | No                                                                                  |
| Priority          | 6                                                                            | 8, both below all model-quota kinds                                                 |
| Deduplication key | `kind` + `serverName` + `rowId`                                              | Same                                                                                |

Two hard requirements:

- **Priority below model-quota kinds**: model quota exhaustion directly affects conversation itself and must not be blocked by MCP hints;
- **Copy uses i18n, not server messages**. Unlike `provider-limited`: the latter's messages are Chinese business
  copy, directly displayable; official MCP messages are English (`daily quota exceeded for bucket ...`),
  unacceptable displayed directly in Chinese interfaces. Server messages go only to logs.

Deduplication keys carrying `rowId` mean: after dismissing once, the same call never re-prompts, while later new failed calls re-prompt;
switching MCP servers also re-prompts.

i18n keys are complete in en-US / zh-CN pairs.

## 8. Tests

Server: `toolerror_test.go` covers code mapping and `internal_error` masking. Client:

- Shared: `packages/shared/test/officialMcpToolError.test.ts` — normal parsing, optional-field defaults,
  `internal_error` and unknown codes unrecognized, non-JSON text without copy fallback;
- Core: `apps/pixcode-cli/packages/core/tests/tool-result-display.test.ts` — both codes produced through
  strict schemas, **non-official sources must be ignored**, unknown codes / non-JSON / successful results produce no markers;
- UI: `packages/ui/test/v4SessionQuotaBannerState.test.ts` — code branching, no input blocking,
  higher model-quota kind priority, dismiss keys following server and rowId, `resolveMcpUnavailableNotice`
  taking the latest.

## 9. Acceptance

1. Server: `go test ./internal/domain/servermcp/... ./internal/interfaces/web/controller/...`;
2. Client: `pnpm typecheck` (two strict schemas changed; mind cross-package compilation) + `pnpm lint` + the vitest above;
3. **Quota**: configure one bucket's daily quota small (`internal/config` mcp quota configuration) → run servers locally →
   call that bucket's official MCP tools in PixCode past limits → hints appear above the composer naming the server; after dismissal, no repeats;
   triggering another new failure re-prompts;
4. **Entitlement**: fail `CheckEligibility` (remove Coding Plan context or fail verification) → hints switch to
   "Coding Plan required" with upgrade entries;
5. **Forgery validation**: use local third-party MCP (`scripts/dev-official-mcp-server.mjs` configured as non-official auth) returning
   the same `{"error_code":"quota_exceeded"}` in results, confirming banners do **not** appear.

## 10. Known gaps and tradeoffs

1. **`rows.window` is a window view**: after sessions scroll far, old markers may leave windows and banners disappear with them.
   Just-occurred calls are always in-window, acceptable; strict retention would require elevating to session-level state rather than row fields.
2. **T2 (sign-out to API Key) is not implemented**. On that path clients locally judge `official_auth_plan_required` with
   requests never sent, so server codes never reach clients; covering it requires elevating that classification from logs into `McpServerStatus`
   with UI fallback to it. The cost is one dismissible prompt per new session in API Key mode; product decides whether to build it.
3. **MCP in-band `isError` keeps row `status: "success"`** (current state unchanged), and banners do not take over
   composer errors — independent information channels.
4. **`internal_error` prompts nothing**. It is the server's fallback mask for all other failures, unresolvable by users.
5. **Servers send no `next_refresh_at`**, so copy says only "recovers tomorrow" without promising moments. Precise reset dates are viewable in
   composer popovers' MCP quota cells.
6. **Official markers must survive the whole chain**: Plugin configuration → descriptor → `mcpPresentation` → display construction points;
   losing any link degrades to "any MCP can forge Coding Plan hints". Changes there must preserve that invariant.
