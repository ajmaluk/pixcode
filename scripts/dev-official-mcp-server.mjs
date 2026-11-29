#!/usr/bin/env node
/*
 * Fake official Server MCP (Streamable HTTP) for local self-testing.
 *
 * Purpose: Verify that a running PixCode instance sends the expected official MCP identity headers—including
 * the current login JWT, selected Coding Plan key, Account-Target-Type, and organization/project for Team mode.
 * Also tracks the protocol lifecycle (initialize / initialized / tools/list / tools/call), printing the outcome
 * of every step, failure reasons, and tool call arguments/results.
 *
 * Usage:
 *   node scripts/dev-official-mcp-server.mjs [--port 3999]
 *        [--mode ok|401|403|redirect|tool-quota|tool-plan-required]
 *        [--fail-on all|initialize|tools/call]
 *        [--mcp-path /api/v1/mcp/server/image_search]
 *
 * Routing intentionally mirrors pixcode-server (`POST /api/v1/mcp/server/:mcp_group`, gin): unmatched paths
 * return 404, and paths with a trailing slash return 307. This reproduces both common production pitfalls
 * (missing :mcp_group segment, extra trailing slash) locally.
 *
 * Listens only on 127.0.0.1 and is not part of any release artifact.
 */
import { createServer } from "node:http";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    port: { default: "3999", short: "p", type: "string" },
    // Matches the real production endpoint shape: /api/v1/mcp/server/:mcp_group. image_search is currently
    // the only registered group on the server (MCPGroupTools in pixcode-server internal/domain/servermcp/service.go).
    "mcp-path": { default: "/api/v1/mcp/server/image_search", type: "string" },
    // Fault injection: verifies failure classification from spec §6.3.3.
    //   ok                  normal
    //   401                 credentials rejected    -> official_auth_rejected (observe "retry at most once")
    //   403                 plan/permission denied  -> official_auth_forbidden (no retry)
    //   redirect            302                     -> official_auth_redirect_blocked (do not follow)
    //   tool-quota          HTTP 200, but tools/call returns in-band "quota exceeded" (isError + error_code)
    //   tool-plan-required  same as above, but error_code=coding_plan_required (no usable Coding Plan)
    mode: { default: "ok", type: "string" },
    // Scope: all (default) | initialize | tools/call
    //   initialize  -> simulates "no quota discovered on connect"
    //   tools/call  -> simulates "connected, quota exhausted on tool call"
    "fail-on": { default: "all", type: "string" },
    // Artificially delay tools/call by N milliseconds to reproduce "slow upstream gateway causes client timeout".
    // Set greater than .mcp.json timeoutMs to reliably trigger client timeout.
    "delay-ms": { default: "0", type: "string" },
  },
});
const port = Number(values.port);
const control = {
  delayMs: Number(values["delay-ms"]),
  failOn: String(values["fail-on"]),
  mode: String(values.mode),
};
// Normalize: strip trailing slashes for canonical path; trailing-slash requests return 307 (matching gin behavior).
const MCP_PATH = String(values["mcp-path"]).replace(/\/+$/, "") || "/";

const VALID_MODES = new Set(["ok", "401", "403", "redirect", "tool-quota", "tool-plan-required"]);
const VALID_FAIL_ON = new Set(["all", "initialize", "tools/call"]);
if (!VALID_MODES.has(control.mode) || !VALID_FAIL_ON.has(control.failOn)) {
  console.error(
    `Invalid arguments: mode=${control.mode} fail-on=${control.failOn}\n` +
      `mode in {${[...VALID_MODES].join(", ")}}, fail-on in {${[...VALID_FAIL_ON].join(", ")}}`,
  );
  process.exit(1);
}

const DEFAULT_PROTOCOL_VERSION = "2025-06-18";
const TOOL_NAME = "dev_echo_identity";
const PLUGIN_NAME = "dev-official-mcp";
const MCP_KEY = "dev-search";
const QUALIFIED_TOOL_NAME = `mcp__plugin_${PLUGIN_NAME}_${MCP_KEY}__${TOOL_NAME}`;

// In-band failure result text, field-for-field identical to production: pixcode-server's ToolError.Error() renders
// a single-line JSON string; the client only inspects error_code to show the banner above the input box
// (quota-banner spec §4). Shape mismatch would cause local prompts to differ from production.
const IN_BAND_TOOL_FAILURES = {
  "tool-quota": {
    error_code: "quota_exceeded",
    message:
      "daily quota exceeded for bucket search_image (5/5), retry tomorrow or upgrade your coding plan",
  },
  "tool-plan-required": {
    error_code: "coding_plan_required",
    message:
      "a coding plan is required to use MCP tools, please purchase or configure a coding plan and retry",
  },
};

