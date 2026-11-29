// E2E extension fixture (docs/plugins/extension-host.md §17.3, §17.8, P3c): Pure JS, no build required.
// The composer.status command reads e2e-ext-writes-step.json (use case writing) next to the plug-in directory each time it is clicked, and executes the steps in order.
// ctx.sessions.* operation, write one line E2E_WRITES_RESULT for the result or error code of each operation (the result only has the identity and status, without the prompt word).
// When the operation is with subscribeRows, as soon as there is a session in the result, its rows will be subscribed immediately, and the sequence of "subscribe immediately after creation" will be reproduced, and the first event or error code will be recorded.
// When the operation has watchRows (or the operation name is watchRows), continue to subscribe to the rows of this session, and write one row for each event E2E_WRITES_WATCH:
// The state of this round (the state of turnHeader), the total number of words of the assistant text, and the number of events; write ended=<error code> when the subscription ends with an error. unwatchRows Unsubscribe.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Subscribe to the line, wait for the first event or error, and then unsubscribe. */
function probeRows(ctx, sessionId, label) {
  return new Promise((resolve) => {
    let subscription = null;
    let done = false;
    const finish = (line) => {
      if (done) return;
      done = true;
      ctx.log.info(`E2E_WRITES_ROWS ${label} session=${sessionId} ${line}`);
      subscription?.dispose();
      resolve();
    };
    subscription = ctx.sessions.onDidChangeRows(
      { sessionId },
      (event) =>
        finish(`kind=${event.kind} rows=${event.kind === "reset" ? event.rows.length : 0}`),
      (error) => finish(`error=${error.code}`),
    );
    if (done) subscription.dispose();
  });
}

const watches = new Map();

/** Continuously subscribe to rows: Each time the host's row mirror is pushed, a row summary (excluding text) is recorded. */
function watchRows(ctx, sessionId) {
  watches.get(sessionId)?.dispose();
  const rows = new Map();
  let events = 0;
  const subscription = ctx.sessions.onDidChangeRows(
    { sessionId },
    (event) => {
      if (event.kind === "reset") {
        rows.clear();
        for (const row of event.rows) rows.set(row.rowId, row);
      } else if (event.kind === "rows") {
        for (const row of event.upserted) rows.set(row.rowId, row);
      }
      events += 1;
      const all = [...rows.values()];
      const turns = all.filter((row) => row.kind === "turnHeader").map((row) => row.state);
      const replyChars = all
        .filter((row) => row.kind === "assistantText")
        .reduce((sum, row) => sum + (typeof row.text === "string" ? row.text.length : 0), 0);
      ctx.log.info(
        `E2E_WRITES_WATCH session=${sessionId} kind=${event.kind} turns=${turns.join(",")} replyChars=${replyChars} events=${events}`,
      );
    },
    (error) => {
      watches.delete(sessionId);
      ctx.log.info(`E2E_WRITES_WATCH session=${sessionId} ended=${error?.code ?? "unknown"}`);
    },
  );
  watches.set(sessionId, subscription);
  return { watching: sessionId };
}

async function runOp(ctx, op) {
  if (op.name === "watchRows") return watchRows(ctx, op.input.sessionId);
  if (op.name === "unwatchRows") {
    watches.get(op.input.sessionId)?.dispose();
    watches.delete(op.input.sessionId);
    return { unwatched: op.input.sessionId };
  }
  return ctx.sessions[op.name](op.input);
}

export async function activate(ctx) {
  const root = join(ctx.extension.path, "..");
  ctx.commands.register("run-step", async () => {
    const step = JSON.parse(await readFile(join(root, "e2e-ext-writes-step.json"), "utf8"));
    for (const [index, op] of step.ops.entries()) {
      const label = `seq=${step.seq} index=${index} op=${op.name}`;
      try {
        const result = await runOp(ctx, op);
        ctx.log.info(`E2E_WRITES_RESULT ${label} ok=${JSON.stringify(result ?? null)}`);
        const sessionId = result?.session?.sessionId;
        if (op.subscribeRows && sessionId) await probeRows(ctx, sessionId, label);
        if (op.watchRows && sessionId) watchRows(ctx, sessionId);
      } catch (error) {
        // The message of the extended error is a fixed text (the error text of session-control does not include the path and body).
        ctx.log.info(
          `E2E_WRITES_RESULT ${label} error=${error?.code ?? "unknown"} message=${JSON.stringify(error?.message ?? "")}`,
        );
      }
    }
    ctx.log.info(`E2E_WRITES_DONE seq=${step.seq}`);
  });
  ctx.slots.update("run", { text: "E2E writes", tooltip: "E2E_WRITES" });
  ctx.log.info(`E2E_WRITES_ACTIVATED plugin=${ctx.extension.id}`);
}

export function deactivate() {}
