# Browser Use plugin 0.4.2 version synchronization specification

> Date: 2026-08-31
> Status: implemented and verified
> Related change: expose `node_repl` business failures to downstream analysis through the standard MCP `isError` semantics.

## 1. Version decision

This change alters the failure-result shape of the Browser Use MCP runtime. Failure results no longer use `message-only` to hide the standard error marker, so it ships as the patch version `0.4.2`, preventing the official plugin cache, Desktop built-in assets, or SEA artifacts from continuing to provide the new behavior under the `0.4.1` identity.

## 2. Version source of truth

The following five places must remain completely consistent:

1. `apps/pixcode-cli/packages/browser-use-plugin/package.json`;
2. `apps/pixcode-cli/packages/browser-use-plugin/.pixcode-plugin/plugin.json`;
3. Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`;
4. SEA `officialSeaPlugins`;
5. MCP `NODE_REPL_SERVER_VERSION`.

The version tests must validate the package, manifest, Bootstrap definition, SEA manifest, and serverInfo together, and cover the official cache path, preventing the source version, installed version, and release artifact from diverging again.

## 3. Release and cache path

```text
package / manifest / Bootstrap / SEA / serverInfo = 0.4.2
                         |
                         v
 filesystem / SEA / Desktop / remote official assets
                         |
                         v
 seed temp -> atomic promote -> browser-use/0.4.2
                         |
                         v
 the standard MCP failure marker takes effect together with the corresponding runtime
```

## 4. Compatibility boundaries

- Existing protocols such as `ToolResultPayload` are not modified, and no `resultStatus` is added.
- `0.4.1` may remain as a historical cache; official discovery should point only to `0.4.2`.
- The historical changelog and the `0.4.1` specification continue to record the legacy version facts and are not rewritten as the new version.

## 5. Verification

- The Browser Use plugin, Bootstrap cache, and SEA version-alignment tests pass.
- The root repository `pnpm typecheck` and `pnpm lint` pass.
