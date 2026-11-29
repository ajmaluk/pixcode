// E2E extension fixture (docs/plugins/extension-host.md §17.12, P3e): Pure JS, no build required.
// The composer.status command reads e2e-ext-approvals-step.json (use case writing) next to the plug-in directory each time it is clicked, and executes the operations inside in order:
// - watch / unwatch: subscribe or unsubscribe to ctx.sessions.onDidChangeInteractions, write one line for each event E2E_APPROVALS_EVENT
//   (id and kind of session, mode, interaction, kind:optionId of approval option), writes E2E_APPROVALS_WATCH_ERROR when the subscription ends with an error.
// - watchRows / unwatchRows: subscribe or unsubscribe rows for this session, write one row for each event E2E_APPROVALS_ROWS (tool row
//   Tool name: status, excluding parameters and output).
// - The rest are single operations of ctx.sessions.*; the result or error code is written in one line E2E_APPROVALS_RESULT.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const watches = new Map();
const rowWatches = new Map();

/** The status of the tool row in the row image (the status of the toolCall row): the plug-in relies on it to draw "Waiting for your confirmation" and the execution result. */
function watchRows(ctx, sessionId) {
  rowWatches.get(sessionId)?.dispose();
  const rows = new Map();
  const subscription = ctx.sessions.onDidChangeRows(
    { sessionId },
    (event) => {
      if (event.kind === "reset") {
        rows.clear();
        for (const row of event.rows) rows.set(row.rowId, row);
      } else if (event.kind === "rows") {
        for (const row of event.upserted) rows.set(row.rowId, row);
      }
      const tools = [...rows.values()]
        .filter((row) => row.kind === "toolCall")
        .map((row) => `${row.toolName}:${row.status}`);
      ctx.log.info(
        `E2E_APPROVALS_ROWS session=${sessionId} kind=${event.kind} tools=${tools.join(",")}`,
      );
    },
    (error) => {
      rowWatches.delete(sessionId);
      ctx.log.info(`E2E_APPROVALS_ROWS session=${sessionId} ended=${error?.code ?? "unknown"}`);
    },
  );
  rowWatches.set(sessionId, subscription);
  return { watchingRows: sessionId };
}

function describeInteraction(interaction) {
  const options =
    interaction.payload.kind === "permission"
      ? [
          ...interaction.payload.options.map((option) => `${option.kind}:${option.optionId}`),
          ...(interaction.payload.fullAccessOption
            ? [`fullAccess:${interaction.payload.fullAccessOption.optionId}`]
            : []),
        ]
      : // Ask questions with options for each question (labels in the host projection), and E2E asserts that the options seen by the plug-in are consistent with those given by the model.
        (interaction.payload.questions ?? []).flatMap((question) => [
          `question:${question.question}`,
          ...question.options.map((option) => `choice:${option.label}`),
        ]);
  return { id: interaction.interactionId, kind: interaction.kind, options };
}

function watch(ctx, sessionId) {
  watches.get(sessionId)?.dispose();
  const subscription = ctx.sessions.onDidChangeInteractions(
    { sessionId },
    (event) => {
      ctx.log.info(
        `E2E_APPROVALS_EVENT session=${event.sessionId} mode=${event.mode} interactions=${JSON.stringify(
          event.interactions.map(describeInteraction),
        )}`,
      );
    },
    (error) => {
      watches.delete(sessionId);
      ctx.log.info(
        `E2E_APPROVALS_WATCH_ERROR session=${sessionId} error=${error?.code ?? "unknown"}`,
      );
    },
  );
  watches.set(sessionId, subscription);
  return { watching: sessionId };
}

async function runOp(ctx, op) {
  if (op.name === "watch") return watch(ctx, op.input.sessionId);
  if (op.name === "watchRows") return watchRows(ctx, op.input.sessionId);
  if (op.name === "unwatchRows") {
    rowWatches.get(op.input.sessionId)?.dispose();
    rowWatches.delete(op.input.sessionId);
    return { unwatchedRows: op.input.sessionId };
  }
  if (op.name === "unwatch") {
    watches.get(op.input.sessionId)?.dispose();
    watches.delete(op.input.sessionId);
    return { unwatched: op.input.sessionId };
  }
  return ctx.sessions[op.name](op.input);
}

export async function activate(ctx) {
  const root = join(ctx.extension.path, "..");
  ctx.commands.register("run-step", async () => {
    const step = JSON.parse(await readFile(join(root, "e2e-ext-approvals-step.json"), "utf8"));
    for (const [index, op] of step.ops.entries()) {
      const label = `seq=${step.seq} index=${index} op=${op.name}`;
      try {
        const result = await runOp(ctx, op);
        ctx.log.info(`E2E_APPROVALS_RESULT ${label} ok=${JSON.stringify(result ?? null)}`);
      } catch (error) {
        ctx.log.info(`E2E_APPROVALS_RESULT ${label} error=${error?.code ?? "unknown"}`);
      }
    }
    ctx.log.info(`E2E_APPROVALS_DONE seq=${step.seq}`);
  });
  ctx.slots.update("run", { text: "E2E approvals", tooltip: "E2E_APPROVALS" });
  ctx.log.info(
    `E2E_APPROVALS_ACTIVATED plugin=${ctx.extension.id} dataPath=${JSON.stringify(ctx.extension.dataPath)}`,
  );
}

export function deactivate() {
  for (const subscription of watches.values()) subscription.dispose();
  watches.clear();
}
