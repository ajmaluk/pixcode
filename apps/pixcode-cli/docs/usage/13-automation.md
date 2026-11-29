# 13 · Batch tasks and running records

The CLI can act as a task executor; data preparation, environment isolation, resource budgeting, and scoring are taken care of by external initiators. The containers, timeouts, patch extraction and scoring protocols of ready-made benchmarks still need to be adapted separately, and a successful prompt cannot be regarded as a benchmark integration completion.

## What conditions are fixed for each sample?

Save build commits or binary SHA-256, CLI version and doctor output, platform, model and provider protocols, non-sensitive model options, task inputs, workspace commits, extension manifests, tool filters, permission modes, and runtime limits. Do not archive API Keys and login credentials.

Each independent sample uses independent working directory, user directory and data base directory. Just changing the sessionId or just setting `PIXCODE_STORAGE_DIR` is not enough to isolate personal configuration, plug-ins, memory and user instructions. Experiments that allow reuse across rounds should explicitly document the reuse relationship.

## Cross-platform startup method

The following Node.js snippet shows the parameter array and child process environment. The real path and task text are passed in by the caller; do not splice model output into a shell command. The example assumes that the model configuration and run configuration have been written into the corresponding directory of `runHome`. For the specific format, see [Configuration](03-config.md).

```js
import { spawn } from "node:child_process";

// These values ​​are provided by the task launcher and are not executed from the model output.
const executable = process.argv[2]; // Absolute path of SEA; Node bundle uses Node path
const workdir = process.argv[3];
const runHome = process.argv[4];
const prompt = process.argv[5];
if (![executable, workdir, runHome, prompt].every(Boolean)) {
  throw new Error("Requires executable, workdir, runHome, prompt");
}

//Constructed from a whitelist of controlled environment variables in actual tasks, personal credentials are not inherited.
const env = {};
for (const [key, value] of Object.entries(process.env)) {
  if (/^(path|systemroot|windir|comspec|pathext|temp|tmp|tmpdir)$/i.test(key)) {
    env[key] = value;
  }
}
Object.assign(env, { HOME: runHome, USERPROFILE: runHome, PIXCODE_DATA_BASE_DIR: runHome });

const args = [
  // When using Node bundle, add the absolute path of pixcode.cjs here first.
  "--prompt",
  prompt,
  "--cwd",
  workdir,
  "--mode",
  "yolo",
  "--disallowed-tools",
  "AskUserQuestion EnterPlanMode ExitPlanMode",
  "--output-format",
  "stream-json",
  "--no-color",
];
const child = spawn(executable, args, { cwd: workdir, env, shell: false });
child.stdout.pipe(process.stdout);
child.stderr.pipe(process.stderr);
child.on("error", (error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
child.on("close", (code, signal) => {
  process.stderr.write(`${JSON.stringify({ code, signal })}\n`);
  process.exitCode = code ?? 1;
});
```

This is just the startup snippet. The production launcher also needs to continuously write to stdout/stderr files, record start and end times, limit disk usage, and have the container or process manager set the runtime limit and terminate the entire process tree. You can't just kill the parent process and assume all Bash, MCP, and background tasks are finished. Verify process tree cleanup by target system.

