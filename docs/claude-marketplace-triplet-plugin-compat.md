# Claude Marketplace Triplet Plugin Compatibility Verification Spec

## Background

After `docs/hooks-implementation-analysis.md`, verification needs to continue for Claude Code marketplace plugins that simultaneously contain **skills, commands, and MCP servers**, confirming whether PixCode's current plugin discovery, installation, runtime projection, and downstream skill/command/MCP adapters are fully compatible.

This round verifies only low-risk resource projection: it does not start a real MCP server, execute commands, or run hooks.

## Sample Sources

The samples come from the local Claude CLI's cached `claude-plugins-official` marketplace manifest:

```text
~/.claude/plugins/marketplaces/claude-plugins-official/.claude-plugin/marketplace.json
```

Selection method: read the marketplace entry's GitHub `tree` and confirm the plugin root simultaneously contains:

- `skills/*/SKILL.md`
- `commands/*.md`
- The MCP configuration pointed to by `.mcp.json` or the manifest `mcpServers`

The fixed 10 samples are as follows:

| Plugin                     | source form                | skills | commands | MCP                      |
| -------------------------- | -------------------------- | -----: | -------: | ------------------------ |
| `appwrite`                 | repo root                  |     11 |        2 | `.mcp.json`              |
| `aws-agents-for-devsecops` | `git-subdir`               |     13 |        9 | `.mcp.json`              |
| `bigdata-com`              | `git-subdir`               |      1 |       27 | `.mcp.json`              |
| `cloudflare`               | repo root                  |     11 |        2 | `.mcp.json`              |
| `confidence`               | repo root                  |     11 |        5 | `.mcp.json`              |
| `convex`                   | repo root + manifest paths |      2 |        1 | `.mcp.json`              |
| `dominodatalab`            | repo root                  |     23 |        4 | `.mcp.json`              |
| `fiftyone`                 | repo root                  |     16 |        2 | `.mcp.json`              |
| `legalzoom`                | `git-subdir`               |      1 |        1 | `.mcp.json`              |
| `logfire`                  | `git-subdir`               |      3 |        4 | `.mcp.json` / `mcp.json` |

Reserve samples: `mercadopago`, `nimble`, `notion`.

## Local Test Strategy

Add adapter-layer offline fixture tests that do not depend on the network and do not read the real marketplace cache:

1. Construct a marketplace manifest in a temporary directory containing the 10 plugins above.
2. Write `.claude-plugin/plugin.json`, `skills/`, `commands/`, and `.mcp.json` for each plugin.
3. Simulate marketplace installation through `addMarketplace()` + `installMarketplacePlugin()`.
4. Enable the 10 plugins through `createNodePluginAdapter().discoverPlugins()`.
5. Verify the plugin-layer output:
   - All 10 plugins are enabled.
   - Each plugin has `skillRoots`, `commandRoots`, and `mcpServers`.
   - MCP server keys are namespaced as `plugin:<plugin-name>:<server-name>`.
6. Continue calling the downstream adapters to verify:
   - `createNodeSkillAdapter().discoverSkills({ roots })` can discover each plugin's skills.
   - `createNodeCustomCommandAdapter().discoverCommands({ roots })` can discover each plugin's commands.

## Compatibility Criteria

Considered compatible:

- `.claude-plugin/plugin.json` can be read.
- The default `skills/` / `commands/` directories can be projected to runtime roots.
- Manifest path forms (for example `skills: "./skills/"`, `commands: "./commands/"`, `mcpServers: "./.mcp.json"`) can be projected.
- `.mcp.json` can be read and converted to PixCode `McpServerConfig`.
- Variables in the MCP env such as `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}`, and `${PIXCODE_PROJECT_DIR}` can be substituted.

Considered incompatible or requiring separate diagnosis:

- When only a root `mcp.json` exists and the manifest does not point to it through `mcpServers`, PixCode currently does not read it automatically.
- Whether a real MCP server can start is out of scope for this round; this round verifies only configuration projection.

## skills Field Semantics (Off-by-One Directory Issue Fixed)

The plugin manifest `skills` supports a string or an array of paths. When explicitly declared, only the declared paths are used, and an empty array means no skills are loaded; only when the field is not declared is the default `skills/` used. A path may point to a single skill or a skill collection, handled by the shared scan rules (`apps/pixcode-cli/packages/adapters/src/skills/scan.ts`):

- When the skill root itself has a loadable `SKILL.md`, only itself is loaded and subdirectories are no longer enumerated; to use other skills inside it, their paths must be declared separately. User-level and project-level skill scanning are not affected by this rule;
- When it has no loadable `SKILL.md` itself, one level of subdirectories is scanned as a collection, and a subdirectory hit must verify that `SKILL.md` really exists; category directories (such as `skills/engineering/`) are not miscounted;
- When multiple declared roots hit the same `SKILL.md`, they are de-duplicated by file path, so counts and discovery results do not double;
- When a manifest-explicitly-declared skills path scans to 0 skills, a `plugin_skill_root_empty` warning diagnostic is emitted (the declared path is written into the message; the protocol wire schema carries no path field), and the plugin details page's "Warnings" area displays it instead of staying silent. The message distinguishes the cause: `does not exist` (manifest misconfiguration, recognizing only ENOENT/ENOTDIR) and `does not contain any skills` (empty content, including the case where scanning is empty after a link is rejected for safety).
- Trust boundary: plugin content is untrusted, and plugin-scope scanning **never follows symbolic links** (including Windows junctions) — the root itself, subdirectory candidates, and `SKILL.md` files are all rejected as links at all three granularities, and directory-level escapes (`skills/evil-link -> ../../outside`) and file-level escapes (`SKILL.md -> ~/.aws/credentials`) are blocked to the same standard; rejecting links means no escape, without depending on judging where a link points (no cross-drive `relative` predicate, no platform branch). Component enumeration (`collectSkillComponents`) applies the same rule unconditionally to plugin roots, without depending on whether the manifest parsed successfully. The lexical defense (`resolveInside` rejecting absolute paths and `..` traversal) remains in effect. User-level skill roots (symlink import of `~/.pixcode/skills` is a supported feature) keep following by default, with unchanged behavior.

## Verification Commands

```bash
pnpm --filter @pixcode/adapters test plugins
pnpm typecheck
pnpm lint
```
