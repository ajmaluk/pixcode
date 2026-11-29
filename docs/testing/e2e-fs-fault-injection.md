# E2E FS Fault Injection

Objective: To provide a stable and re-emergible document system error injection capability for environmental failure outside the session area `ENOSPC`,`EACCES`, damage snapshots, log failure, etc. case can be reproduced locally, CI, Docker with the same protocol, rather than relying on a real disk to fill or manually change permissions.

Associated case:

- `D01`\_Other Organiser `ENOSPC`
- `D02`: workspace file written `ENOSPC`
- `D03`: provider/settings Save `EACCES`
- `D04`: Start recovery session snapshot damage
- `D05`: Log/artifact writing failed

## Injecting the border.

The file system failure can only be activated by testing the operational state. Default accept only `PIXCODE_ENV=test` (a) The injection configuration below; If the future needs to be enabled in a special debug package, it must be visible `PIXCODE_E2E_FS_FAULTS_ALLOW=1`, to avoid errors in the user production environment due to residual environmental variables.

First stage provides independent helper and first access `atomicWriteText` This configuration atom is written at the mouth. Follow-up access order:

1. provider `config.json` Atom Writing: Accessed, Overrided `D03` the core save path.
2. settings `setting.json` Direct writing: accessed, completed `D03` . The app settings save path.
3. Provider display order writes directly: Accessed to overwrite provider 's preference saving failed.
4. SQLite session DB open: accessed to overwhelm databases when started/recovered, available for `D04`.
5. SQLite session history write: Accessed `sqliteRun`, overwriteable `saveMessage` / `savePart` / `createSession` Waiting for writing to fail, serving `D01` and compact marker writes.
6. Workspace tool file writing: access `NodeFileSystemAdapter.writeTextFile` It's... `createParents`, non-atoms directly write and delete boundaries, to serve `D02`; Default `atomic: true` . The text is not available. The text is not available.
7. Tool access link: `NodeToolArtifactStore` , which will be used to create a directory and write text/ binary, to serve `D05` The artifact branch.
8. CLI logink: Access `NodeLoggerFactory` to create and create a log directory JSONL Append, overwrite `D05` It's... CLI Logs write branches.
9. dsktopmain log link: access normal logs and webremote logs append, overwrite `D05` . The main desktop process logs are written to branches. The failure to create the start-up log catalogue remains current, and the subsequent change to a complete misincorporation requires a separate confirmation of product expectations.

### Workspace Atomic write description

`NodeFileSystemAdapter.writeTextFile` Default `atomic: true` Paths: write to the Temp file, copy the original file permissions, sync, rename; If the tomic path fails, the Temp file will be cleaned, and fallback to `O_TRUNC` Non-atoms write to the target file. This fallback is... `ENOSPC` / `EIO` The target file may be cut off by error on an abnormal disk; The current file tools authority returns to accept this act for the time being.

To avoid test-only `PIXCODE_E2E_FS_FAULTS` Contamination of this prod logic, workspace default atomic Temp writing / name does not insert value hook. `D02` If a stable simulation of workspace is needed, use it if the writing fails. `atomic: false` directly written, parent directory created, deleted or other entered storage boundary; Whether or not to re-introduce a specific test Seam for the default atomic path requires a separate confirmation of the semantics of the product.

## Configure Format

Environmental variables:`PIXCODE_E2E_FS_FAULTS`

Value as JSON array, each rule describes a malfunction price equivalent class:

```json
[
  {
    "id": "D01-session-history-enospc",
    "code": "ENOSPC",
    "operations": ["writeFile", "rename"],
    "pathIncludes": "/.pixcode/",
    "maxMatches": 1,
    "message": "Injected ENOSPC while persisting session history"
  }
]
```

Field meaning:

| Fields         | Meaning                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| `id`           | Case id or fixture id, must be empty                                                                                  |
| `code`         | Node style wrong code, like `ENOSPC`,`EACCES`,`EPERM`                                                                 |
| `operations`   | Matches fs / status operations; Support `mkdir`,`writeFile`,`appendFile`,`rename`,`rm`,`sqliteOpen`,`sqliteRun`,`any` |
| `pathIncludes` | Path contains matching; The path will be unified. `\` Regulated `/`                                                   |
| `pathEndsWith` | Path Postfix Match                                                                                                    |
| `pathRegex`    | And regularize the path                                                                                               |
| `maxMatches`   | Maximum number of hits; Default `1`;`0` It means you've hit infinity.                                                 |
| `message`      | Injecting error readable statements                                                                                   |

Matching rules:

- `operations` Default equivalent to `["any"]`.
- `pathIncludes` / `pathEndsWith` / `pathRegex` matches all paths when all is defaulted.
- Multiple path conditions must be met when they exist simultaneously.
- `maxMatches` The default triggers only once, avoiding a subsequent accidental contamination that is irrelevant.

## Error Object

Node must keep the error from the injection. `ErrnoException` Shape:

```ts
{
  code: "ENOSPC",
  syscall: "writeFile",
  path: "/tmp/workspace/.pixcode/session.json",
  pixcodeFsFaultId: "D01-session-history-enospc"
}
```

So that the product layer can be handled by real error codes. E2E And it's also able to locate the rule of life.

## Evidence of acceptance

Every memory E2E At the very least, this evidence should be preserved:

| Layer          | Evidence                                                                              |
| -------------- | ------------------------------------------------------------------------------------- |
| UI             | User visible error, button state, queue/runtime Compliance with product expectations  |
| Runtime        | `activeInputId`, queue, session status, compact marker                                |
| Files          | Whether target files are missing, partially written, damaged or restored successfully |
| Log            | The same. `sessionId` / `inputId` Error code and restore log                          |
| Fault artifact | It's a hit. `id`,`operation`,`path`,`code` Number of hits                             |

## Current Status

Phase 1 has solidified the injection protocol, helper single measurement and will provider/config Use `atomicWriteText`,`setting.json` Father directory created/ non-atoms written/ deleted, tool description written, CLI JSONL I'm not sure if I'm going to be able to access the injection point. `D01-D05` Still holding. `decision-needed`, not even the product case is covered because of the injection capacity. Only if a business write point is connected to helper, and clear against case setup/action/assert , and then you can mark it in the overlay matrix. `covered`.
