# Memory E2E

This set of E2E runs from the real `createPixCodeApp` entry, using isolated temporary workspace/storage and local
scripted provider. It verifies that the Memory main link has been correctly assembled and does not rely on the online model:

- The Main Memory prompt is verbatim identical to the frozen fixture and persists in the tool continuation;
- scripted provider recognizes both `default-index` and `semantic-recall` contracts, and reads the current
  active branch;
- In the current `default-index` build, non-empty `MEMORY.md` is entered into each user-context source with exact request
  Main request, and according to the aggregate field semantics, the segment is rendered only once `# agentsMd`; no Selector request is sent,
  Do not inject `relevant_memory`;
- If the only production constant is switched to `semantic-recall`, the same runner verifies that there is no pointer/index, and in the complete tool
  Consume `relevant_memory` once after continuation;
- Existing facts in the project root will not be automatically modified by dormant Recall;
- Background Extraction, `MEMORY.md` pointer update, explicit drain and file placement after successful Main turn;
- Extraction provider request will abort immediately if it closes the session on the fly; close does not wait for its natural return and will be late.
  tool-use does not write files or trigger the next round;
- After Extraction is completed, create a new session and consume the new pointer from the request user-context source of the default branch, and still
  Do not send Selector request;
- custom agent persistent Memory prompt, tool projection, independent root and write;
- When Memory is disabled, no Memory prompt, selector, Extraction or root is created; the default prompt is
  `# Memory, notes and feedback` segments are sent as usual, not counting Memory injection.
- headless Runtime with `memory.extractionEnabled=false` still retains Main Memory prompt and current retrieval
  branch, but there is no Extraction request after explicit drain, the existing `MEMORY.md` and the fact file remain unchanged; the assertion is
  Main/Extraction category judgment, do not regard the Selector that allows asynchronous start or cancellation in semantic direct-answer as
  Evidence of Extraction gate.

run:

`--memory-bench` also starts the real child process from the CLI `run` entry, injects the isolation configuration and scripted provider, and verifies
The process is still alive when blocking Extraction, exiting after writing, and the default is headless, Memory is closed and SIGTERM cancels.
This fixture uses a non-streaming provider; the final output order of CLI text/JSON/stream-json is determined by `memory-bench.test.ts`
cover. Run `pnpm --dir apps/pixcode-cli/e2e/memory run e2e:bench` independently, and the product path is printed on the console.
Contains the provider capture, life cycle sequence, stdout/stderr, final Memory file and results of each scene.

```bash
pnpm --dir apps/pixcode-cli run test:e2e:memory
```

Reuse built products:

```bash
pnpm --dir apps/pixcode-cli/e2e/memory run e2e -- --artifacts /tmp/pixcode-memory-e2e
```

Output:

```text
provider-capture.json
trajectory.jsonl
trajectory-summary.json
memory-files.json
result.json
```

`trajectory.jsonl` saves the real provider request according to `main | selector | extraction | custom_agent` classification;
Evidence checking rejects any mixed combination of pointer/index and Selector/Recall based on the active branch in the build artifact.
The frozen fixture also uses `memory-provider-body.test.ts` to directly verify the request body contract; Desktop WDIO extracts the same `# Memory` segment and
`MEMORY.md` user-context source reuses this contract.
Dream currently does not have a product trigger entry, so the test entry is not added here; gate, lock, tool loop and
`memory_update` is covered by core runtime integration tests, and the final Anthropic Messages request body is
`memory-provider-body.test.ts` override.
