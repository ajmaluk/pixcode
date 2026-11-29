# 2026-07-28 Browser Use MCP plan archive

> Status: deprecated plan (2026-08-06). This document retains only the design-decision trail and is not a basis for the current implementation.

## The rejected plan

The original 728 rework added an independent `browser_use` MCP server and exposed to the model:

- `browser_context_create`
- `browser_js`
- `browser_context_close`
- an opaque `context_handle`

Although that plan gave every `browser_js` call a fresh kernel, it also changed Browser Use's model tool identity, prompt, permission card, result presentation, and lifecycle semantics, exceeding the product boundary of "making the existing node_repl execution kernel stateless".

## Current decision

The current implementation takes [mcp-stateless-node-repl.md](../mcp-stateless-node-repl.md) as its sole source of truth:

- Browser Use continues to use `mcp__node_repl__js`;
- `js_reset` and `js_add_node_module_dir` are retained;
- no dedicated `browser_use` tool or handle is exposed;
- the `node_repl` MCP frontend is shared per workspace and uses MCP `2026-07-28`;
- every `js` call uses a one-shot Worker; globals and the Node module cache do not cross calls;
- page, tab, and browser backend continuity remains managed by the existing `BrowserControlPort` / session registry;
- session routing accepts only the host-injected namespaced request context, validated jointly by the private broker token and the authoritative `requireSession`.

```text
workspace-scoped node_repl frontend
  ├─ js(session A) -> one-shot Worker -> BrowserControlPort(session A)
  └─ js(session B) -> one-shot Worker -> BrowserControlPort(session B)

Worker state: per call only
Browser/tab state: existing session authority
```

The legacy create/js/close and handle lifecycle E2E tests have been deleted and must not serve as a template for later implementations.
