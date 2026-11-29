import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  seedPersonalDefaultModelSelection,
  seedPersonalProviderConfig,
} from "./model-provider-restart-config.js";
import {
  loadToolSearchResponses,
  toolSearchResponseStage,
  type ToolSearchRequest,
} from "./toolsearch-provider.js";

export interface CliWireRequest {
  body: ToolSearchRequest;
  headers: Record<string, string | string[] | undefined>;
  fixtureId?: string;
}
export async function createToolSearchCliFixture(
  caseName: string,
  options: { modelIo?: boolean } = {},
) {
  const responses = await loadToolSearchResponses(caseName);
  const repoRoot = resolve(process.cwd(), "../..");
  const root = await mkdtemp(join(tmpdir(), "pixcode-toolsearch-process-"));
  const workspace = join(root, "workspace");
  const configPath = join(root, ".pixcode", "cli", "config.json");
  const personalPath = join(root, "provider.json");
  const requests: CliWireRequest[] = [];
  const active = new Set<ReturnType<typeof spawn>>();
  const runs: { args: string[]; code: number | null; stdout: string; stderr: string }[] = [];
  function reply(
    body: ToolSearchRequest,
    response: ServerResponse,
    stage = toolSearchResponseStage(body),
    end = true,
  ) {
    const fixture = responses.get(stage);
    const record = requests.find((item) => item.body === body);
    if (record) record.fixtureId = fixture.id;
    response.writeHead(fixture.response.statusCode, fixture.response.headers);
    if (end) response.end(fixture.response.body);
    else response.write(fixture.response.body);
  }
  let respond: (body: ToolSearchRequest, response: ServerResponse) => void = reply;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString()) as ToolSearchRequest;
    requests.push({ body, headers: request.headers });
    respond(body, response);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("CLI fixture failed to listen");
  const port = address.port;
  await mkdir(workspace, { recursive: true });
  await mkdir(join(root, ".pixcode", "cli"), { recursive: true });
  let config = {
    features: { memory: false, skill: false, mcp: false, subagent: false },
    permission: { mode: "yolo", allowedTools: [] as string[], disallowedTools: [] as string[] },
    storage: { dir: join(root, "storage"), sessionDbPath: join(root, "session.sqlite") },
  };
  await writeFile(configPath, JSON.stringify(config));
  async function select(
    apiFormat: "anthropic-messages" | "openai-chat-completions",
    properties: { supportsMidConversationSystem?: boolean } = {},
  ) {
    await seedPersonalProviderConfig(personalPath, {
      id: "toolsearch-process",
      label: "ToolSearch Process",
      apiFormat,
      apiKey: "test-only",
      baseURL: `http://127.0.0.1:${port}/v1`,
      models: [{ id: "test-toolsearch", ...properties }],
    });
    await seedPersonalDefaultModelSelection(personalPath, {
      providerId: "toolsearch-process",
      modelId: "test-toolsearch",
    });
  }
  // Reason for repair: The HOME/storage of the fixture is a brand new directory. The CLI needs to simultaneously seed about 1100 official plug-in files when it is first started. It takes 30s+ on Windows.
  // The upper limit of wdio's Mocha single case is fixed at 120s (this.timeout does not take effect in the use case), and TUI/multi-round CLI use cases will be truncated by it.
  // Reuse the official plug-in cache template that has been preheated by wdio onPrepare (same origin as the HOME preheating of desktop E2E), and the CLI's seed marker will no longer be rewritten after it is hit.
  const pluginCacheTemplate = join(
    resolve(
      process.cwd(),
      ".e2e-cache",
      process.env.PIXCODE_E2E_RUN_ID ?? "",
      "official-plugin-cache-home",
    ),
    ".pixcode",
    "cli",
    "plugins",
    "cache",
    "pixcode-plugins-official",
  );
  if (process.env.PIXCODE_E2E_RUN_ID && existsSync(pluginCacheTemplate)) {
    await cp(
      pluginCacheTemplate,
      join(root, "storage", "cli", "plugins", "cache", "pixcode-plugins-official"),
      {
        recursive: true,
      },
    );
  }
  await select("anthropic-messages");
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    COMSPEC: process.env.COMSPEC,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    HOME: root,
    USERPROFILE: root,
    TMPDIR: process.env.TMPDIR,
    NODE_ENV: "test",
    ...(options.modelIo ? { PIXCODE_RUNTIME_ENV: "development" } : {}),
    PIXCODE_DATA_BASE_DIR: root,
    PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE: personalPath,
    PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE: join(repoRoot, "config/provider/pixcode-builtin.json"),
  };
  return {
    root,
    workspace,
    env,
    cliPath: join(repoRoot, "apps/pixcode-cli/packages/cli/dist/pixcode.cjs"),
    requests,
    select,
    reply,
    setResponse(handler: typeof respond) {
      respond = handler;
    },
    async configure(patch: Record<string, unknown>) {
      config = { ...config, ...patch };
      await writeFile(configPath, JSON.stringify(config));
    },
    start(args: string[], outputFormat = "json") {
      // All user paths point to the isolation directory; only the PATH required to execute the tool is inherited, and user provider/credentials/agent are not reused.
      const child = spawn(
        process.execPath,
        [
          join(repoRoot, "apps/pixcode-cli/packages/cli/dist/pixcode.cjs"),
          ...args,
          "--no-browser",
          "--output-format",
          outputFormat,
        ],
        {
          cwd: workspace,
          env,
          stdio: ["ignore", "pipe", "pipe"],
          timeout: 60_000,
          killSignal: "SIGKILL",
        },
      );
      active.add(child);
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      const done = (async () => {
        // close is triggered after stdout/stderr is drained to avoid the loss of the JSON tail caused by exit arriving first.
        const [code] = (await once(child, "close")) as [number | null];
        active.delete(child);
        const result = { args, code, stdout, stderr };
        runs.push(result);
        return result;
      })();
      return { child, done, output: () => stdout };
    },
    async close() {
      await Promise.all(
        [...active].map(async (child) => {
          const exited = once(child, "close");
          child.kill("SIGKILL");
          await exited;
        }),
      );
      const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH;
      if (capturePath)
        await writeFile(
          `${capturePath}.${root.split("-").at(-1)}.cli.json`,
          JSON.stringify({ requests, runs }, null, 2),
        );
      server.closeAllConnections();
      await new Promise<void>((resolveClose, reject) =>
        server.close((error) => (error ? reject(error) : resolveClose())),
      );
      await rm(root, { recursive: true, force: true });
    },
  };
}
