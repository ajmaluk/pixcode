# 11 A Provider Runtime Full release Functional Restore

> State: Finished
>
> The date of the event is 2026-08-25
>
> Task characteristics: [`Todo 11`](./todo-11-provider-runtime-composition-boundary-cleanup.md) review Functional repair of the discovery in the
>
> The following is a list of the most common types of cartridges in the world: [`../design/registry/runtime.md`](../design/registry/runtime.md)

## 0. Task positioning

This article only fixes the problem that the Agent Protocol process does not release the full Provider process resources. It is a functional flaw in Todo 11 review discovery, but can be implemented separately without relying on Todo 11 to make subsequent rulings on the boundaries, naming and public API of the Runtime combination.

This task is not intended to cover architectural problems with temporary underpinnings. The meaning of the temporary shutdown is: during the Todo 11 overall shutdown, the previous restorecurrent already has a lifecycle object that has declared full release semantics; in the future, the newest outermost owner will continue to assume the same release responsibility if the Todo 11 is reassembled.

## 1. Problems have been confirmed

The most recent outer layer result of `startProcessProviderRegistryRuntime()` returns the following resources:

```text
Process Provider Registry Runtime
|- Credential Store subscriptionJust Standalone Prompt/TUI)
|- Model Selection Config Repository
|  `- Node fs.watch
`- Node Provider Registry Runtime
   |- Provider Registry Service
   `- Provider Config watchers/repositories
```

The external `dispose()` will release all resources under ownership; the internal `runtime.dispose()` will only release Registry and Provider Config resources.

The current entry point behavior is inconsistent:

| entry point    | Current release call                                          | result                                |
| -------------- | ------------------------------------------------------------- | ------------------------------------- |
| Prompt CLI     | The exteriors of the `providerRegistryRuntime.dispose()`      | Full                                  |
| TUI            | The exteriors of the `providerRegistryRuntime.dispose()`      | Full                                  |
| Protocol Agent | The first is the `providerRegistryRuntime.runtime.dispose()`. | Missed the Model Selection Repository |

The normal boot environment of the Protocol Agent provides a Model Selection Config filepath. Repository Create a permanent `fs.watch` after the first `read()`; only releasing the inner layer Runtime will not close the watcher.

So the current exit link is actually:

```text
Protocol transport close
        |
        v
Protocol finally Cleanup inside Registry/Config
        |
        v
Model Selection fs.watch Still alive
        |
        v
Node event loop It is not natural to consume
        |
        v
CLI exit watchdog Compulsory after expiry process.exit
```

This does not change the model selection result or damage the configuration, but will turn the normal Protocol Agent out of the error into a mandatory out of the watchdog dependent.

## 2. Repair the target

1. Protocol Agent withdraws to call back the outermost layer of `startProcessProviderRegistryRuntime()` resulting in `dispose()`;
2. A call simultaneously releases Model Selection Repository,Registry and Config file resources;
3. Keeping the behavior of the Prompt CLI, TUI and Host existing lifecycle unchanged;
4. After withdrawal, the Model Selection watcher no longer involved in this task prevents the event cycle from naturally running out.
5. The test releases the entry point to the outermost owner, and no longer manually releases the Repository and the internal Runtime, respectively, to mask the ownership error.

## 3. Implementation of the key points

### 3.1 Is a first-come, first-served failures test.

- Added a combined release test for Process Provider Registry Runtime, which demonstrates that the outer layer `dispose()` will release the Model Selection Repository, and continue to release the inner layer Registry/Config;
- Add an assert to the Protocol Agent cleanup, proving that finally the call is the `dispose()` of the full owner, rather than just releasing its `runtime` members;
- The `modelSelectionConfigRepository.dispose()` + `runtime.dispose()` manual combination in the existing test will be changed to the external `dispose()`, so that the test complies with the production ownership agreement;
- The test should not rely on the CLI's one-second exit watchdog to determine the cleanup success.

### 3.2 Modified Protocol cleanupentry point

The first step is to release the inner layer of the Protocol Agent finally:

```ts
providerRegistryRuntime?.runtime.dispose();
```

The first is the "Outermost Owner" release:

```ts
providerRegistryRuntime?.dispose();
```

Continue to execute the existing `runProtocolCleanupStep` to ensure that single failures do not skip the subsequent Telemetry shutdown or cover the original error.

### 3.3 Maintains the existing release order

The `dispose()` is not redesigned. Keeping current order:

1. Stop receiving new changes to Standalone Credential;
2. close Model Selection Repository watcher;
3. Release the Registry and Provider Config resources.

Protocol entry point current does not create Standalone Credential subscription, so the actual leak this time has been confirmed is only for Model Selection watcher; calling the full owner ensures that the new external resources will not be bypassed by Protocol again in the future.

## 4. Not a target

- Runtime alignment, renaming or combination root reconfiguration that does not execute the Todo 11 candidate;
- Do not delete `NodeProviderConfigRuntime`, `NodeProviderRegistryRuntime` or Services Runtime;
- The final public API for Node Config resources is not judged;
- Do not change the status of the Registry in the Host and Agent maintaining processes;
- The model selection does not change the read, save, sync and default semantics.
- Not adjusting the CLI exit watchdog; the watchdog continue as the final resting place of the unknown remaining phrase handle, and cannot replace the normal release of the resource owner;
- Do not extend the processing of Standalone Credential refresh after it has been started with the limited asyncwindow of shutdown concurrency unless the test is performed to demonstrate that it has created independent functional failures.

## 5. Acceptance standards

- The Protocol Agent finally only calls the outermost layer of the Process Provider Registry Runtime `dispose()`;
- After configuration of the Model Selection filepath and execution of `read()`, complete disposal of the meeting closes the corresponding watcher;
- After disposing of the Model Selection Repository, the internal Registry/Config has also been released;
- The Prompt CLI and the TUI's existing outer layer release behaviour remain unchanged;
- When another resource fails in the cleanup, the full release of the Provider and the Telemetry shutdown are still executed according to the existing bypass rule;
- The unit test is passed;
- The `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check` was passed;
- After completion, submit the Conventional Commitment.

## 6. Implementing the result

- The protocol cleanup has been changed to release the full owner returns `startProcessProviderRegistryRuntime()`, no longer bypassing the Model Selection Repository;
- Lifecycletest packs real Process Runtime, observes the outer layer and the inner layer dispose respectively, proving that Protocol only calls the outer layer owner;
- After the combined test proves complete disposal, both the Model Selection Repository and the Node Provider Registry Runtime are rejected again.
- The manual `repository.dispose() + runtime.dispose()` in the existing test has been unified as owner dispose;
- Review At the same time, the discovery Standalone CLI importer still refers to Todo 35 Effective→Personal projection that has been deleted, now synced to the Todo 35 enclosure and matched to the independent test, to avoid the real CLI legacy migration being silently converted into a blank configuration;
- Bootstrap is a directed test 27, bootstrap typecheck, root lint, targetfile format check and `git diff --check` are both passed.
