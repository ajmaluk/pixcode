# The first step is to create a new, more efficient, and more efficient system. 2026-08-24

> **environment review note:** has been used to access the SSH relayaccess in-house asset service via MacBook Pro and to run the entire `pnpm bootstrap` with the use of a warehouse-locked **Node v 24.14. 0 + pnpm 10.33. 2 ** successfully executes the entire `node-pty`. Installing Desktop 0 rebuild, Agent/CUA bundle, native-search-tools download and validation, workspace build and Desktop build were both successful, bootstrap and the final exit code for 7. Then run back to the 30 file, and the result is ** 128 post failure, 4 post passes, post is skipped**, and the failure set remains completely unchanged. As a result, the lack of installed, unfinished bootstrap, and the lack of internal download failure and the small variation of Node have been ruled out.

## Summary

In Linux localenvironment, the latest `origin/staging` is independently verified by a detached worktree:

- staging SHA: `0e867f1323` (`Merge branch 'fix/tool-call-display-consistency' into 'staging'`);
- A 9 testfile that was reported in a pre-push full-volume test;
- The following is the list of the most commonly used methods for staging the results:** 30 article failure**;
- Provider Refactor current branchresult:** 32 article failure, 12,366 article passed, 25 article skipped**;
- The two share the same 30 clauses of Windows packaging, macOS notarization and CUA failure;
- Current branch additional 2 article Settings source code guardfailure, has been fixed by staging submit `4f0b024f73`;
- Therefore, the subject of the Provider Refactor's pre-push failure is not the current Provider modification introduction, and the latest staging cannot be done through the gate under the same environment.

## Environment

```text
OS: Linux
Verify for the first time Node: v24.19.0
Reviewed Node: v24.14.0Warehouse locked version
pnpm: 10.33.2
Warehouse expectations Node: 24.14.0
Vitest: 4.1.4
staging: 0e867f1323
```

Verify using the independent staging worktree, without modifying the Provider Refactor current workspace. There is no difference between staging and current CUA catalog versions; Services CUA test replicates the same installed catalog depending on.

## 30 Article failure of staging

### Windows release packaging: 2 1

file:

- `packages/pixcode-server-cli/test/releaseInstaller.test.ts`
- `packages/pixcode-server-cli/test/packaging.test.ts`

failurecase:

```text
release installer
  × installs a Windows zip and writes a launcher that is safe for quoted paths

stageRelease
  × stages a Windows target with a cmd launcher and zip archive
```

The representative error:

```text
Error: spawn zip ENOENT
```

### 2. MacOS notarization: 3

file: `packages/desktop/test/notarizeMacosScript.test.ts`

failurecase:

```text
× testenvironment DMG Bring it on TEST The certification process should be completed at a later date
× retries transient notary upload failures before continuing
× Officially release After the lack of installation app The path should not be taken when it is accepted notarization The result is a success.
```

The representative error:

```text
scripts/notarize-macos.sh: line 92: integer expression expected
[notarize] dmg not found ... for arch=arm64
```

The script deals with the `stat` output as an integer on Linux, and then mistakes the DMG test for not existing.

### The following is the list of the most commonly used names for the name of the company: 3 2

file: `packages/desktop/test/cuaHelperDevIdentity.test.ts`

failurecase:

```text
× skips import entirely when the identity is already trusted and listed
× reuse-branch success returns without scope errors and reports persist state
```

The representative error:

```text
expected security import calls to have length 0, but got 1
expected result.ok to be true, but got false
```

### The following is the list of the most commonly used methods of calculating the number of times a computer can be used: 4 8

file: `packages/desktop/test/cuaSystemSettingsWindowWatcher.test.ts`

failurecase:

```text
× parses a JSON line into the latest bounds
× reassembles bounds split across chunk boundaries
× keeps only the last line when several arrive in one chunk
× picks the largest layer-0 window so modal sheets do not hijack the anchor
× reports null once the settings window closes (empty array)
× fails open when the process exits or errors
× never spawns twice and kills the child on stop
× does not throw when the binary is missing (spawn throws synchronously)
```

The representative error:

```text
expected watcher.latest() to equal window bounds, received null
expected spawnProcess to be called once, received 0 calls
expected error event not to throw, but Error: ENOENT was thrown
```

### 5. Services CUA Node Helper: 10

file: `packages/services/test/cuaPermissionBrokerNodeHelper.test.ts`

failurecase:

