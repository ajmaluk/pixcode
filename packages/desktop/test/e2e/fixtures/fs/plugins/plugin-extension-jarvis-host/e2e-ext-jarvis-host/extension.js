// E2E extension fixture (docs/plugins/extension-host.md §18.1): The hosting capability required by Jarvis, pure JS, no need to build.
// - View home: scope "app" (H5), opened from nav.primary; the page debugging tool describe reads the instance id and scope.
// - Report the existence of ctx.extension.dataPath and the directory when activated (H6), and the results of models.list (H9).
// - Unread flag for navigation items (H11): set to 3 when activated; view tool setBadge changed to number, "dot" or null (cleared).
// - The view tool requestGrants calls grants.request (H12) and logs the returned effective gear.
// - The view tool notify calls notifications.show (H8) and records the results in the log (do not record anything other than the title and text).
// - The count file in dataPath is incremented by one each time it is activated, and the log records the last value (the data is still there after the App is restarted, H6);
//   The pid of the current extension process is written next to the plug-in directory, and the use case kills the process accordingly.
// Runtime evidence is written to the log (E2E_JARVISHOST_*).
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function activate(ctx) {
  const dataPath = ctx.extension.dataPath;
  const isDirectory = await stat(dataPath).then(
    (info) => info.isDirectory(),
    () => false,
  );
  ctx.log.info(`E2E_JARVISHOST_DATAPATH ${JSON.stringify({ dataPath, isDirectory })}`);
  const counterPath = join(dataPath, "e2e-activations.json");
  const previous = await readFile(counterPath, "utf8").then(
    (text) => Number(JSON.parse(text).count) || 0,
    () => 0,
  );
  await writeFile(counterPath, JSON.stringify({ count: previous + 1 }));
  ctx.log.info(`E2E_JARVISHOST_DATA previous=${previous} count=${previous + 1}`);
  await writeFile(
    join(ctx.extension.path, "..", "e2e-ext-jarvis-host-state.json"),
    JSON.stringify({ pid: process.pid }),
  );
  ctx.views.register("home", {
    entry: "./view.html",
    onDidOpen(view) {
      ctx.log.info(
        `E2E_JARVISHOST_VIEW_OPEN instance=${view.id} scope=${view.scope.kind} session=${view.sessionId ?? "none"}`,
      );
      view.onDidClose(() => ctx.log.info(`E2E_JARVISHOST_VIEW_CLOSE instance=${view.id}`));
    },
    tools: {
      notify: {
        description: "Show a system notification",
        inputSchema: { type: "object", properties: { view: { type: "string" } } },
        run: async (input) => {
          try {
            const result = await ctx.notifications.show({
              title: "E2E title",
              body: "E2E body",
              ...(input?.view ? { target: { view: input.view } } : {}),
            });
            ctx.log.info(`E2E_JARVISHOST_NOTIFY ok ${JSON.stringify(result)}`);
            return result;
          } catch (error) {
            ctx.log.info(`E2E_JARVISHOST_NOTIFY error code=${error?.code ?? "unknown"}`);
            return { error: error?.code ?? "unknown" };
          }
        },
      },
      requestGrants: {
        description: "Ask the host to show the consent dialog",
        inputSchema: { type: "object", properties: {} },
        run: async () => {
          try {
            const result = await ctx.grants.request();
            ctx.log.info(`E2E_JARVISHOST_GRANTS ok granted=${result.granted.join(",")}`);
            return result;
          } catch (error) {
            ctx.log.info(`E2E_JARVISHOST_GRANTS error code=${error?.code ?? "unknown"}`);
            return { error: error?.code ?? "unknown" };
          }
        },
      },
      setBadge: {
        description: "Set the nav badge",
        inputSchema: { type: "object", properties: { badge: {} } },
        run: (input) => {
          ctx.slots.update("home", { badge: input?.badge ?? null });
          return { badge: input?.badge ?? null };
        },
      },
      describe: {
        description: "Describe this view instance",
        inputSchema: { type: "object", properties: {} },
        run: (_input, call) => ({
          instance: call.view.id,
          scope: call.view.scope.kind,
          sessionId: call.view.sessionId ?? null,
        }),
      },
    },
  });
  ctx.slots.update("home", { badge: 3 });
  // Non-blocking activation: getView will wait before the model selection service is ready.
  ctx.models.list().then(
    (models) => ctx.log.info(`E2E_JARVISHOST_MODELS ok ${JSON.stringify(models)}`),
    (error) => ctx.log.info(`E2E_JARVISHOST_MODELS error code=${error?.code ?? "unknown"}`),
  );
}

export function deactivate() {}
