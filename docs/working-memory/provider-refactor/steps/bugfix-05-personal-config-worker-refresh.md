# Bugfix 05: Worker Registry refresh of Personal Config

> State: Finished
>
> The date of the event is 2026-08-27
>
> The first is the "Connectiontest" feature, which is used to test the macOS Provider Settings. `provider-not-found`

> 2026-09-15 Locking Borders Modified: Common read in pure routing and specification formats no longer uses exclusive locks; import, standardized rewriting and update still use the original write locks. The following recordhistory schemes, current lock scope and concurrency constraints see [Read the lock to TODO](../../../analysis/2026-09-15-provider-config-read-lock-todo.md).

## 1. The problem is

After the user saves a new Personal Provider in Provider Settings, the Host Settings View shows the Provider, but the modelconnectiontest can be returned for a long time:

```text
Provider Registry It doesn't exist Provider: <providerId>
```

Repeat clickconnectiontest will not restore; Worker may restore after a file change, application restart or subsequent change.

This is not a normal asyncrefresh delay. Host and Core Worker each hold the Provider Registry in the process: Host save actively refresh their own Registry, and Worker only refresh when external changes are observed in Personal Config. Current The only means of observing the process is `fs.watch`; if the event is missed, the Worker will serve the old Registry indefinitely without any queries, active readings or other self-healing entry points.

## 2. Root cause

The first is to write the directory temporary file, and then `rename` to `config.json`. Current Personal Repository Listen to directory and read it again only when `fileName` is `null` or exactly equivalent to the target file name.

```text
Host
├─ write .config.json.<pid>.<time>.tmp
└─ rename tmp -> config.json
          |
          v
macOS / Windows / Linux of fs.watch Event form inconsistent
          |
          +-- Accurate reporting config.json --> Worker refresh
          `-- Temporary name, leaked event or watcher error --> Current realization is no longer self-healing
```

The three conditions for amplification are:

- Watcher `error` only releaseerrorevent, not cleanup or reconstruct failed instances;
- Readfailure after watcher trigger is only releaseerror, with no subsequent retry;
- Connectiontest activates only sync Account Config, does not re-read Personal Config, and continuous click query remains the same as the old Worker Registry.

The existing test uses `writeFile(config.json)` directly to simulate external modifications, without covering two independent Runtime with formal atomic write, nor does it cover a fully lost fileevent restore.

## 3: Final decision

Personal Config is no longer used by `fs.watch`. The repository retains only one mechanism for observing process change: low frequency, asynchronous re-reading of the target file and comparison of content revision.

```text
Repository start/read
        |
        v
record observed content revision
        |
        v
Async routing is default 1 Seconds
        |
        v
Read within the file lock Personal Config
        |
        +-- revision The same --> Unreleaseevent
        `-- revision Changes --> update observed revision
                              + release personal:poll-changed
                              + Registry It's normal. refresh
```

`fs.watch + poll` cannot be maintained for both long-term mechanisms, nor can the host/worker revision barrier, full Config transfer or Registry Snapshot sync be added. The local Personal Config file of readcurrent Environment only, not accessed by the service end, and not included in remote Built-in refresh.

## 4. Repository to achieve constraints

### 4.1 Single async roundabout cycle

- The first round of the `read()` or Runtime `start()` is followed by the start of the rounds.
- The default interval is about 1 seconds, and the test can be injected at shorter intervals.
- The next round is scheduled after each round is completed, and slow IO is not allowed to cause multiple read overlaps.
- Use asyncfile IO and existing file locks;
- Compared to formal content revision, without file name, mtime, size or inode;
- When revision is unchanged, do not release Source change, do not trigger Registry replace;
- Read, lock or parse temporary failure when reporting observed error, and continue the next round of attempts;
- Timer must be `unref()` and must not prevent Node from exiting the process;
- Repository `dispose()` cancels the next round of scheduling and no release event after the flightread is completed.

delete `FSWatcher`, directoryevent filtering, watcher error handler and watcher reconstruct the relevant state. The existing `watch?: boolean` should be changed to a semantics-specific polling option once and for all to express only testclose external observation changes without retaining the misnamed compatible layer.

### 4.2 The process is still in immediate release

When the Repository itself executes `update()`, continue to update `observedRevision` concurrency immediately after the atom is written: `updated`

```text
current Repository.update()
        |
        +-- Atomic writing completed
        +-- observedRevision = new revision
        `-- emit("updated")

The next round poll Read the same revision
        `-- Go back and do not go back emit
```

Therefore, Host save does not wait a second; only the Repository of other processes will catch up with it at the latest in the next round of rounds.

## 5. Connectiontest is actively refreshing