`-p` does not exit before the background work is completed, regardless of the value of `--agent-always-background`: after the first round, the process waits until there are no running background tasks (Agent, Bash, workflow), and no running or queued rounds before writing the results and exiting. The round triggered by the completion notification is also within the waiting period, so when the process exits, the task product has been written and scoring can begin. There is no timeout for waiting: a resident process started by the model in the background (such as a development server) will keep running, and the running time limit is set by the launcher. `--target` and `-p` starting with `/goal` and `/expert` follow the command path and wait after the command returns; the target continuation is postponed when encountering a background task, and the notification round continues running in the runtime, all of which are included in the waiting. This type of run outputs the `response` of the command itself and does not collect the text of subsequent rounds. When receiving a signal from Ctrl-C or the launcher during the waiting period, the process does not write the result: stdout is empty, the error is written to stderr, and the exit code is the value corresponding to the signal, so the launcher can distinguish between interruption and normal end by only looking at stdout. For rules, see [Headless runs of dwf launch](../../../../docs/dynamic-workflow/launch.md#headless-runs).

## How to determine a run

```text
Startup failed/cancelled/timed out → Save failure evidence and do not judge success
End normally → parse output → check tool errors and task products → independent scoring
Independent scoring completed → Generate sample status and scores
```

Preserve `sessionId`, `traceId`, `turnId`, original exit code, signal and timeout status. The JSON response is the final answer; stream-json contains the event and the final result. Neither is equivalent to a full provider request/response, nor is it automatically equivalent to a trainable conversation.

Resume tasks should use `--resume` explicitly and keep the same isolated data directory; do not let concurrent samples compete for the "most recent session" of `--continue`.

## Training trajectory and model-io

Default model-io logs are used for diagnostics and may use full/delta/tail expressions, field clipping and retention by file size. The standalone CLI should not be assumed to have the app's full model-io retention options enabled. Production default limited retention is typically 64 MiB per file, retaining the last 3 session files; development default caps vary. Check the [retention policy] of the current build before starting collection (../../../../docs/model-io-full-retention-setting.md).

The source code repository provides independent testing aids and is not packaged into production SEA. For existing logs in compatible formats, the conversion command is:

```sh
pnpm --filter @pixcode/prompt-trajectory model-io -- --input /absolute/path/to/model-io-session.jsonl --out /absolute/path/to/derived
```

The converter defaults to focusing on the main pass, unrolling recoverable increments, and processing them as contiguous segments; it cannot make up for clipped, overwritten, or missing requests. Non-incremental requests also cannot be directly interpreted as provider cache misses. For the output format and recording tool description, see [Trajectory Tool](../../tools/prompt-trajectory/README.md).

This time, execute the above command on the default log generated by the current source code, and get `model-io request.body must contain a messages array.`: `request.body.messages` in the record has been cut off, and the converter requires this field. This path has not passed actual transformation acceptance and cannot be used directly as a training data pipeline. Keep original logs and errors; don't force-fill internal `request.messages` back into the provider request body to fake a complete record. The default log for this run is located in `.pixcode/cli/rollout/` in the quarantine data directory.

The `record:prompt` of the same helper package was fixed on 2026-10-21 and verified with local mock upstream that recording is possible. Each recording uses a temporary home and `PIXCODE_STORAGE_DIR`, and does not read the user's skills, plug-ins and session libraries; before recording with a real model, you still need to provide `--model` and `--upstream-base-url` according to [Trajectory Tool](../../tools/prompt-trajectory/README.md).

When training data is needed, the collection layer, protocol, message sequence, correspondence between tool call and tool result, failed sample strategy, and privacy handling should be clarified. Use a controlled provider to log the full request/response and validate against CLI tool events; don't just collect the final answer or let the model relay the trace.

When collecting, point the `api.baseUrl` in [Personal Model Configuration] (03-config.md) to the recording service managed by yourself and compatible with the selected protocol, and then use the ordinary CLI to perform the task. The recording service is responsible for forwarding and saving real requests/responses; retains the order of streaming fragments, associates calls and results by tool call ID, and excludes authentication headers. Use a checkable tool task to verify that records are complete before running the batch task. This process does not rely on the above warehouse auxiliary package.

## Validation scope

This guide was checked against the current source code on 2026-10-14. Built CLI on macOS arm64 and verified personal provider configuration, plain JSON, stream-json, explicit session recovery, Bash execution, plan rejection and sync Hook rejection with local mock Chat Completions service. Also verified the local plug-in structure, skill and command discovery, and project Hook trust review/grant/revoke. The simulation service verifies the wiring and format and does not represent the real model effect. The default model-io log conversion fails, the reason is as shown above; the auxiliary package record:prompt is used for local simulation upstream verification after being fixed on 2026-10-21.

This verification was performed in the source code workspace, and a complete open source export tree was not constructed separately. Windows, Linux, all SEA targets, real providers, MCP remote authorization and complete benchmark scores are not accepted one by one in this document update. Perform minimal tasks for the target environment before use; do not interpret this guide as a statement that all platforms and extensions have been tested.
