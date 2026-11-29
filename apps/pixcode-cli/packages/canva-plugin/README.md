# Canva for PixCode

Create, inspect, and manage Canva designs through the remote Canva MCP server (`https://mcp.canva.com/mcp`).

## Components

- MCP server `canva` (HTTP + OAuth authorization code flow), namespaced as `plugin:canva:canva`.
- Skill `canva` (`skills/canva/SKILL.md`).

## Requirements

- Authorize your Canva account from **Settings → Plugins → Canva → Connect** (or **Open authorization** under **MCP Servers**).

## Usage

Once connected, click **Try now** or mention `@Canva` to create or update designs using the exposed Canva MCP tools.
