# Settings MCP list

MCP server rows present ownership scope as compact metadata beside the server name.

- User and Workspace scope use the shared `Badge` treatment from Skill rows.
- The badge uses `rounded-full`, `border-border`, `bg-surface`, and `text-ui-sm`.
- A 14px leading icon identifies the scope: `UserRound` for User and `Folder` for Workspace.
- Scope labels remain the localized `User` / `Workspace` values.
- Configured MCP rows do not display their backing configuration directory path; location data remains available to configuration and editing logic.
- Runtime status dots and server names share a layout wrapper, but the name-only element owns `text-foreground`; status colors do not inherit from the server-name text style.
- Disconnected or unknown status dots use the tertiary foreground token `text-foreground-subtlest`; connected, connecting, and error retain their semantic colors.
- Hovering a status dot shows the reason. Configured servers use localized runtime explanations and prefer the actual server error when available; plugin servers reuse their resolved status description, including disabled and authorization-required explanations.
- Status-reason tooltips use `max-w-64` so longer explanations wrap within a compact 256px width.
- Item descriptions use `text-ui-sm text-foreground-subtle` as secondary copy.
- Tool-count metadata uses `text-ui-sm` in both configured and plugin-provided MCP rows.

Plugin-provided MCP rows show plugin ownership beside the MCP server name.

- Plugin ownership is expressed by the containing group title; rows do not repeat Plugin badges or marketplace inline.
- Plugin names use the canonical display-name formatter, including converting slug-like names into title-cased words.
- Plugin MCPs are grouped by stable `pluginId`; same names with different ids are not merged. Plugin groups are sorted by normalized display name, with pending items first within groups and the rest retaining declaration order.
- Runtime status is represented only by the status dot and its hover explanation; plugin MCP rows do not repeat status as a text badge. Tool count remains separate metadata.
- Plugin MCP names reuse the configured-server status dot: connected is green, connecting is a yellow spinner, errors are red, disconnected or unknown is tertiary foreground, and authorization-required is a static yellow dot. Plugin-disabled is part of this status resolution and takes precedence over stale runtime state, always rendering a static tertiary-foreground dot.

Configured and Plugin MCPs share one failure presentation: summaries internationalized by `failureKind` use normal secondary text color,
with error status shown in red only by the status dot. The raw `error` is shown on demand in a Popover via a small info button after the summary;
the server request id has been merged as a ` - <requestId>` suffix into this selectable/copyable detail text, no longer shown separately or given a second copy button. Business classification must not be reverse-derived from error text.
Successful connection, reconnection, or workspace switching must clear old diagnostics.

### Failure Handling Suggestions and Process Diagnostics

After clicking details, first show internationalized "Handling Suggestions", then selectable/copyable "Error Details". Configured and
Plugin MCPs, desktop and mobile reuse `McpFailurePresentation`, so suggestions can be viewed even if an old Agent returns no error.
Suggestions are determined only by existing `failureKind`, without inferring missing dependencies, permissions, login, or plan state from error text.

- Process startup failure: On the device actually running the MCP, check the command, working directory, script path, execution permissions, and dependencies.
  Python packages should be installed per the plugin's dependency manifest into the interpreter/virtual environment used by that startup command; Node MCPs should check Node.js and project dependencies.
- Configuration/runtime unavailable: check configuration and runtime on that device; network/timeout: check address, proxy, network, and service status.
- Protocol negotiation/tool list/unexpected disconnect: check service version, startup output, and service logs; authorization, login, plan,
  server rate limiting/anomalies and similar follow existing stable classifications with corresponding next steps, without adding automatic actions.
- Suggestions for untrusted Origins must not require disabling security checks or sending credentials to new addresses.

On stdio connection failure, the CLI merges transport errors with the recent stderr tail into the existing `error` field. Reuse the existing
4000-character stderr cap and redaction method, stripping ANSI control sequences; do not append env, config contents, or stdout.
Credentials, auth headers, URL userinfo, and common sensitive parameters should be redacted first. After tail truncation, discard the first line fragment (bounded by `\r` or `\n`; with no newline, do not output stderr, retaining only the transport error: whitespace or separators may lie inside quoted credential values, making field boundaries unreliable to recover), avoiding key names being cut (e.g., `KEN=...`) causing redaction misses. The CLI `/mcp` list shows only the first line of `error`, with full diagnostics viewed on the settings page. stderr serves only as diagnostic evidence, without changing failure classification,
connection, retry, or permission logic. HTTP/SSE does not append other processes' stderr; when old Agents return only `Connection closed`,
generic suggestions are still shown. No protocol fields or data migration are needed.

