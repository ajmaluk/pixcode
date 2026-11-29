import { execFile } from "node:child_process";
import { mkdir, copyFile, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { getE2EAppDataPaths } from "./desktop-app.js";

interface TrajectoryManifest {
  trajectories: Array<{ id: string; reason: string; requestCount: number }>;
}
const execute = promisify(execFile);
const cliPath = fileURLToPath(
  new URL("../../../../../apps/pixcode-cli/tools/prompt-trajectory/src/cli.ts", import.meta.url),
);
const tsxCli = createRequire(cliPath).resolve("tsx/cli");

/** Keep the original model-io before cleaning the isolation HOME, and call the public CLI export of the warehouse tool, and the input log cannot be forged. */
export async function exportPromptTrajectory(
  sessionId: string,
  label: string,
  querySource = "main_turn",
): Promise<TrajectoryManifest> {
  const artifactRoot = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!artifactRoot) throw new Error("Missing PIXCODE_E2E_ARTIFACT_DIR");
  const out = join(artifactRoot, "prompt-trajectory", label);
  await mkdir(out, { recursive: true });
  const capture = process.env.E2E_PROVIDER_CAPTURE_PATH;
  if (capture) await copyFile(capture, join(out, "provider-capture.json"));
  const source = join(
    getE2EAppDataPaths().storageRoot,
    "cli",
    "debug",
    `model-io-${sessionId}.jsonl`,
  );
  const input = join(out, `model-io-${sessionId}.jsonl`);
  await browser.waitUntil(
    async () => {
      const text = await readFile(source, "utf8").catch(() => "");
      return text.includes(JSON.stringify(querySource)) && text.endsWith("\n");
    },
    { timeout: 15000, timeoutMsg: `Raw model-io does not exist: ${sessionId}` },
  );
  await copyFile(source, input);
  await execute(
    process.execPath,
    [tsxCli, cliPath, "model-io", "--input", input, "--out", out, "--query-source", querySource],
    {
      timeout: 30000,
    },
  );
  return JSON.parse(await readFile(join(out, "manifest.json"), "utf8")) as TrajectoryManifest;
}
