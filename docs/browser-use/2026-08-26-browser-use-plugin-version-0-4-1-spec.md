# Browser Use plugin 0.4.1 version synchronization specification

> Date: 2026-08-26  
> Status: implemented and verified  
> Related change: allow `browser.evaluate` to perform page side-effect operations and remove the outdated "no side-effect code" description.

## 1. Version decision

This change alters Browser Use runtime behavior and model-visible documentation: `evaluate` no longer executes in read-only mode, and page writes, submissions, and other side effects are the caller's responsibility. It therefore ships as the patch version `0.4.1`, preventing existing official plugin caches and SEA assets from continuing to provide the legacy behavior under the `0.4.0` identity.

## 2. Version source of truth

The following five places must remain completely consistent:

1. `apps/pixcode-cli/packages/browser-use-plugin/package.json`;
2. `apps/pixcode-cli/packages/browser-use-plugin/.pixcode-plugin/plugin.json`;
3. Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`;
4. SEA `officialSeaPlugins`;
5. MCP `NODE_REPL_SERVER_VERSION`.

The tests also cover the official cache path and version-alignment assertions, preventing a change to only the package or only the packaging manifest.

## 3. Release and cache path

```text
package / manifest / Bootstrap / SEA / serverInfo = 0.4.1
                         |
                         v
 filesystem / SEA / Desktop / remote official assets
                         |
                         v
 seed temp -> atomic promote -> browser-use/0.4.1
                         |
                         v
 the evaluate page side-effect capability takes effect together with the latest documentation
```

## 4. Compatibility boundaries

- `evaluate` allows page side effects, but the host retains unified side-effect auditing and log classification.
- The desktop continuous path and the Web remote replayable path do not change delivery semantics because of the version upgrade.
- `0.4.0` may remain as a legacy cache; official discovery should point only to `0.4.1`.

## 5. Verification

- The Browser Use plugin, Bootstrap, Adapter stale/current cache, and SEA version-alignment tests pass.
- The root repository `pnpm typecheck` and `pnpm lint` have passed; lint retains only pre-existing repository warnings.
