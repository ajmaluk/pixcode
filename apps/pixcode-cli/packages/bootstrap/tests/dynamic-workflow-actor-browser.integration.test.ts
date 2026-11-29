// ============================================================
// Browser Use of dwf subagent: true createPixCodeApp + true run service's end-to-end grid
// ============================================================
// For the contract, see apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Subagent sessions" and
// docs/pixcode-protocol-model-backed-control-requests.md Contract 4.
//
// Bug root cause (2026-09-30, run dwfrun-becabf58): actor's `mcp__node_repl__js` brings its own
// `sess_dwf-…` reaches the protocol broker, `requireSession` only recognizes client sessions, and each `agent.browsers.*` starts with
// `Session is not active` failed. The single test nails the seams; this one nails the assembly: create-app gives the parent session's port to
// Actor factory, run dispose really turns off the actor's Browser session.
//
// In production, the node_repl MCP process passes the actor's session_id to the process-level broker instance via the broker socket.
// (`server.browserControlPort` of pixcode-protocol-entrypoint.ts); here is called directly by the actor's canned model
// A second broker instance on the same context replaces that hop - the socket only does token verification and forwarding, and does not touch the session.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import { ESCALATE_TOOL_NAME, type ModelRequest, type ModelResult } from "@pixcode/contracts";
import { saveSavedWorkflow } from "@pixcode/core";
import { createProtocolBrowserControlBroker } from "../src/pixcode-protocol/browser-control-broker.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import { createRegistryBackedTestApp as createPixCodeApp } from "./helpers/registry-backed-test-app.js";

const WORKFLOW_NAME = "browse";
const ACTOR_SESSION_PREFIX = "sess_dwf-";
const IAB_BROWSER_ID = "iab:test";
const IAB_GENERATION = 7;
const SETTLE_TIMEOUT_MS = 20_000;

interface DesktopCall {
  method: string;
  sessionId: string;
  workspaceKey: string;
  workspacePath: string;
  command?: Record<string, unknown>;
  controlScopeId?: string;
}

function textResult(text: string): ModelResult {
  return {
    finishReason: "stop",
    text,
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
  } as unknown as ModelResult;
}

function isActorRequest(request: ModelRequest): boolean {
  // Each dwf subagent is registered for escalate (port constant injection); the main session is not.
  return (request.tools ?? []).some((tool) => tool.name === ESCALATE_TOOL_NAME);
}

describe("Browser Use for dwf subagent (true app assembly)", () => {
  let root: string;
  let sessionStore: Awaited<ReturnType<typeof createSqliteSessionStore>>;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "pixcode-dwf-actor-browser-"));
    sessionStore = await createSqliteSessionStore({ dbPath: ":memory:" });
  });

  afterEach(async () => {
    sessionStore.close();
    await rm(root, { force: true, recursive: true });
  });

  it("The actor's browser request reaches the desktop with its own sessionId and the workspace of the parent session; the run ends and the tab is closed.", async () => {
    const desktopCalls: DesktopCall[] = [];
    // Fake desktop: only record the params of interaction/browserList / browserExecute and return success.
    const requestClient = vi.fn(async (method: string, params: unknown) => {
      const p = params as Omit<DesktopCall, "method">;
      desktopCalls.push({
        method,
        sessionId: p.sessionId,
        workspaceKey: p.workspaceKey,
        workspacePath: p.workspacePath,
        ...(p.command === undefined ? {} : { command: p.command }),
      });
      if (method.endsWith("browserList"))
        return {
          browsers: [
            {
              id: IAB_BROWSER_ID,
              generation: IAB_GENERATION,
              type: "iab",
              name: "Browser",
              capabilities: { browser: [], tab: [] },
              metadata: { controlScopes: "1" },
            },
          ],
        };
      return {
        ok: true,
        elapsedMs: 0,
        ...(p.command?.method === "openScope"
          ? { scope: { id: p.controlScopeId, state: "open" } }
          : {}),
        ...(p.command?.method === "releaseScope"
          ? { scope: { id: p.controlScopeId, state: "released" } }
          : {}),
      };
    });
    const sessions = new Map<string, unknown>();
    const context = {
      requestClient,
      sessions,
    } as unknown as PixCodeProtocolAgentServerContext;
    // Two instances of the same context: the app's runtime port (given to createPixCodeApp), and the one of the process-level node_repl broker.
    const appPort = createProtocolBrowserControlBroker(context);
    const nodeReplPort = createProtocolBrowserControlBroker(context);

    let actorSessionId: string | undefined;
    let actorBrowserResult: unknown;
    saveSavedWorkflow({
      cwd: root,
      name: WORKFLOW_NAME,
      scope: "project",
      script: 'await agent("browser-user").ask("Open example.com in the browser.");\nreturn 1;',
      meta: { description: "open a page" },
    });

    const app = await createPixCodeApp({
      env: {},
      browserControlPort: appPort,
      modelExecutor: {
        async generateText(request) {
          if (!isActorRequest(request)) return textResult("ok");
          if (actorSessionId === undefined) {
            const listed = await sessionStore.listSessions();
            actorSessionId = listed.find((session) =>
              String(session.id).startsWith(ACTOR_SESSION_PREFIX),
            )?.id;
            // The hop of node_repl: the actor's own session_id enters the process-level instance.
            await nodeReplPort.list({ sessionId: String(actorSessionId) });
            actorBrowserResult = await nodeReplPort.execute({
              browserId: IAB_BROWSER_ID,
              browserGeneration: IAB_GENERATION,
              sessionId: String(actorSessionId),
              command: { method: "newTab" },
            });
          }
          return textResult("opened example.com");
        },
      },
      runtimeConfig: { workingDirectory: root, dynamicWorkflowEnabled: true },
      sessionStore,
      skipUserConfig: true,
    });
    try {
      // The protocol server only knows this one session (the one created by the desktop).
      sessions.set(app.sessionId, {
        deliveryKind: "desktop-continuous",
        workspace: { workspaceKey: root, workspacePath: root },
      });

      const started = await app.startSavedWorkflow?.({ name: WORKFLOW_NAME, scope: "project" });
      expect(started).toMatchObject({ ok: true });

      await vi.waitFor(
        () => {
          expect(desktopCalls.some((call) => call.command?.method === "releaseScope")).toBe(true);
        },
        { timeout: SETTLE_TIMEOUT_MS, interval: 50 },
      );

      expect(actorSessionId).toMatch(new RegExp(`^${ACTOR_SESSION_PREFIX}`));
      expect(actorBrowserResult).toMatchObject({ ok: true });
      expect(
        desktopCalls
          .filter((call) => call.command)
          .map((call) => ({ method: call.command?.method, sessionId: call.sessionId })),
      ).toEqual([
        { method: "openScope", sessionId: actorSessionId },
        { method: "newTab", sessionId: actorSessionId },
        { method: "turnEnded", sessionId: actorSessionId },
        { method: "releaseScope", sessionId: actorSessionId },
      ]);
      // The tab belongs to the actor's own session; the workspace belongs to the parent session.
      expect(desktopCalls.every((call) => call.workspaceKey === root)).toBe(true);
      expect(desktopCalls.every((call) => call.workspacePath === root)).toBe(true);
      expect(desktopCalls.at(-1)?.command).toEqual({ method: "releaseScope", closeTabs: true });
      // Registration deregistered after dispose: Late actor requests are rejected as if they were never registered.
      await expect(nodeReplPort.list({ sessionId: String(actorSessionId) })).rejects.toThrow(
        `Session is not active: ${actorSessionId}`,
      );
    } finally {
      await app.close();
    }
  }, 30_000);
});
