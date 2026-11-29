import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runServerCli } from "./cli.js";
import { resolveBundledAgentWiring } from "./runtime/agentWiring.js";
import { createUpdateDaemonHandoff } from "./runtime/updateHandoff.js";

// Auto-wiring is passed only as an explicit dependency for this CLI invocation and must not pollute global env;
// when launching a candidate release, Supervisor recomputes it from the candidate runtime to avoid inheriting the old release's pixcode.cjs.
const bundledAgentWiring = await resolveBundledAgentWiring(
  dirname(fileURLToPath(import.meta.url)),
  process.env,
);

void runServerCli(
  process.argv.slice(2),
  {
    stdout: process.stdout,
    stderr: process.stderr,
    confirm: async (prompt) => {
      process.stdout.write(prompt);
      return await new Promise<string>((resolve) => {
        process.stdin.once("data", (chunk) => resolve(String(chunk).trim()));
      });
    },
  },
  {
    bundledAgentWiring,
    updateDaemonHandoff: createUpdateDaemonHandoff(),
  },
).then((exitCode) => {
  process.exitCode = exitCode;
});
