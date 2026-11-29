// E2E extension fixture (docs/plugins/extension-host.md §16.8, PLM-EXT-P2E): Pure JS, no build required.
// When activating, press info, warn, and error to write one line each, then write a long log line exceeding 4KB (the buffer should be truncated) and a line of stdout;
// Each time the command is executed, write one line for each of the three levels. There are only fixed markers in the log and no environment variables are output.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

let runs = 0;

export async function activate(ctx) {
  ctx.log.info(`E2E_LOGS_ACTIVATE_INFO pid=${process.pid}`);
  ctx.log.warn("E2E_LOGS_ACTIVATE_WARN");
  ctx.log.error("E2E_LOGS_ACTIVATE_ERROR");
  ctx.log.info(`E2E_LOGS_LONG ${"x".repeat(6000)}`);
  // console.* is attributed by plugin in plugin context (same as ctx.log), no longer unowned [stdout] lines.
  console.log("E2E_LOGS_STDOUT");
  console.warn("E2E_LOGS_CONSOLE_WARN");

  ctx.commands.register("emit", () => {
    runs += 1;
    ctx.log.info(`E2E_LOGS_COMMAND_INFO run=${runs}`);
    ctx.log.warn(`E2E_LOGS_COMMAND_WARN run=${runs}`);
    ctx.log.error(`E2E_LOGS_COMMAND_ERROR run=${runs}`);
  });
  ctx.slots.update("emit", { text: "E2E logs" });

  await writeFile(
    join(ctx.extension.path, "..", "e2e-ext-logs-state.json"),
    JSON.stringify({ pid: process.pid, activatedAt: Date.now() }),
  );
}

export function deactivate() {}
