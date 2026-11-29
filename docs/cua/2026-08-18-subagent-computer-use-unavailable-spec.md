# Subagent Computer Use unavailability boundary

## Goal

Subagents must not use the official `pixcode-cua` Computer Use. The restriction binds only the official CUA server already verified by Host authority; it does not guess from tool names or display names, so third-party MCPs are unaffected.

The main agent continues to use the canonical `mcp__computer-use__*` and compatibility aliases; the desktop `desktop-continuous`, Web remote `web-remote-replayable`, Host, UI, and protocol schema are all unchanged.

## Two-layer boundary

```text
child spawn
  ├─ authority = computeOfficialCuaServerNames(parent config, trusted names)
  ├─ wildcard profile -> remove the official server/tools from the borrowed snapshot
  ├─ explicit CUA server/tool/selector/skill -> configuration error before startup
  └─ child SkillPort -> hide the official computer-use

child MCP call (runtime_scope=subagent)
  └─ pixcode-cua preflight -> return an error, without entering the kill-switch/Broker/handler
```

The error code is `SUBAGENT_COMPUTER_USE_UNAVAILABLE` and the error text is `Computer Use is not available in subagent`. The producer trusts only the namespaced `com.pixcode/request-context.runtime_scope`; a missing value, a malformed value, or `main` keeps compatibility, and a top-level field with the same name is not trusted.

## Subagent semantics

- With no explicit CUA configuration, wildcard, Explore, general-purpose, custom, background, and resume subagents see neither the official CUA server, descriptors, canonical/raw/alias tools, nor the Skill.
- When an official server, canonical/raw/alias tool, MCP server selector, or the official Skill is explicitly declared, the child runtime fails before the first model request and does not silently delete the user configuration.
- Filtering uses the frozen official plugin catalog, plugin id, root path, and qualified name; a third-party Skill with the same name is unaffected.
- The parent snapshot, parent MCP lifecycle, and main-agent registry are not modified.

## Producer semantics

The 30 `pixcode-cua` tools share one preflight. When `runtime_scope=subagent`, it returns `isError` before the kill-switch check, Broker access, and the handler; tools such as request access, stop, wait, and clipboard cannot bypass this boundary either. Tool names, schemas, annotations, permission groups, and the result protocol are unchanged.

## Acceptance

- The subagent provider-visible tool/Skill surface contains no official CUA, while non-official MCPs/Skills remain usable.
- A CUA call that directly bypasses the surface does not trigger the Broker.
- Main-agent official CUA call behavior remains unchanged.
- Cover the PixCode unit tests, the pixcode-cua producer unit tests, and one conversation manual-review/replay case.
