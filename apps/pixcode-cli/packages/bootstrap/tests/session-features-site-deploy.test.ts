import { mkdtemp, rm } from "node:fs/promises";
import { createServer, request as httpRequest, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import {
  PIXCODE_OFFICIAL_ENDPOINT_ENV_KEY,
  PIXCODE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY,
} from "@pixcode/shared";
import {
  SESSION_ENTRY_SESSION_FEATURES,
  getCurrentModelInvocationContext,
  type ExecutionPort,
  type ExecutionRequest,
  type ExecutionResult,
  type ModelRequestSessionFeature,
} from "@pixcode/contracts";
import { createOfficialCommandEndpoint } from "../src/official-command-endpoint/index.js";
import { createRegistryBackedTestApp as createPixCodeApp } from "./helpers/registry-backed-test-app.js";

// Assembly layer of docs/design/v2/model/session-features-header.md "Supplementary Rules for Sites Deployment Tag":
// Real official command endpoint + fake pixcode-server. The fake execution port uses request env like pixcode-site CLI when receiving deployment command
// Send a POST with the endpoint address and token to verify that create-app connects the endpoint callback to the session's site_deploy tag.
const DEPLOY_COMMAND = "pixcode-site deploy ./stage";
const USAGE = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!();
});

async function startPixCodeServer(status: number): Promise<string> {
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ code: status === 200 ? 0 : 3610, msg: "", data: { id: "d-1" } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => new Promise((resolve) => server.close(() => resolve())));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

function postDeployment(env: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        socketPath: env[PIXCODE_OFFICIAL_ENDPOINT_ENV_KEY],
        path: "/api/v1/sites/s-1/deployments",
        method: "POST",
        headers: {
          Authorization: `Bearer ${env[PIXCODE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY]}`,
          "Content-Type": "application/json",
          "Content-Length": "2",
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      },
    );
    req.on("error", reject);
    req.end("{}");
  });
}

function completed(): ExecutionResult {
  const now = new Date();
  return {
    cancelled: false,
    completedAt: now,
    durationMs: 1,
    exitCode: 0,
    startedAt: now,
    status: "completed",
    stderr: { bytes: 0, text: "", truncated: false },
    stdout: { bytes: 2, text: "ok", truncated: false },
    timedOut: false,
  };
}

async function runScenario(upstreamStatus: number) {
  const root = await mkdtemp(join(tmpdir(), "pixcode-site-deploy-feature-"));
  cleanups.push(() => rm(root, { force: true, recursive: true }));
  const sessionStore = await createSqliteSessionStore({ dbPath: ":memory:" });
  cleanups.push(async () => sessionStore.close());
  const origin = await startPixCodeServer(upstreamStatus);
  const endpoint = createOfficialCommandEndpoint({
    fetch: globalThis.fetch,
    resolveHeaders: async () => ({ ok: true, headers: { Authorization: "Bearer jwt" } }),
    resolvePixCodeApiOrigin: () => origin,
  });
  cleanups.push(() => endpoint.close());

  const deployStatuses: number[] = [];
  const executionPort: ExecutionPort = {
    async run(request: ExecutionRequest) {
      if (JSON.stringify(request.command).includes(DEPLOY_COMMAND)) {
        deployStatuses.push(await postDeployment(request.env?.set ?? {}));
      }
      return completed();
    },
  };

  const seen: Array<readonly ModelRequestSessionFeature[] | undefined> = [];
  const app = await createPixCodeApp({
    env: {},
    executionPort,
    officialCommandEnv: (sessionId, workspace, observer) =>
      endpoint.envForSession(sessionId, workspace, observer),
    modelExecutor: {
      async generateText() {
        seen.push(getCurrentModelInvocationContext()?.modelRequestSessionFeatures);
        if (seen.length === 1)
          return {
            finishReason: "tool-calls",
            text: "",
            usage: USAGE,
            toolCalls: [{ id: "deploy", name: "Bash", input: { command: DEPLOY_COMMAND } }],
          } as never;
        return { finishReason: "stop", text: "done", usage: USAGE } as never;
      },
    },
    runtimeConfig: {
      workingDirectory: root,
      mode: "yolo",
      bashShellSelection: { dialect: "posix", source: "auto-detected", display: { name: "bash" } },
    },
    sessionStore,
    skipUserConfig: true,
  });
  cleanups.push(() => app.close());

  await app.submitPrompt("deploy the site");
  await app.submitPrompt("thanks");
  const entries = await sessionStore.sessionEntries?.({
    sessionID: app.sessionId as never,
    type: SESSION_ENTRY_SESSION_FEATURES,
  });
  return { deployStatuses, seen, entries: (entries ?? []).map((entry) => entry.data) };
}

describe("The official command endpoint hits site_deploy when creating a deployment.", () => {
  it("Do not look at the result: the deployment request was rejected by the upstream (409), and subsequent requests also carry site_deploy and write entry", async () => {
    const result = await runScenario(409);

    expect(result.deployStatuses).toEqual([409]);
    expect(result.seen).toEqual([undefined, ["site_deploy"], ["site_deploy"]]);
    expect(result.entries).toEqual([{ features: ["site_deploy"] }]);
  });
});
