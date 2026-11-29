# Desktop E2E Runtime Paths Design

## Background

Desktop conversation E2E , write runtime files on `/tmp`.macOS Down Node.js and POSIX Q: Q: What do you want to do? Windows Down Node.js Take it. `/tmp` Parsing to the current root directory, while Git Bash puts `/tmp` Maps to Windows User Temporary Directory. Cross process barrier may therefore appear "spec created release file, but child Bash never sees ".

BG25 There are no anomalies in the timing of the products. Failure occurred before Child Bash tool result, so child will not receive any follow-up questions, parent will not consume model-only reply. The goal of restoration is unity. E2E The file coordinate system, rather than modifying the syntax of coordonator, runtime common queue or background notification.

## Path contract

`.e2e-home` Continue to be isolated as the entire test process HOME; Case ad hoc files are placed in uniform Agent Practically execute workspace `PixCodeProject` Down `.pixcode-e2e/<case>`. Runtime log confirmed the child `workingDirectory` Pointing back workspace:

```text
.e2e-home/
└── PixCodeProject/                    Agent workspace cwd
    └── .pixcode-e2e/
        ├── shared/
        └── <case>/                  case-owned runtime files
```

The same document is expressed in two terms by consumer exposure:

```text
Node/spec/tool input: <native-or-portable absolute workspace>/.pixcode-e2e/<case>/file
Bash command:         .pixcode-e2e/<case>/file
```

- Node File API Use original absolute path.
- Read/Write/Edit/Glob/Grep Wait for the absolute path after the orthodox slash is normalized; Windows files API Accept `C:/...`, fixure does not need to be processed JSON A back slash.
- Bash started from workspace cwd, using platform unrelated POSIX Relative path, avoid Windows drive, Git Bash track and space TEMP Directory conversion.
- Each case clears its own directory; Share read-only input in `.pixcode-e2e/shared`.

## Replay fixture variable

Replay server receives static `fixtureVariables`, replace all strings before matching before loading. Path fixture use `{{e2eRuntimeRoot}}`, the value is by WDIO Based on Current `E2E_HOME_DIR` Calculating.

Replace must overwrite matcher, prompt, tool input, raw SSE ♪ Hey, hey, hey, hey ♪Existing withdrawals as requested `{{latestAgentId}}` Keeps the dynamic response variable and does not mix it with the static path variable.

Replay/capture server with WDIO Worker cross-process sharing artifact. Writer must write the whole thing first. JSON, and replace the target file with a rename to avoid reading between truncate and finished JSON.

```text
fixture JSON
  -> parse
  -> apply static fixtureVariables
  -> request matcher
  -> apply request-derived latestAgentId
  -> replay response
```

## Migration range

Clear `packages/desktop/test/e2e` Naked in running directory `/tmp`:

- Formal and manual-review/pending conversation specs;
- case-local With legacy DeepSeek play fixtures;
- case manifests;
- botsharness and unregistered tools snapshot etc. E2E Test data.

Migration does not change case ID, setup/action/assert, programr requests classification or Timing policy. Use normal unit test `tmpdir()` Create a real temporary directory, and completely deny access E2E A sample of parser that runs the file system is not part of this contract.

## Anti-return and validation

- Replay server to prove static variable participation first and then tool input/raw response.
- Path contract single scan `packages/desktop/test/e2e`, no resubmissions naked `/tmp`.
- Fixture checker verify the affected case manifest/provider Contract.
- Orientation replay overwrite BG25, BG21, permission, tool-cross-product Waiting for the real consumer.
- Implementation before completion `pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm typecheck` and `pnpm lint`.

## Non-target

- Do not modify desktop continuous, webremote replayable, snapshot, owner/lease Or workspace understanding.
- Do not introduce new Agent Runtime, protocol field or main/relay Status.
- No promises. CMD Implementation POSIX Bash fixture; Windows Desktop E2E Continue to use the existing Git Bash resource.
