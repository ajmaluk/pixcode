# PixCode Agent Compile with "Node + Existing" pixcode.cjs Run (desktop & remote)

## Core thinking

PixCode Agent Each platform used to have an independent primary binary. `pixcode-agent`(SEA_Other Organiser `pixcode.cjs` + TUI Resource + Official Plugin), single platform ~180MB, ** with a copy of Node**.

But there's already a Node\*\* in the environment that runs an individual, both on the desktop and at the far end:

- ** Desktop**: Host running in Electron `utilityProcess`,`process.execPath` Points to Electron Helper, built on Node 24.x (Electron 41).
- ** Far SSH/WSL/Docker**: Surce Server armed target Node and run Server CLI/Core and `pixcode.cjs`.

So, Agent, there's no need to bring a copy of Node and use this pre-existing Node to perform the compilation. `pixcode.cjs` It's okay.

Key premises:**PixCode Agent There's no original. NAPI Plugin** —`ripgrep` Yes. WASM/WASI, remaining dependent (cheerio / iconv-lite / jimp / ai-sdk / mcp-sdk / zod et al.) are pure JSs. `pixcode.cjs` It's a single file called by esbuild. `@pixcode/tui` All external inline, same cross-platform; `app-server` Command path never loaded. `@pixcode/tui` So this file is all you need at the far end, node_modules, and the desktop is not packed. TUI.

Proceeds: Single platform ~180MB ~16MB; The same JS cross-platform; The desktop/remote unites an angent form.

## How to run

** Desktop**`pixcodeAgentProcessManager.ts: resolveElectronRuntimePixCodeAgentCommand`,`process.versions.electron` For the gate:

```
process.execPath  <Electron Helper>
  args: [resources/glm/pixcode.cjs, app-server, --stdio]
  env: { ELECTRON_RUN_AS_NODE: "1" } // Required, otherwise the child process will be treated as a Chromium child process stuck in GPU initialization
```

** Far**: complete archive will `pixcode.cjs` Put it in immutable release `runtime/`, Server Core created by Workspace Agent; No further directions `~/.pixcode/server/agents/glm/` Deployment of scattered files or wrapper.

## Achieved

**bundle target version**`apps/pixcode-cli/packages/cli/scripts/build.mjs`) esbuild `target` From `node26` **`node22`** Take the lowest Node version of running both ends (remote) v22.16). Promise the same. `pixcode.cjs` Neither Node 24 nor remote Node 22 on the desktop will be used for syntax that is not supported while running the target.

** Desktop**

- `pixcode-agent-runtime.ts`: Descriptor plus `nodeBundleEntryFile: "pixcode.cjs"` + `resolveNodeBundleSegments()`.
- `providerRuntimeResolver.ts`:`findPixCodeAgentRuntimeNodeBundle()` Positioning `resources/glm/pixcode.cjs`.
- `pixcodeAgentProcessManager.ts`:`resolveElectronRuntimePixCodeAgentCommand`, plug in monorepo dev with native-binary Bottom between.
- Packing: `prepare:agent-bundle`(`prepare-agent-node-bundle.mjs`) Build the cli, put `pixcode.cjs` Step In `bundled-agents/<platform>/glm/` Delete the old natives. `pixcode-agent`;`prepare:runtime-assets` This list replaces it. `prepare:glm`; electron-builder The whole catalog. `resources/glm`.

** Far end**

- `@pixcode/server-cli stage:remote-assets` Generate complete archive for the four platforms; `runtime/pixcode.cjs` With Server CLI/Core Use the same descriptor SHA Identity.
- Disktop Local Download Uploading and SSH Only archive capture position is changed from the far down, and eventually all enter. `pixcode update --from-archive`.
- legacy `prepare-prebuilds.mjs` This post is part of our special coverage Global Voices 2011., Component Manifest and sprawl deployment no longer enter development, CI or release links.

## MCP stdio reuse same Node

Desktop angent pulled stdio MCP(plugin or user configuration, `command: "node"` / `"npx"`) Back to the same Electron executable and package npm (when the user machine does not have Node)`resources/glm/node-runtime/npm`). User's own node/npm/npx Always first. shim catalogues, environmental variables compacts and known limitations [mcp-node-fallback.md](../../apps/pixcode-cli/docs/design/v2/mcp-node-fallback.md).

## Authentication

- `tsc -b packages/rpc packages/shared packages/services packages/server` Adopted; `oxlint` Change document 0/0.
- cli by `target node22` Rebuild Success dist/pixcode.cjs 15.7MB).
- Smoke: `node dist/pixcode.cjs app-server --stdio` Start and maintain stdio services normally under pure Node EOF Clean exit from time to time (0) to confirm that the compiler is separated SEA, you can run away from Electron - that is, in the run-up to the remote wrapper.
- To be completed: one real time SSH Remotely deploy + a real desktop packaged end-to-end session validation (involving) web-remote-control Deployment of links, which cannot be linked locally to a real remote/CDN Validate.

## Remarks

`scripts/download-glm.mjs`(downloading original binary) and desktop `prepare:glm` Scripts are no longer in the default link and are kept as manual loops and are not deleted.