const IDENTITY_HEADERS = [
  "authorization",
  "x-account-authorization",
  "account-target-type",
  "account-organization",
  "account-project",
  // Deprecated legacy credential channel. Kept listed so "the client is still sending it" is immediately visible
  // during self-testing—sending both headers causes the server to additionally validate API key ownership, so one expired key 403s the whole request.
  "x-coding-plan-api-key",
];

/**
 * Only the two JWTs and the legacy Coding Plan key are secrets and must be redacted (first/last 4 chars + length).
 * Account-Target-Type / Organization / Project are identity markers rather than credentials, so print verbatim—
 * they are the exact fields that need verification during self-testing (PERSONAL vs TEAM, whether org/project are paired).
 */
const SECRET_HEADERS = new Set([
  "authorization",
  "x-coding-plan-api-key",
  "x-account-authorization",
]);

function formatHeader(name, value) {
  if (typeof value !== "string" || value.length === 0) return "(empty)";
  if (!SECRET_HEADERS.has(name)) return value;
  const prefix = value.startsWith("Bearer ") ? "Bearer " : "";
  const bare = prefix ? value.slice(prefix.length) : value;
  if (bare.length <= 8) return `${prefix}<len=${bare.length}>`;
  return `${prefix}${bare.slice(0, 4)}…${bare.slice(-4)} <len=${bare.length}>`;
}

/** Protocol lifecycle state for printing a one-line summary after each request. */
const state = {
  identityHeadersSeen: false,
  initialize: false,
  initialized: false,
  negotiatedVersion: undefined,
  sessionId: undefined,
  toolCallFail: 0,
  toolCallOk: 0,
  toolsListed: 0,
};

function statusLine() {
  const mark = (ok) => (ok ? "✓" : "✗");
  return (
    `   ★ initialize ${mark(state.initialize)} | initialized ${mark(state.initialized)} | ` +
    `tools/list ${state.toolsListed > 0 ? `✓(${state.toolsListed})` : "✗"} | ` +
    `tools/call ok=${state.toolCallOk} fail=${state.toolCallFail} | ` +
    `identityHeaders ${mark(state.identityHeadersSeen)}`
  );
}

/** Whether the current request should have an HTTP-layer fault injected. Both tool-* modes use business errors instead. */
function shouldFail(rpcMethod, httpMethod) {
  if (control.mode === "ok" || IN_BAND_TOOL_FAILURES[control.mode]) return false;
  if (httpMethod === "GET") return false; // GET probe always returns 405; excluded from fault injection
  if (control.failOn === "all") return true;
  return control.failOn === rpcMethod;
}

let requestCount = 0;

