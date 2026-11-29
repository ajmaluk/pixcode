# PixCode Feature Completion Audit — 2026-11-28

Local-first audit. No live publish was made from this audit.

## Implemented in code / built app

- Plugin system: all 20 bundled official plugins packaged in desktop & remote bundles (`Visualize`, `Node REPL Host`, `Android Emulator`, `Browser Use`, `Documents`, `PDF`, `Presentations`, `Spreadsheets`, `Image Search`, `iOS Simulator`, `Restore Legacy Sessions`, `Plugin Creator`, `Skill Creator`, `PixCode Guide`, `Design`, `Computer Use`, `PixCode Sites`, `GitHub`, `GitLab`, `Canva`), marketplace refresh, install/update detection, ZIP SHA-256 requirement, and plugin sandbox.
- MCP: settings UI, add/import servers, status probing, OAuth connect/disconnect, local stdio `image_search` server (Wikimedia Commons + Openverse, no account login required), plugin-provided MCP servers, workspace/user scopes.
- GitHub, GitLab & Canva: bundled store icons, Connect / Cancel / Try now + Disconnect flow on plugin detail view, and platform-independent managed CLI binary extraction (`yauzl` / `tar`).
- Computer Use: CUA plugin, composer entry, macOS Accessibility/Screen Recording permission onboarding, permission status UI.
- Connectors/providers: Supabase account auth, Google/GitHub OAuth start flows, BYOK model-provider configuration, PixCode/account provider explicit login paths retained.
- Bot channels & remote: Feishu, Telegram, Weixin, and Webhook bots; SSH/WSL remote workspaces; mobile remote relay; web mode (`pixcode --web`).
- Updates: desktop manifest provider, forced-update config, Source Server descriptor verification, preinstalled-tool checksum/size verification.

## Remaining external / operational dependencies

- Publish `site/plugins/marketplace.json` and any downloadable plugin ZIPs/icons to `https://pixcode.uthakkan.in/plugins/` if remote plugin downloads outside bundled plugins are added later.
- Mirror preinstalled-tool archives to PixCode hosting and switch the Main-process download bases once the mirrored objects exist.
- Publish PixCode source-server descriptors/archives under the PixCode release root; until then remote fallback may still reach upstream roots.
- Computer Use full macOS native automation (`pixcode-window-bounds` / CUA helper) uses the open-source stub unless an external signed CUA helper producer is installed.
- Browser Use runtime requires Chrome/Chromium on the host machine.
- Code signing / notarization, CLI distribution base URL, branded SMTP email templates, and hosted PixCode Models gateway remain launch decisions.

## Mac verification commands

```bash
cd /Users/uk/Development/pixcode
pnpm install
pnpm --filter @pixcode/adapters build
pnpm typecheck
pnpm test:engineering
pnpm --filter @pixcode/bootstrap test
pnpm --filter @pixcode/adapters test
PIXCODE_ENV=production pnpm bundle:desktop -- --os mac --arch arm64
open packages/desktop/dist/mac-arm64/PixCode.app
```