```text
× does not expose missing or non-function raw-input/PiP exports from a legacy addon
× kills a timed-out capture, cleans its temp dir, and allows the next request
× serves observation/screen/clipboard methods behind the token over a real socket
× rejects an unauthenticated method call (helper requires the token)
× self-terminates (startup-claim watchdog) when no client claims it within the TTL
× does not report startup-timeout termination when an admitted action cannot drain safely
× freezes an unclaimed startup epoch before late authenticate + broker_info can pass health
× retries an explicit terminal stop after timeout until the admitted action drains
× terminal stop cancels a window-scoped native hold without waiting its 30s duration
× does not self-terminate once a client has authenticated (claimed)
```

The representative error:

```text
preventActivation must stay fail-closed: expected function to be undefined
expected captureWindowPng(...) to return PNG bytes, received null
TypeError: native.probeAccessibility is not a function
```

### 6. Services CUA Helper Host: 5

file: `packages/services/test/cuaPermissionBrokerHelperHost.test.ts`

failurecase:

```text
× permission refresh Reboot but reuse socket/tokenAfter successverify, delete marker
× marker complete Reserved after first failure handleRetry only cleanup marker And not to restart health H2
× The outside stop In the old transport After retirement confirm cleanup pending refresh marker
× permission refresh of H1 Not responding TERM Prohibited SIGKILL and H2 launchand keep marker
× permission refresh of H2 launch After failure fail closedNext time, we can. fresh And back reused=false
```

Common error form:

```text
CuaHelperError: Failed to verify the live PixCode Computer Use process identity
Caused by: ENOENT: no such file or directory,
rename '<socket>.pending' -> '<socket>'
```

## Current Provider Refactor branch additional 2 article failure

file:

- `packages/ui/test/settingsSubagentRowContent.test.ts`
- `packages/ui/test/settingsSkillScopeBadge.test.ts`

failurecase:

```text
× uses the shared scoped resource-list structure
× does not repeat scope metadata beside the skill name in Plugin
```

Both of these articles have been approved in `origin/staging@0e867f1323`. The following is a list of the most common types of staging:

```text
4f0b024f73 fix(ui): The source code guardassert to update resolvePluginDisplayName
```

So it is expected that after the latest staging, the pre-push gate will be reduced from 32 to 30, but it cannot be greened overall.

## Repeat the command

The full pre-push:

```bash
pnpm verify:pre-push
```

The following files are used to run only the staging of the 7 file that still fails:

```bash
pnpm exec vitest run \
  packages/pixcode-server-cli/test/releaseInstaller.test.ts \
  packages/pixcode-server-cli/test/packaging.test.ts \
  packages/desktop/test/notarizeMacosScript.test.ts \
  packages/desktop/test/cuaHelperDevIdentity.test.ts \
  packages/desktop/test/cuaSystemSettingsWindowWatcher.test.ts \
  packages/services/test/cuaPermissionBrokerNodeHelper.test.ts \
  packages/services/test/cuaPermissionBrokerHelperHost.test.ts
```

## The Conclusion

Current Provider Refactor's Directional Provider, Adapter, Bootstrap, Services, Protocol and UI regression have been adopted; blocking force-with-lease push is a warehouse pre-push to block the hard drive for full single measurements. The latest staging also reproduces the 30 clause in the same environment, so these cross-platform/CUA baseline tests need to be repaired or adjusted separately, and cannot be attributed to the Provider Refactor.

## Repair of the design

This 30 article is part of the cross-platform test access flaw, which does not change the product semantics of CUA, release or Provider:

- Windows ZIP has been documented to implement async Node in the warehouse, no longer requiring the test machine or release machine builder to pre-install the `zip` command;
- notarize The mtime read of the script is compatible with BSD/macOS and GNU/Linux `stat`;
- The platform seam for the macOS identity and System Settings watcher test must be passed through the internal helper.
- The macOS Node Helper contract test is explicitly fixed to `darwin`, while the cross-platform broker test's fake native is complemented by the current platform ABI;
- Helper Host state test machines that do not start the real broker socket explicitly close transport rendezvous to avoid temporary directory length determining test branches;
- All repairs continue fail-closed, not by skipping the entire test set to hide cross-platform failure.

## Repaired results

2026-08-24 has been restored to the following design: the original 7 file was found to be `158 passed / 4 skipped` on Linux, and the original 30 file was lost. At the same time, the integration of Windows ZIP generation and security decompression into process-in-process async was implemented, removing the release machine's reliance on system `zip` and the GNU tar read ZIP errors. Current branches also use staging to sync the two other UI source guards that have fixed theassertresult of `4f0b024f73` without changing the UI product implementation.