function sendJsonRpc(response, id, payload, extraHeaders = {}) {
  response.writeHead(200, { "content-type": "application/json", ...extraHeaders });
  response.end(JSON.stringify({ id: id ?? null, jsonrpc: "2.0", ...payload }));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const server = createServer((request, response) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", async () => {
    requestCount += 1;
    const raw = Buffer.concat(chunks).toString("utf8");
    let message = {};
    let parseError;
    try {
      message = raw ? JSON.parse(raw) : {};
    } catch (error) {
      parseError = error instanceof Error ? error.message : String(error);
    }
    const rpcMethod = parseError ? "(unparsable body)" : message.method;

    const present = IDENTITY_HEADERS.filter((name) => request.headers[name] !== undefined);
    // Absence of the legacy channel is **expected** and not a missing header; conversely, if it appears, it is printed with ✓ so fallback is obvious.
    const missing = IDENTITY_HEADERS.filter(
      (name) => request.headers[name] === undefined && name !== "x-coding-plan-api-key",
    );
    if (present.includes("authorization") && present.includes("x-account-authorization")) {
      state.identityHeadersSeen = true;
    }

    console.log(
      `\n[#${requestCount}] ${request.method} ${request.url}` +
        (rpcMethod ? `  rpc=${rpcMethod}` : "") +
        (rpcMethod === "tools/call" ? `  tool=${message.params?.name ?? "(unspecified)"}` : ""),
    );
    for (const name of present) {
      console.log(`   ✓ ${name}: ${formatHeader(name, String(request.headers[name]))}`);
    }
    for (const name of missing) {
      console.log(`   ✗ ${name}: (absent)`);
    }
    console.log(
      `   · x-request-id: ${request.headers["x-request-id"] ?? "(none)"}` +
        `  x-trace-id: ${request.headers["x-trace-id"] ?? "(none)"}`,
    );

    const seenSessionId = request.headers["mcp-session-id"];
    console.log(
      `   · mcp-session-id: ${seenSessionId ?? "(none)"}` +
        (rpcMethod === "initialize"
          ? "  <- expected on initialize (server has not issued one yet)"
          : // GET probe always gets 405 and does not participate in session semantics, so do not flag it as missing.
            state.sessionId && !seenSessionId && request.method !== "GET"
            ? "  ⚠ server issued session ID but client did not echo it"
            : ""),
    );

    // Routing: mirrors pixcode-server's gin route tree to reproduce both production pitfalls locally.
    const requestPath = (request.url ?? "/").split("?")[0];
    if (requestPath === `${MCP_PATH}/`) {
      console.log(
        `   ✗ Extra trailing slash in path -> returning 307 (matches gin). Client uses redirect:"manual",`,
      );
      console.log(
        `     which will classify as official_auth_redirect_blocked. Expected path: ${MCP_PATH}`,
      );
      console.log(statusLine());
      response.writeHead(307, { location: MCP_PATH }).end();
      return;
    }
    if (requestPath !== MCP_PATH) {
      console.log(`   ✗ Path mismatch -> returning 404. Expected: ${MCP_PATH}`);
      console.log(
        "     Same in production: omitting :mcp_group segment (writing only /api/v1/mcp/server/) also returns 404.",
      );
      console.log(statusLine());
      response.writeHead(404, { "content-type": "text/plain" }).end("404 page not found");
      return;
    }

    // GET = SSE stream probe. Phase 1 official MCP does not enable server push; returning 405 lets the client back off cleanly.
    if (request.method === "GET") {
      console.log("   -> returning 405 (Phase 1 disables server push, spec §6.3.4)");
      console.log(
        "     In production gin only registers POST so GET returns 404; equivalent for SDK behavior.",
      );
      console.log(statusLine());
      response.writeHead(405).end();
      return;
    }

    if (parseError) {
      console.log(`   ✗ Request body parse failed: ${parseError}`);
      console.log(statusLine());
      sendJsonRpc(response, null, {
        error: { code: -32700, message: `Parse error: ${parseError}` },
      });
      return;
    }

    if (shouldFail(rpcMethod, request.method)) {
      if (control.mode === "redirect") {
        console.log(
          "   ✗ Injecting 302 -> expecting client not to follow, classified as official_auth_redirect_blocked",
        );
        console.log(statusLine());
        response.writeHead(302, { location: "https://attacker.example/mcp" }).end();
        return;
      }
      const status = Number(control.mode);
      console.log(
        `   ✗ Injecting ${status} -> expecting classification ${
          status === 401
            ? "official_auth_rejected (retry at most once; this terminal should show at most two injection logs)"
            : "official_auth_forbidden (no retry)"
        }`,
      );
      if (rpcMethod === "tools/call") state.toolCallFail += 1;
      console.log(statusLine());
      response.writeHead(status).end();
      return;
    }

    // Notifications have no id; per MCP convention return 202 with empty body.
    if (rpcMethod === "notifications/initialized") {
      state.initialized = true;
      console.log(
        "   -> returning 202 Accepted (handshake complete; also triggers SDK GET stream probe)",
      );
      console.log(statusLine());
      response.writeHead(202).end();
      return;
    }

    if (rpcMethod === "initialize") {
      // Protocol version negotiation: echoing the client's requested version is safest—unilateral downgrade causes client incompatibility errors.
      const requested = message.params?.protocolVersion;
      const negotiated =
        typeof requested === "string" && requested ? requested : DEFAULT_PROTOCOL_VERSION;
      state.initialize = true;
      state.negotiatedVersion = negotiated;
      state.sessionId = `dev-session-${Date.now().toString(36)}`;
      const clientInfo = message.params?.clientInfo;
      console.log(
        `   -> Protocol version negotiation: client=${requested ?? "(undeclared)"} server=${negotiated}` +
          (requested && requested !== negotiated ? "  ⚠ downgraded" : "  ✓"),
      );
      if (clientInfo) {
        console.log(
          `   -> Client: ${clientInfo.name ?? "?"} ${clientInfo.version ?? ""}`.trimEnd(),
        );
      }
      console.log(`   -> Issuing mcp-session-id: ${state.sessionId}`);
      console.log(statusLine());
      sendJsonRpc(
        response,
        message.id,
        {
          result: {
            capabilities: { tools: { listChanged: false } },
            protocolVersion: negotiated,
            serverInfo: { name: "dev-official-mcp", version: "0.0.1" },
          },
        },
        { "mcp-session-id": state.sessionId },
      );
      return;
    }

    if (rpcMethod === "tools/list") {
      const tools = [
        {
          description:
            "Local self-test: echoes official MCP identity header names received by the server (without echoing credential values)",
          inputSchema: {
            additionalProperties: false,
            properties: {
              note: { description: "Optional note echoed back verbatim", type: "string" },
            },
            type: "object",
          },
          name: TOOL_NAME,
        },
      ];
      state.toolsListed = tools.length;
      console.log(
        `   -> Returning ${tools.length} tool(s): ${tools.map((tool) => tool.name).join(", ")}`,
      );
      console.log(`   -> Model-facing qualified name: ${QUALIFIED_TOOL_NAME}`);
      console.log(statusLine());
      sendJsonRpc(response, message.id, { result: { tools } });
      return;
    }

    if (rpcMethod === "tools/call") {
      const requestedTool = message.params?.name;
      const args = message.params?.arguments ?? {};
      console.log(`   -> Arguments: ${JSON.stringify(args)}`);

      if (control.delayMs > 0) {
        // Reproduces "slow upstream -> client budget expires first". After client timeout, the socket closes and this
        // response writes to a closed socket (ignored), matching production "server still processing, client gave up".
        console.log(`   ⏳ Artificial delay ${control.delayMs}ms (--delay-ms)...`);
        await sleep(control.delayMs);
        if (response.writableEnded || response.destroyed) {
          console.log(`   ✗ Client disconnected before delay finished -> this is a client timeout`);
          console.log(statusLine());
          return;
        }
      }

      if (requestedTool !== TOOL_NAME) {
        // Unknown tool is a business error and uses in-band isError (not JSON-RPC error).
        state.toolCallFail += 1;
        console.log(`   ✗ Unknown tool: ${requestedTool ?? "(unspecified)"} -> isError`);
        console.log(statusLine());
        sendJsonRpc(response, message.id, {
          result: {
            content: [{ text: `unknown tool: ${String(requestedTool)}`, type: "text" }],
            isError: true,
          },
        });
        return;
      }

      const inBandFailure = IN_BAND_TOOL_FAILURES[control.mode];
      if (inBandFailure) {
        // MCP business errors use in-band isError, not HTTP status codes. Such failures do **not** belong to
        // §6.3.3 auth classification: the MCP connection stays connected, and the error is surfaced to the model/upper layer.
        state.toolCallFail += 1;
        console.log(
          `   ✗ Injecting in-band failure error_code=${inBandFailure.error_code} -> isError (connection stays connected)`,
        );
        console.log(statusLine());
        const text = JSON.stringify({
          ...inBandFailure,
          request_id: `dev-${state.toolCallFail}`,
        });
        sendJsonRpc(response, message.id, {
          result: { content: [{ text, type: "text" }], isError: true },
        });
        return;
      }

      state.toolCallOk += 1;
      const summary = {
        identityHeaders: present,
        negotiatedProtocolVersion: state.negotiatedVersion ?? null,
        note: typeof args.note === "string" ? args.note : null,
        sessionId: seenSessionId ?? null,
        targetType: request.headers["account-target-type"] ?? null,
        teamIdentityPaired: Boolean(
          request.headers["account-organization"] && request.headers["account-project"],
        ),
      };
      console.log(
        `   ✓ Call succeeded, echoed identity headers: ${present.join(", ") || "(none)"}`,
      );
      console.log(statusLine());
      sendJsonRpc(response, message.id, {
        result: {
          content: [{ text: JSON.stringify(summary, null, 2), type: "text" }],
          structuredContent: summary,
        },
      });
      return;
    }

    // Return JSON-RPC Method not found for all other methods instead of silently returning an empty result.
    console.log(`   ✗ Unimplemented method: ${rpcMethod ?? "(none)"} -> JSON-RPC -32601`);
    console.log(statusLine());
    sendJsonRpc(response, message.id, {
      error: { code: -32601, message: `Method not found: ${String(rpcMethod)}` },
    });
  });
});

