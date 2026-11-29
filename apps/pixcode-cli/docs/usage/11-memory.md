#11 · Commands and Memory

`AGENTS.md` is the instruction provided by the user or project, and Memory is the memory accessed during operation. Both may affect model inputs, but are controlled in different ways.

## AGENTS.md

The current command assembly will merge `~/.pixcode/AGENTS.md` in the user directory with the project `AGENTS.md` found in the workspace, user first, then project. The workspace scope and the current effective directory affect the search results; do not assume that the command files in each parent directory will be superimposed, and do not assume that the command file names of other products will be automatically imported.

When verifying that an instruction enters context, use controlled insensitivity tags or inspect the actual request to avoid relying on the model to claim "read". Concurrent evaluation should use isolated user directories and fixed workspaces, and record the content hashes of these two instruction files.

## Memory switch

The total memory capacity is controlled by `features.memory`, and the usage behavior is also controlled by `memory.use`. When memoryless control groups are required, explicitly turn off both in the run configuration:

```json
{
  "features": { "memory": false },
  "memory": { "use": false }
}
```

Normal `--prompt` and `--target` do not enable automatic memory retrieval by default; this does not mean that existing memories will not be read or affect the context. When isolation is required, use both a new user directory and a new data base directory.

## Memory experiment

```sh
pixcode --prompt "Perform this memory experiment task" --memory-bench --mode yolo --json
```

`--memory-bench` is for prompt only, requires memory to be enabled first. It turns on automatic extraction and waits for the extraction to complete before returning results. There is no fixed wait deadline for ingestion by default; experiment launchers should set their own run time limits and log cancellation statuses.

Success of the main task does not guarantee successful extraction. Observe the main task results, extraction diagnosis and subsequent recall performance respectively. Experiments should be designed separately for single-round results, cross-round learning, and cross-task reuse to avoid bringing the memory of the previous sample into the next independent sample.

Do not directly edit the active session database to clear memory. Prioritize creating a new data directory for the experiment; it is necessary to retain the memory for explicit reuse when doing cross-round experiments, and record the reuse relationship.