Modelconnectiontest is a diagnosis of configuration threads that have already been saved by the current server and cannot wait for the next round of consultations. After the connectivity request is received, the agent must initially refresh the Config Source and Registry process, find the Provider/Model and run the chain test using the formal Model:

```text
Host Save is done
        |
        v
Agent connectivity request
        |
        v
Worker Registry.refresh("provider-connectivity")
├─ Actively read Personal Config
├─ with current Account Config Together resolve
└─ Wait for it. Registry Release completed
        |
        v
Searching accurately providerId/modelId
        |
        v
Temporary create officially Model and test
```

This prevents the Host from directly executing the model HTTP request: Host does not have an official execution chain for Adapter/ModelFactory, and copying a set of connection protocols will result in a second set of behaviours that are both testsuccessful and true chat failure. Connectiontest is also not allowed from Renderer draft, Host Registry Snapshot or manually-inputed Provider Config create bypass Model.

When active refresh failure returns true Config/Registry error; Provider save but incomplete should still be used Registry cannot perform errorfailure, and cannot bypass Resolver.

## 6. Running semantics as usual

```text
Save the process       --> Instant refreshcurrent Registry
Other processes save     --> At least one. polling interval Following
connectiontest         --> The request starts with immediate action.
New Worker Starting   --> For the first time start/read Read the latest file
Worker Long-term survival  --> The ruling continues to provide final consistency
```

The Runoff refresh only affected later Registry searches and Model create. Active models that have been created continue to freeze, unwillingly rewriting their Provider Config, Model Config, Endpoint or accessmaterials.

Desktop Local Host, Web Remote and Remote Workspace both comply with the ownership of the target environment: each environment's host and worker only read the environment's own personal config. You can't query or copy local Personal Config to remote Environment.

## 7. Test plan

First write the failures test, then modify the production implementation.

### 7.1 Repository

- Two independent Personal Repository references to the same file, the write side uses the formal atom to write, and the observer releases a new revision at an interval;
- The discovery changes are still possible without any fileevent being provided;
- The same content, repeated atomic writing and `update()` in this process do not generate repeated notifications;
- The first reading is not finished and the next one is not started.
- The next round of file locks, temporary absence or readfailure, can be restored;
- `dispose()` cleanup Timer, which must not emit after the flightread is disposed of;
- Timer does not block the process from exiting;
- The code no longer contains the Personal Repository `FSWatcher` or `fs.watch`.

### 7.2 Registry and Connectiontest

- The Worker Registry can parse the new Provider in the new Currency tab after changes to Personal revision.
- Save Personal Provider connectiontest immediately after the polling interval, and you can find the Provider.
- The same process Registry is used after refresh for both active Session and temporary connectivity App;
- Config readfailure, Provider incomplete, Model not present, and retain accurate error.
- Connectivity Active Refresh does not create a second Registry,Provider Snapshot or test-specific Model DTO;
- Active Model has been created and is frozen after Registry refresh.

### 7.3 Regression

- Account Config continue is openly synced with existing Protocols, not integrated with Personal file queries.
- PixCode Built-in Active/LKG is the same as the remoterefresh mechanism;
- Model Selection,Provider Settings and the regular modelrequest end up seeing the same Registry fact;
- MacOS, Windows, and Linux are not dependent on their respective fileevent implementations.

## 8. Finished the standard

- Personal Config External changes are no longer dependent on `fs.watch`;
- Worker keeps up with new content revisions within a routine cycle, and the leaked event cannot cause permanent obsolescence;
- Connectiontest always searches the active refreshcurrent worker registry before the model;
- The process is not known to be cross-process revision protocol, Config/Registry Snapshot sync or Host model execution sidebar.
- The directed test, `pnpm typecheck`, `pnpm lint` and macOS virtual machine mouse save pass the connectiontest immediately after the mouse mouse.

## 9. Implementing the result

- Personal Repository has deleted `FSWatcher`, directoryevent filters and serial watcher refresh, changed to the default 1 seconds, completed a round of async content revision polling and timed the next round; Timer uses `unref()`, and `dispose()` no longer releasesevent after the first round;
- The same process `update()` still instantly releases `updated`, the routine reads the same revision and will be re-reported; temporary readfailure only reports once when it enters the errorstate, and subsequent routine continues retry and can be restored automatically;
- Provider connectivity protocol entry point is openly waiting for current Worker `ProviderRegistryService.refresh("provider-connectivity")` before searching for Provider/Model and create official Model, with no new Host request sidebar, Registry Snapshot or test special Model;
- `@pixcode/provider-node` 44 test, Services Provider Runtime 11 directed test, Bootstrap protocol 108 test and related typecheck passed; macOS lab testing remains in the final verification stage.