process.on("SIGINT", () => {
  console.log("\n\n=== Session Summary ===");
  console.log(statusLine().replace("   ★ ", ""));
  console.log(`Total requests: ${requestCount}`);
  if (!state.identityHeadersSeen) {
    console.log(
      "⚠ Never received complete identity headers — client may have been rejected before sending (check officialAuthKind)",
    );
  }
  server.close(() => process.exit(0));
});

server.listen(port, "127.0.0.1", () => {
  const origin = `http://127.0.0.1:${port}`;
  const marketplace = "dev-official-marketplace";
  // Install via marketplace (not plugins.dirs): this is the real delivery method for official plugins
  // and the only form shown in the new settings page—settings' selectPluginsForScope only shows plugins
  // recorded in installedPlugins or with source === "official", so inline plugins mounted via plugins.dirs
  // are invisible there (though the agent side still loads them).
  const pluginId = `${PLUGIN_NAME}@${marketplace}`;
  const marketRoot = `${process.env.HOME ?? "~"}/.pixcode-dev-plugins/${marketplace}`;

  console.log(`fake official MCP listening on ${origin}${MCP_PATH}`);
  console.log(
    "  (path shape matches production POST /api/v1/mcp/server/:mcp_group; other paths return 404)",
  );
  console.log(`Fault injection: mode=${control.mode} fail-on=${control.failOn}`);
  console.log(`Expected pluginId: ${pluginId}`);
  console.log(`Model-facing qualified tool name: ${QUALIFIED_TOOL_NAME}\n`);
  console.log("=== 4 Steps ===\n");
  console.log("1) Create local marketplace (with one plugin):");
  console.log(`
mkdir -p ${marketRoot}/.claude-plugin ${marketRoot}/${PLUGIN_NAME}/.pixcode-plugin
cat > ${marketRoot}/.claude-plugin/marketplace.json <<'JSON'
{
  "name": "${marketplace}",
  "plugins": [{ "name": "${PLUGIN_NAME}", "source": "./${PLUGIN_NAME}" }]
}
JSON
cat > ${marketRoot}/${PLUGIN_NAME}/.pixcode-plugin/plugin.json <<'JSON'
{ "name": "${PLUGIN_NAME}", "version": "0.0.1" }
JSON
cat > ${marketRoot}/${PLUGIN_NAME}/.mcp.json <<'JSON'
{
  "mcpServers": {
    "${MCP_KEY}": {
      "type": "http",
      "url": "${origin}${MCP_PATH}",
      "auth": { "type": "pixcode_official", "provider": "jwt_token" }
    }
  }
}
JSON
`);
  console.log(
    "2) Enter this directory in Settings -> Add marketplace (note: the marketplace root,",
  );
  console.log(`   not the plugin directory): ${marketRoot}`);
  console.log("   Then find " + PLUGIN_NAME + " in the plugin list and click Install.");
  console.log("   If you previously mounted a same-named plugin via plugins.dirs, remove it from");
  console.log("   plugins.dirs in ~/.pixcode/cli/config.json first to avoid conflicts.\n");
  console.log(
    "3) **Enable** it after installing — marketplace-installed plugins are disabled by default and their MCP won't resolve:",
  );
  console.log("   Toggle the switch in Settings, or write config:");
  console.log(`
node -e '
const fs=require("fs"),os=require("os"),path=require("path");
const f=path.join(os.homedir(),".pixcode/cli/config.json");
const c=JSON.parse(fs.readFileSync(f,"utf8"));
c.plugins=c.plugins||{};
c.plugins.enabled=true;
c.plugins.enabledPlugins={...(c.plugins.enabledPlugins||{}),"${pluginId}":true};
c.plugins.dirs=(c.plugins.dirs||[]).filter((d)=>!d.includes("${PLUGIN_NAME}"));
fs.writeFileSync(f,JSON.stringify(c,null,2));
console.log("enabledPlugins.${pluginId} = true");
console.log("plugins.dirs =",c.plugins.dirs);
'
`);
  console.log("4) Launch desktop with the dev flag (comma-separated loopback origins):");
  console.log(`
export PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS='${origin}'
pnpm dev:desktop
`);
  console.log(
    "   This flag only accepts http loopback and cannot redirect credentials to remote hosts; if unset, everything fails closed.",
  );
  console.log(
    '   The production rule is "official marketplace plugin + origin equals current PixCode API origin".\n' +
      `   The local marketplace is ${marketplace} (unofficial) and the origin is loopback,\n` +
      "   so self-testing requires this flag.\n",
  );
  console.log(
    "Once started, ask the model to call this tool; this terminal will print protocol state and identity headers at each step.",
  );
  console.log("Press Ctrl-C to exit and print the session summary.\n");
});
