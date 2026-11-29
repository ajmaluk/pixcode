# Browser Use Plugin 0.3.0 version and screen-recording asset sync spec

> Date: 2026-08-14
> Status: implemented and verified
> Related capabilities: `capability.browser-use-plugin-distribution`, `capability.browser-webview-video-recording`

## 1. Goal

After Browser Use adds the IAB WebView screen-recording API, upgrade the official plugin's release identity from `0.2.1` to `0.3.0`.
The recording protocol, Browser client, model documentation, and MCP serverInfo belong to the same release unit; package, manifest,
official seed, SEA, and MCP runtime must not expose different versions.

The following five current version sources of truth must all be `0.3.0`:

1. `apps/pixcode-cli/packages/browser-use-plugin/package.json`;
2. `apps/pixcode-cli/packages/browser-use-plugin/.pixcode-plugin/plugin.json`;
3. Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`;
4. SEA `officialSeaPlugins`;
5. MCP `NODE_REPL_SERVER_VERSION`.

The root app version, other private workspace package versions, and the lockfile are outside this plugin version boundary.

## 2. Release and cache path

```text
package / manifest / Bootstrap / SEA / serverInfo = 0.3.0
                         |
                         v
 filesystem / SEA / Desktop / remote official assets
                         |
                         v
 seed temp -> atomic promote -> browser-use/0.3.0
                         |
                         v
 marketplace partition points only to 0.3.0
```

`0.2.1` may coexist with `0.3.0` as a stale cache, but discovery may only load the `0.3.0` that the official partition points to;
it must not produce a duplicate diagnostic and must not reuse the old version's seed marker.

## 3. Screen-recording documentation asset contract

`docs/documents.json` exposes `docs/recording.md` through the lookup name `recording`. Therefore
`docs/recording.md` must join the following completeness checks, not merely rely on recursive directory copying:

- Bootstrap `OFFICIAL_BROWSER_USE_REQUIRED_SEED_PATHS`;
- SEA `browserUseRequiredRuntimePaths`;
- Desktop `prepare-agent-node-bundle.mjs`;
- remote `prepare-prebuilds.mjs`;
- Server `REMOTE_AGENT_OFFICIAL_PLUGIN_REQUIRED_RELATIVE_PATHS`.

When the recording documentation is missing, the filesystem seed, SEA build, or remote asset reuse check must fail; it must not produce a broken official plugin where "the API is registered but the lookup document does not exist".

## 4. Case Planning

| Case ID | Setup                                        | Action                       | Assertions                                                | Evidence                 |
| ------- | -------------------------------------------- | ---------------------------- | --------------------------------------------------------- | ------------------------ |
| BUV-030 | Five version sources of truth                | Run version alignment tests  | All exactly equal `0.3.0`                                 | Bootstrap, SEA, MCP unit |
| BUV-031 | `0.2.1` and `0.3.0` caches coexist           | discover plugins             | Only `0.3.0` loads, no duplicate diagnostic               | Adapter unit             |
| BUV-032 | Browser Use source lacks `docs/recording.md` | filesystem/SEA seed          | Completeness check rejects the broken assets              | Bootstrap, SEA unit      |
| BUV-033 | Desktop/remote runtime asset scripts         | Check required-path contract | `docs/recording.md` exists on both local and remote paths | Desktop, Server unit     |

## 5. Completion gates

- The five version sources of truth and explicit version assertions are unified at `0.3.0`;
- The current cache fixture uses `0.2.1` as stale and `0.3.0` as current;
- All five release asset paths treat `docs/recording.md` as required;
- Browser Use, Bootstrap, Adapter, SEA, Desktop, and Server targeted tests pass;
- `pnpm typecheck` and `pnpm lint` pass.

## 6. Verification results

| Verification item                 | Result                                               |
| --------------------------------- | ---------------------------------------------------- |
| Browser Use plugin                | 6 files / 32 tests pass                              |
| Bootstrap plugin distribution     | 2 files / 41 tests pass                              |
| Adapter stale/current cache       | 1 file / 66 tests pass                               |
| SEA Browser Use release/alignment | 2 tests pass                                         |
| Desktop + Server runtime assets   | 2 files / 116 tests pass                             |
| `pnpm typecheck`                  | Pass                                                 |
| `pnpm lint`                       | 0 errors; pre-existing repository warnings unchanged |