Popovers follow existing themes and fonts, with suggestions in normal body text and technical errors in monospace font with wrapping and independent scrolling;
readable within 390px mobile viewports. Chinese/English and light/dark themes are consistent, without adding install, repair, or command-execution buttons.

Regression candidate MCP-DIAG-01: real stdio missing Python/Node packages and missing-command error details and suggestions; sensitive values and
ANSI do not appear in the UI. MCP-DIAG-02: desktop/mobile, Chinese/English and light/dark themes; after fixing the fixture and refreshing, connection succeeds and
old errors and detail entries disappear. CLI targeted regressions cover stderr boundaries, redaction, and HTTP isolation.

Official Server MCP JSON-RPC error codes are first converted to stable settings-page classifications: `1006` shows "Not logged in, please log in to
PixCode first", `3101` shows "Current account has no Coding Plan, please purchase or configure a Coding Plan first"; these two hints no longer
show as generic "Protocol request failed".

MCP, Skills, and Commands share `SettingsResourceGroupHeader` and `SettingsResourceList`: `space-y-6` between groups,
`space-y-4` within groups, titles `h-7 text-ui-base`, counts `text-ui-sm`, lists
`rounded-xl bg-surface`, with independent `h-px bg-border/50` between rows.

Workspace direct MCP rows provide "Trust / Revoke Trust", independent of enable switches. Review dialogs reuse confirmation components,
showing redacted effective declarations and source paths returned by the target Host; authorization submits only that row's exact summary. After switching targets, old dialogs
must not submit. After trusting, only status refreshes; connection occurs on manual user refresh or subsequent session startup. Plugin MCPs are unaffected by this round.
Review declarations use the existing `CodeBlock` to display Host-redacted JSON, preserving indentation with syntax highlighting, monospace font, and copying.
Explanations and source paths are partitioned from code; code wraps by default with independent scrolling, and desktop and mobile confirm buttons remain visible.
Code themes follow app light/dark themes; Enter on the copy button only copies, without triggering trust.

Candidate acceptance WMT-01: Desktop Settings -> MCP -> current workspace, first refresh does not start the fixture; trusting item by item
persists without connecting; after manual refresh handshake succeeds; after revocation shows pending trust. The case is at
`packages/desktop/test/e2e/conversation-session/plugins/manual-review/pending/conversation-session-workspace-mcp-trust.test.ts`, not yet promoted.

WMT-02: Via an isolated local relay paired 390px mobile Web, trust and revoke declarations for the same Host/workspace;
directly check the same user-domain record and save mobile UI evidence. Use test accounts and local services, without accessing real accounts.

Workspace MCP rows show only transport type; commands, parameters, and connection addresses are shown in Host-redacted review summaries,
avoiding lists directly outputting credentials in URL queries or command parameters before review.
Narrow screens move trust actions to the next line, preserving reading width for names and trust status.

The session input area follows the Hooks icon popover pattern, showing an independent MCP icon and unread dot beside permission controls; the MCP icon uniformly uses
the same `Cable` as "MCP Servers" on the settings page, retaining original size and theme foreground color, consistent on desktop and mobile Web. Clicking clears the unread dot;
the popover shows pending-trust counts and effective explanations, offering "Review" and "Ignore". After closing, the icon remains; ignoring the current declaration hides it.
Review goes directly to this session workspace's MCP settings; after authorization/revocation, active sessions in the same workspace refresh hints, while ignore hides only the current declaration.
Existing running sessions (including auto-reconnect) follow original authorizations, rechecking on new or restarted sessions; settings refresh updates only its own connections.
Hints and settings rows clearly distinguish persistent declaration state from running sessions' authorization results.
Settings rows use an independent `untrusted` status with clear pending-trust copy; when review details are missing, do not misreport connection faults, and trust buttons remain disabled.

2026-10-30 acceptance: Candidate `settings/mcp/manual-review/pending/mcp-failure-guidance.test.ts` in
`mcp-failure-guidance-final-r5` passed 2/2, covering Configured/Plugin, desktop and 390px mobile,
Chinese/English, light/dark themes, specific stderr redaction, and clearing old diagnostics after recovery. CLI regressions passed 57/57; precise boundaries and
runtime evidence are in the [Coverage Matrix](testing/conversation-session-e2e-coverage-matrix.md).
