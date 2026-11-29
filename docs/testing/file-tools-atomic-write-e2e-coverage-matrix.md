# File Tools Atomic Write E2E Coverage Matrix

## Scope

This Matrix Overwrite CLI Here you go. `NodeFileSystemAdapter.writeTextFile` The real file system path, the goal is to prevent `Write` / `Edit` The execution slot is lost after the change has been made to an enforceable script.

This matrix is divided into two layers: `FT-AW-01` to `FT-AW-03` Yes. CLI/adapter Serial sure return, no access. conversation-session It's... `manual-review/pending` Processes; `FT-AW-04` It's for manual review and promotion. conversation-session Replay Candidate, use case-local DeepSeek fixure and case quality validates the authorized behaviour of a real desktop session, but is not a default quality doorbar.

Achieved calibre: `NodeFileSystemAdapter` Default `atomic: true` Writing for use `O_NOFOLLOW` Temp files, copying permissions, sync, rename; If the atomic path fails, thetemp and fallback to `O_TRUNC` Non-atoms write target files. This fallback could cut off the target under an abnormal disk error; This round of competences returns to accept the act for the time being, without adding an additional loop or fault-injection hook.

This matrix only covers permission retention and symlink rejections; Do Not Overwrite `PIXCODE_E2E_FS_FAULTS`, atomic temp/rename Could not close temporary folder:%s The associated storage failure is still attributed to `D02` Product syntax confirmation.

## Case Index

| ID       | Status  | Spec / harness                                                                                                                                                                                              | Setup                                                                                                                          | Action                                                                             | Assertion                                                                                                                                                          |
| -------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FT-AW-01 | covered | `apps/pixcode-cli/e2e/file-tools-atomic-write/run.mjs` / `write-preserves-executable-mode`                                                                                                                  | POSIX Temporary workspace; Existing `0755` It's... `write.sh`; Yes. `Write` Get ready, read state                              | Call built dist `writeToolEntry.handler` Overwrite File Contents                   | (a) Update of the document; Mode still is `0755`                                                                                                                   |
| FT-AW-02 | covered | `apps/pixcode-cli/e2e/file-tools-atomic-write/run.mjs` / `edit-preserves-executable-mode`                                                                                                                   | POSIX Temporary workspace; Existing `0755` It's... `edit.sh`                                                                   | Call built dist `editToolEntry.handler` Replace Text                               | (a) Update of the document; Mode still is `0755`                                                                                                                   |
| FT-AW-03 | covered | `apps/pixcode-cli/e2e/file-tools-atomic-write/run.mjs` / `write-rejects-symlink-target`                                                                                                                     | POSIX Temporary workspace; `link.sh` Point `target.sh`                                                                         | Call built dist `writeToolEntry.handler` Write symlink Path                        | Throw `Refusing to write through symlink: ...`; The real target content is not rewritten                                                                           |
| FT-AW-04 | partial | `packages/desktop/test/e2e/conversation-session/tools/conversation-session-file-tools-atomic-write.test.ts` / `Write and Edit Should be retained after modifying the executable script POSIX execution bit` | Electron/WDIO Default workspace; Two already. `0755` Scripts; case-local Provider replay fixed `Read -> Write -> Read -> Edit` | Sends a program, real conversion runtime execution `Write` and `Edit` tool handler | The candidate has UI, content and Mode claims. Manual review and promotion of current V4 behaviour is required before default is included E2E Doors are forbidden. |

## Run Commands

From repo root:

```bash
pnpm --filter @pixcode/contracts build
pnpm --filter @pixcode/shared-types build
pnpm --filter @pixcode/adapters build
pnpm --filter @pixcode/core build
node apps/pixcode-cli/e2e/file-tools-atomic-write/run.mjs
```

`run.mjs` returns sskiped on Windows because Windows has no peace POSIX `0755` Same mode syntax.

Window Level E2E:

```bash
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/tools/conversation-session-file-tools-atomic-write.test.ts
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-file-tools-atomic-write.json \
  pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/tools/conversation-session-file-tools-atomic-write.test.ts'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/tools/conversation-session-file-tools-atomic-write.test.ts'
```

If we follow up, `FT-AW-04` Inclusion `conversation-session-verified` Docker suit, implement container access:

```bash
E2E_SPEC=./test/e2e/conversation-session/tools/conversation-session-file-tools-atomic-write.test.ts pnpm run test:e2e:container
pnpm --filter @pixcode/desktop e2e:docker:admit -- --spec ./test/e2e/conversation-session/tools/conversation-session-file-tools-atomic-write.test.ts --verified --artifact packages/desktop/.e2e-artifacts/<run-id> --apply
pnpm run test:e2e:container:conversation
```

## Lifecycle Decision

- `manual-review/pending`:`FT-AW-04` It is currently located in that directory and can only be used as a candidate. Although semantics are derived from the confirmed filesystem bugfix, you still need to play back the current V4 before promotion is completed.
- `fixtures/upstream` / `fixtures/cases`:`FT-AW-01` to `FT-AW-03` Not used; `FT-AW-04` Must use case-local ♪ For you, please fix ♪ `Read -> Write -> Read -> Edit` The tool calls the contract.
- `e2e:fixture:check`:`FT-AW-04` Must run to prove that the contract is consistent with the contract.
- `e2e:promote`: Manually confirm the current V4 UI / network / snapshot with the process after claiming stability `FT-AW-04` Promotion Back Default conversation-session Catalogues, and syncs this matrix status.
- Docker admission: Only `FT-AW-04` Needed access. `conversation-session-verified` (a) For containers suite; You must pass the list before entering. `replay-isolated` Again. `e2e:docker:admit` Sync Docker preset and access documents.
- `pnpm --filter @pixcode/desktop typecheck:e2e`: as end-door prohibition to keep, prevent E2E The type environment was damaged by the modification of this test facility.
