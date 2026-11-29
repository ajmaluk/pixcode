---
name: canva
description: Create, inspect, and manage Canva designs through the Canva MCP connection bundled with this plugin. Use when the user asks for Canva design work.
---

# Canva

This plugin connects PixCode to Canva's remote MCP server. Each user authorizes their own Canva account in the browser; PixCode never sees or stores Canva tokens outside its MCP credential storage.

## 1. Check the connection first

- Look for available Canva MCP tools in the current session before promising any Canva action.
- If no Canva tools are available, ask the user to enable the Canva plugin in PixCode and complete the Canva authorization PixCode prompts for (the MCP settings list shows an authorization action for the Canva server until it is connected). Do not invent endpoints, tokens, or tool names.
- If tools are available, use only the tools actually exposed by that connection and follow their schemas.

## 2. Work with designs

- Inspect first: list or search existing designs and templates when the connection supports it, and confirm the target design with the user.
- Create or edit designs only with the exposed MCP tools. Keep text, brand assets, and dimensions exactly as the user specifies.
- Export, share, publish, or change permissions only after explicit user approval for that design and destination.

## 3. Report honestly

- Report design names, IDs, or links only when returned by the Canva connection.
- If a requested action is not supported by the connected tools, say so and offer the closest supported step.
- Never delete designs or assets unless the user explicitly confirms the exact items.
