// E2E extension fixture (docs/plugins/extension-host.md §8–§11): Pure JS, no build required.
// - View context usage method 1 (host helper): The page is composed of window.pixcode and the snapshot tool to read the context.
//   Subscribe to state resources; use view.notify to refresh the page when context/workbench changes.
// - composer.status displays the generation rate; click to execute the command and open the view via ctx.views.open.
// - Subscribe to the App environment (ctx.env) and write language changes to the log.
// Runtime evidence is written to the log (E2E_VIEW_*), and E2E obtains evidence from the Main log.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function activate(ctx) {
  const stateUri = `ui://${ctx.extension.id}/state`;
  const views = new Set();
  let revision = 0;
  const notify = (sessionId) => {
    revision += 1;
    for (const view of views) {
      if (!sessionId || view.sessionId === sessionId) view.notify(stateUri);
    }
  };
  // The first way to write the open callback (§16.11): register when the instance is opened and remove when it is closed.
  const track = (view) => {
    views.add(view);
    ctx.log.info(`E2E_VIEW_DID_OPEN instance=${view.id} scope=${view.scope.kind}`);
    view.onDidClose(() => {
      views.delete(view);
      ctx.log.info(`E2E_VIEW_CLOSED instance=${view.id}`);
    });
  };

  ctx.context.onDidChange((event) => {
    ctx.log.info(
      `E2E_VIEW_CONTEXT_CHANGED sessionId=${event.sessionId} revision=${event.revision}`,
    );
    notify(event.sessionId);
  });
  ctx.workbench.onDidChange((event) => {
    ctx.log.info(
      `E2E_VIEW_WORKBENCH ${JSON.stringify(event.sessions.map(({ sessionId, isDraft, focused }) => ({ sessionId, isDraft, focused })))}`,
    );
    notify();
  });
  ctx.models.onDidGenerate((metrics) => {
    ctx.slots.update(
      "tps",
      {
        text: `${metrics.outputTokensPerSecond.toFixed(2)} tok/s`,
        // Accurate value with model, output token and first token time (final event of host models.onDidGenerate, §10).
        tooltip: `E2E_TPS ${metrics.phase} ${metrics.model.modelId} out=${metrics.outputTokens ?? ""} ttft=${metrics.timeToFirstTokenMs ?? ""}`,
      },
      { sessionId: metrics.sessionId },
    );
    ctx.log.info(
      `E2E_VIEW_TPS phase=${metrics.phase} tps=${metrics.outputTokensPerSecond} requestId=${metrics.requestId} outputTokens=${metrics.outputTokens ?? ""} ttft=${metrics.timeToFirstTokenMs ?? ""}`,
    );
  });
  ctx.slots.update("tps", { text: "E2E tps", tooltip: "E2E_TPS idle" });
  // The slot silent is only declared in the manifest and never has text set: the host does not show it (§6 "Only shown if text is set").
  // App environment (§16.11): The first event after subscribing is the current language, and will be pushed when the language changes.
  ctx.env.onDidChange((env) => ctx.log.info(`E2E_VIEW_ENV_CHANGED locale=${env.locale}`));
  ctx.env.get().then(
    (env) => ctx.log.info(`E2E_VIEW_ENV_GET locale=${env.locale}`),
    (error) => ctx.log.info(`E2E_VIEW_ENV_GET error=${error?.code}`),
  );

  ctx.commands.register("open-context", async (call) => {
    const scope = call.scope.kind === "session" ? { sessionId: call.scope.sessionId } : undefined;
    await ctx.views.open("context", scope);
    ctx.log.info(`E2E_VIEW_OPENED_BY_COMMAND scope=${call.scope.kind}`);
  });

  ctx.views.register("context", {
    entry: "./view.html",
    onDidOpen: track,
    tools: {
      snapshot: {
        description: "Read the context composition of the view's session",
        inputSchema: { type: "object", properties: {} },
        run: async (_input, call) => {
          const composition = call.view.sessionId
            ? await ctx.context.get({ sessionId: call.view.sessionId })
            : null;
          const sessions = await ctx.workbench.visibleSessions();
          return {
            composition,
            sessions,
            scope: call.view.scope,
            revision,
            instance: call.view.id,
          };
        },
      },
      rendered: {
        description: "The page reports what it rendered",
        inputSchema: { type: "object" },
        run: (input, call) => {
          ctx.log.info(`E2E_VIEW_RENDERED ${JSON.stringify({ instance: call.view.id, ...input })}`);
          return { ok: true };
        },
      },
    },
    resources: {
      [stateUri]: { mimeType: "application/json", read: async () => JSON.stringify({ revision }) },
    },
  });

  // Local verification of capability views.open: undeclared views throw not-declared within the extension process.
  try {
    await ctx.views.open("undeclared");
  } catch (error) {
    ctx.log.info(`E2E_VIEW_OPEN_NOT_DECLARED ${error?.code}`);
  }

  await writeFile(
    join(ctx.extension.path, "..", "e2e-ext-view-state.json"),
    JSON.stringify({ pid: process.pid, activatedAt: Date.now() }),
  );
}

export function deactivate() {}
