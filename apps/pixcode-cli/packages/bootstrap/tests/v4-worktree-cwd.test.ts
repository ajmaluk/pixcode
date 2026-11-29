// Managed worktree = session cwd (docs/git/worktree.md §1.1 / §9.3) Integration acceptance:
// Real git repository + real linked worktree (<dataBaseDir>/.pixcode/worktrees/<bucket>/<repo>) +
// true sqlite sessionStore + PixCodeProtocolAgentServer + true app.
// Coverage: capability statement, createSession.cwd (key belongs to the project, execution path is worktree, permissions/memory are mapped back to the source warehouse),
// "Worktree has been created" for the first round of disk placement and projection before the first user input, cold recovery (Host key + storage cwd),
// forkAssistant.targetCwd (same process registration, append tag, idempotent), worktreeSessionIds cold list.
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import {
  pixcodeProtocolMethods,
  pixcodeRuntimeCapabilitiesSchema,
  type PixCodeProtocolMessage,
} from "@pixcode/shared";
import {
  V4_METHODS,
  V4_NOTIFICATIONS,
  commandAckSchema,
  conversationTopic,
  conversationTopicFrameSchema,
  routedTopicWireFrameSchema,
  sessionsIndexTopic,
  sessionsIndexTopicFrameSchema,
  type ConversationSnapshot,
} from "@pixcode/shared/pixcode-protocol-v4";
import type {
  MessageId,
  MessagePart,
  ModelId,
  ModelProviderId,
  SessionId,
} from "@pixcode/contracts";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { projectIdFromDirectory } from "../src/app/paths.js";
import type { PixCodeApp, PixCodeAppOptions } from "../src/app/types.js";
import {
  createRegistryBackedTestApp,
  createTestProviderRegistry,
} from "./helpers/registry-backed-test-app.js";
import { answerReplyLanguageRequest } from "./helpers/fake-host-requests.js";

const execFileAsync = promisify(execFile);
const BUCKET = "3f2a";
const REPO = "repo";
const MODEL = { providerId: "pixcode", modelId: "glm-4.6" };
const WORKTREE_CREATION_OUTPUT = "Preparing worktree (detached HEAD)\nHEAD is now at abc\n";

const PARENT_SESSION_ID = "sess_worktree_fork_parent";

type Booted = Awaited<ReturnType<typeof bootServer>>;

/** The parent session is directly dropped into sqlite (the project home directory), and the forkable assistant row can be obtained by cold subscription, without relying on the model. */
async function seedParentSession(dbPath: string, directory: string) {
  const store = await createSqliteSessionStore({ dbPath });
  const sessionID = PARENT_SESSION_ID as SessionId;
  try {
    await store.createSession({
      id: sessionID,
      projectID: projectIdFromDirectory(directory),
      slug: "worktree-fork-parent",
      directory,
      path: directory,
      title: "Worktree fork parent",
      version: "test-version",
      time: { created: 1, updated: 2 },
    });
    for (const [index, role, text] of [
      [1, "user", "parent task question"],
      [2, "assistant", "parent task answer"],
    ] as const) {
      const id = `msg_wt_fork_${role}` as MessageId;
      await store.saveMessage(
        role === "user"
          ? {
              id,
              sessionID,
              role,
              time: { created: index },
              agent: "pixcode-agent",
              model: { providerID: MODEL.providerId as ModelProviderId, modelID: MODEL.modelId as ModelId },
              tools: {},
            }
          : {
              id,
              sessionID,
              role,
              time: { created: index, completed: index },
              parentID: "msg_wt_fork_user" as MessageId,
              providerID: MODEL.providerId as ModelProviderId,
              modelID: MODEL.modelId as ModelId,
              mode: "build",
              agent: "pixcode-agent",
              path: { cwd: directory, root: directory },
              cost: 0,
              tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
            },
      );
      await store.savePart({
        id: `${id}_text` as MessagePart["id"],
        sessionID,
        messageID: id,
        type: "text",
        text,
        time: { start: index, end: index },
      });
    }
  } finally {
    store.close();
  }
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(
    "git",
    ["-c", "user.name=PixCode Test", "-c", "user.email=test@example.com", ...args],
    { cwd },
  );
  return stdout.trim();
}

async function fixture(root: string) {
  const source = join(root, "projects", REPO);
  const dataBaseDir = join(root, "data");
  const worktree = join(dataBaseDir, ".pixcode", "worktrees", BUCKET, REPO);
  const plain = join(root, "plain");
  await mkdir(source, { recursive: true });
  await mkdir(plain, { recursive: true });
  await writeFile(join(source, "README.md"), "hello\n");
  await git(source, "init", "-q");
  await git(source, "add", ".");
  await git(source, "commit", "-qm", "init");
  await mkdir(join(dataBaseDir, ".pixcode", "worktrees", BUCKET), { recursive: true });
  await git(source, "worktree", "add", "--detach", worktree, "HEAD");
  const sha = await git(worktree, "rev-parse", "HEAD");
  return { source, dataBaseDir, worktree, plain, sha };
}

async function bootServer(dbPath: string, dataBaseDir: string) {
  const store = await createSqliteSessionStore({ dbPath });
  const apps: Array<{ app: PixCodeApp; options: Omit<PixCodeAppOptions, "providerRegistry"> }> = [];
  const env = { PIXCODE_DATA_BASE_DIR: dataBaseDir };
  const providerRegistry = createTestProviderRegistry([MODEL]);
  const server = new PixCodeProtocolAgentServer({
    cwd: process.cwd(),
    env,
    sessionStore: store,
    createPixCodeApp: async (options = {}) => {
      const app = await createRegistryBackedTestApp({
        ...options,
        // The built-in MCP subprocess is irrelevant to this use case and should be turned off to avoid process handshake noise.
        runtimeConfig: { ...options.runtimeConfig, mcp: { enabled: false } },
        env,
        skipUserConfig: true,
        providerRegistry,
        modelExecutor: {
          async generateText() {
            return {
              finishReason: "stop" as const,
              text: "worktree answer",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
          async *streamText() {
            yield { type: "text_delta" as const, text: "worktree answer" };
            yield { type: "finish" as const, finishReason: "stop" as const, usage: {} };
          },
        },
      });
      apps.push({ app, options });
      return app;
    },
  });
  server.setNotificationSink((message) => {
    if (answerReplyLanguageRequest(server, message)) return;
    if (!("id" in message)) return;
    if (message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences) {
      void server.handleMessage({
        id: message.id,
        result: { nativeSearchEnhancementsEnabled: false, memoryEnabled: false },
      });
    }
  });
  return {
    server,
    store,
    apps,
    close: async () => {
      await server.shutdown();
      server.disposeProjections();
      for (const { app } of apps) await app.close();
      store.close();
    },
  };
}

async function requestResult(server: PixCodeProtocolAgentServer, message: PixCodeProtocolMessage) {
  const response = await server.handleMessage(message);
  if (!response || !("result" in response)) {
    throw new Error(`Expected protocol success response: ${JSON.stringify(response)}`);
  }
  return response.result;
}

function takeInitialFrame(server: PixCodeProtocolAgentServer, requestId: string) {
  const messages = server.takePostResponseMessages(requestId);
  const frameMessage = messages.find(
    (message) => "method" in message && message.method === V4_NOTIFICATIONS.conversationFrame,
  );
  if (!frameMessage) throw new Error("Expected an initial conversation frame");
  const wire = routedTopicWireFrameSchema.parse((frameMessage as { params: unknown }).params);
  if (wire.kind !== "complete") throw new Error("Expected one complete physical wire");
  return wire.frame;
}

async function conversationSnapshot(
  booted: Booted,
  sessionId: string,
  workspace?: { workspaceKey: string; workspacePath: string },
): Promise<ConversationSnapshot> {
  const id = `subscribe-${sessionId}-${Math.random()}`;
  await requestResult(booted.server, {
    id,
    method: V4_METHODS.conversationSubscribe,
    params: {
      topic: conversationTopic(sessionId),
      connectionId: id,
      clientMode: "desktop-continuous",
      ...(workspace ? { workspace } : {}),
    },
  });
  const frame = conversationTopicFrameSchema.parse(takeInitialFrame(booted.server, id));
  if (frame.payload.kind !== "snapshot") throw new Error("Expected conversation snapshot");
  return frame.payload.snapshot;
}

async function sessionsIndexIds(
  booted: Booted,
  workspaceId: string,
  worktreeSessionIds?: string[],
): Promise<string[]> {
  const id = `index-${workspaceId}-${Math.random()}`;
  await requestResult(booted.server, {
    id,
    method: V4_METHODS.conversationSubscribe,
    params: {
      topic: sessionsIndexTopic(workspaceId),
      connectionId: id,
      clientMode: "desktop-continuous",
      ...(worktreeSessionIds ? { worktreeSessionIds } : {}),
    },
  });
  const frame = sessionsIndexTopicFrameSchema.parse(takeInitialFrame(booted.server, id));
  if (frame.payload.kind !== "snapshot") throw new Error("Expected sessions-index snapshot");
  return frame.payload.snapshot.sessions.map((session) => session.sessionId).sort();
}

function command(
  id: string,
  type: string,
  payload: Record<string, unknown>,
  extra: { sessionId?: string | null; baseRevision?: number; baseLogEpoch?: string } = {},
) {
  return {
    id,
    method: V4_METHODS.command,
    params: {
      commandId: id,
      clientId: "client-worktree-cwd",
      sessionId: extra.sessionId ?? null,
      ...(extra.baseRevision !== undefined ? { baseRevision: extra.baseRevision } : {}),
      ...(extra.baseLogEpoch ? { baseLogEpoch: extra.baseLogEpoch } : {}),
      type,
      payload,
      issuedAt: 1_700_000_000_000,
    },
  };
}

async function waitFor(predicate: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await predicate())) {
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function rowKinds(snapshot: ConversationSnapshot): string[] {
  return snapshot.rows.window.map((row) =>
    row.kind === "timelineMarker" ? `marker:${row.marker.type}` : row.kind,
  );
}

describe("managed worktree as session cwd (integrated: true git worktree + sqlite + server + app)", { timeout: 30_000 }, () => {
  let root: string;
  let paths: Awaited<ReturnType<typeof fixture>>;

  beforeEach(async () => {
    // The resolver is determined by realpath; the macOS temporary directory is a soft link, and the fixture uses realpath.
    root = await realpath(await mkdtemp(join(tmpdir(), "pixcode-v4-worktree-cwd-")));
    paths = await fixture(root);
  });

  afterEach(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it("runtime/capabilities declares worktreeCwd and no longer declares forkTargetWorkspace", async () => {
    const booted = await bootServer(join(root, "capabilities.db"), paths.dataBaseDir);
    try {
      const capabilities = await requestResult(booted.server, {
        id: "capabilities",
        method: pixcodeProtocolMethods.runtimeCapabilities,
        params: {},
      });
      expect(capabilities).toMatchObject({ worktreeCwd: true });
      expect(capabilities).not.toHaveProperty("forkTargetWorkspace");
    } finally {
      await booted.close();
    }
  });

  it("Only when conversationQuoteComment is declared in runtime/capabilities, App will provide the selection batch injection port.", async () => {
    const booted = await bootServer(join(root, "quote-comment.db"), paths.dataBaseDir);
    try {
      const capabilities = await requestResult(booted.server, {
        id: "capabilities-quote-comment",
        method: pixcodeProtocolMethods.runtimeCapabilities,
        params: {},
      });
      expect(pixcodeRuntimeCapabilitiesSchema.parse(capabilities)).toMatchObject({
        conversationQuoteComment: true,
      });
    } finally {
      await booted.close();
    }
  });

  it("createSession.cwd: key belongs to the project and is executed in the worktree; the disk is marked before the first round; cold recovery keeps cwd", async () => {
    const dbPath = join(root, "create.db");
    const live = await bootServer(dbPath, paths.dataBaseDir);
    let sessionId = "";
    try {
      const ack = commandAckSchema.parse(
        await requestResult(
          live.server,
          command("create-wt", "createSession", {
            workspaceId: paths.source,
            cwd: paths.worktree,
            worktreeCreation: {
              path: paths.worktree,
              sha: paths.sha,
              ref: null,
              output: WORKTREE_CREATION_OUTPUT,
            },
            firstInput: { text: "work in the worktree", modelSelection: MODEL },
          }),
        ),
      );
      expect(ack.status).toBe("accepted");
      if (ack.result?.type !== "createSession") throw new Error("Expected createSession result");
      sessionId = ack.result.sessionId;
      const created = live.apps.at(-1)!;
      expect(created.options.runtimeConfig?.workingDirectory).toBe(paths.worktree);
      // External fields such as Hook Trust use the project workspace key (§7.3).
      expect(created.options.workspaceKey).toBe(paths.source);
      // MCP tool calls are made with the official MCP authorization header using the session key as the identity (§9.3). config is a runtime private field,
      // Here we only read and verify the wiring of create-app.
      expect(
        (created.app.runtime as unknown as { config: { workspaceKey?: string } }).config.workspaceKey,
      ).toBe(paths.source);
      // Permissions and remembered project identities are mapped back to the source repository (§6.6.3).
      expect(created.app.runtime.getProjectId()).toBe(projectIdFromDirectory(paths.source));

      await waitFor(async () => {
        const messages = await live.store.messages({ sessionID: sessionId as SessionId });
        return messages.some((message) => message.info.role === "user");
      });
      const stored = await live.store.getSession(sessionId as SessionId);
      expect(stored).toMatchObject({ directory: paths.worktree, path: paths.worktree });
      expect(stored?.workspaceID).toBeUndefined();
      const firstMessage = (await live.store.messages({ sessionID: sessionId as SessionId }))[0]!;
      expect(firstMessage.parts).toEqual([
        expect.objectContaining({
          type: "timeline",
          timelineType: "worktree_creation",
          worktreeCreation: {
            path: paths.worktree,
            sha: paths.sha,
            ref: null,
            output: WORKTREE_CREATION_OUTPUT,
          },
        }),
      ]);

      const liveKinds = rowKinds(await conversationSnapshot(live, sessionId));
      expect(liveKinds.indexOf("marker:worktreeCreated")).toBeGreaterThanOrEqual(0);
      expect(liveKinds.indexOf("marker:worktreeCreated")).toBeLessThan(
        liveKinds.indexOf("userInput"),
      );
      // The live record enters the sessions-index of the project according to the project key.
      expect(await sessionsIndexIds(live, paths.source)).toContain(sessionId);
    } finally {
      await live.close();
    }

    const cold = await bootServer(dbPath, paths.dataBaseDir);
    try {
      // To activate preflight after merging, you also need to know the managed worktree, but ordinary directories cannot borrow project keys to bypass ownership verification.
      const wrongWorkspace = { workspaceKey: paths.source, workspacePath: paths.plain };
      const rejectedCold = await cold.server.handleMessage({
        id: "reject-foreign-cold-workspace",
        method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
        params: { sessionId, workspace: wrongWorkspace },
      });
      expect(rejectedCold).toHaveProperty("error");
      expect(cold.apps).toHaveLength(0);
      // Cold list: Directory scan does not see worktree sessions, Host provides them accurately with worktreeSessionIds.
      expect(await sessionsIndexIds(cold, paths.source)).not.toContain(sessionId);
      expect(await sessionsIndexIds(cold, paths.source, [sessionId, "sess_foreign"])).toContain(
        sessionId,
      );
      const snapshot = await conversationSnapshot(cold, sessionId, {
        workspaceKey: paths.source,
        workspacePath: paths.source,
      });
      const kinds = rowKinds(snapshot);
      expect(kinds.filter((kind) => kind === "marker:worktreeCreated")).toHaveLength(1);
      expect(kinds.indexOf("marker:worktreeCreated")).toBeLessThan(kinds.indexOf("userInput"));
      const resumed = cold.apps.at(-1)!;
      // Cold recovery: The identity is the Host request (project), and the execution path is the storage cwd (I2).
      expect(resumed.options.runtimeConfig?.workingDirectory).toBe(paths.worktree);
      // The Gen UI directory is calculated based on [workspace path, sessionId]; after cold recovery, the workspace path is still worktree.
      // The directory calculated based on the target cwd during fork is consistent with the sub-session's own (core session-fork's targetCwd use case).
      expect(resumed.options.runtimeConfig?.workspacePath).toBe(paths.worktree);
      expect(resumed.options.workspaceKey).toBe(paths.source);
      await requestResult(cold.server, {
        id: "ensure-active-from-project",
        method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
        params: {
          sessionId,
          workspace: { workspaceKey: paths.source, workspacePath: paths.source },
        },
      });
      const rejectedActive = await cold.server.handleMessage({
        id: "reject-foreign-active-workspace",
        method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
        params: { sessionId, workspace: wrongWorkspace },
      });
      expect(rejectedActive).toHaveProperty("error");
      expect(cold.apps).toHaveLength(1);
    } finally {
      await cold.close();
    }

    // After the worktree is deleted: the ownership is based on the projectID persisted when created, and the id provided by the Host can still be listed (§3.12).
    await rm(paths.worktree, { recursive: true, force: true });
    const afterRemoval = await bootServer(dbPath, paths.dataBaseDir);
    try {
      expect(await sessionsIndexIds(afterRemoval, paths.source, [sessionId])).toContain(sessionId);
    } finally {
      await afterRemoval.close();
    }
  });

  it("Cold recovery ownership: The host key case is different from the disk, and the worktree still belongs to the project when it is deleted.", async () => {
    const dbPath = join(root, "ownership.db");
    const live = await bootServer(dbPath, paths.dataBaseDir);
    let sessionId = "";
    try {
      const ack = commandAckSchema.parse(
        await requestResult(
          live.server,
          command("create-wt-ownership", "createSession", {
            workspaceId: paths.source,
            cwd: paths.worktree,
            firstInput: { text: "ownership check", modelSelection: MODEL },
          }),
        ),
      );
      if (ack.result?.type !== "createSession") throw new Error("Expected createSession result");
      sessionId = ack.result.sessionId;
      await waitFor(async () => {
        const messages = await live.store.messages({ sessionID: sessionId as SessionId });
        return messages.some((message) => message.info.role === "user");
      });
    } finally {
      await live.close();
    }

    // The case entered by the user when adding a project will become the Host key as it is; the resolver returns the real case on disk (WT-36).
    // Only meaningful on case-insensitive file systems (macOS/Windows default).
    const caseVariant = join(root, "projects", REPO.toUpperCase());
    const caseInsensitive = await realpath(caseVariant).then(
      () => true,
      () => false,
    );
    if (caseInsensitive) {
      const cold = await bootServer(dbPath, paths.dataBaseDir);
      try {
        const snapshot = await conversationSnapshot(cold, sessionId, {
          workspaceKey: caseVariant,
          workspacePath: caseVariant,
        });
        expect(rowKinds(snapshot)).toContain("userInput");
        expect(cold.apps.at(-1)?.options.runtimeConfig?.workingDirectory).toBe(paths.worktree);
      } finally {
        await cold.close();
      }
    }

    // After the worktree is deleted, the resolver cannot verify the .git link, and the ownership is based on the projectID when it was created (WT-38).
    await rm(paths.worktree, { recursive: true, force: true });
    const afterRemoval = await bootServer(dbPath, paths.dataBaseDir);
    try {
      const snapshot = await conversationSnapshot(afterRemoval, sessionId, {
        workspaceKey: paths.source,
        workspacePath: paths.source,
      });
      expect(rowKinds(snapshot)).toContain("userInput");
      // Ordinary directories still cannot borrow project keys to bypass ownership verification.
      const rejected = await afterRemoval.server.handleMessage({
        id: "reject-foreign-after-removal",
        method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
        params: {
          sessionId,
          workspace: { workspaceKey: paths.source, workspacePath: paths.plain },
        },
      });
      expect(rejected).toHaveProperty("error");
    } finally {
      await afterRemoval.close();
    }
  });

  it("Cold recovery ownership: Another project with the same projectID cannot borrow the current key to restore the session", async () => {
    // "my project" has the same projectID slug as "my-project", but not the same directory (MR !3520 review CR-01).
    const spaced = join(root, "projects", "my project");
    const dashed = join(root, "projects", "my-project");
    await mkdir(spaced, { recursive: true });
    await mkdir(dashed, { recursive: true });
    expect(projectIdFromDirectory(spaced)).toBe(projectIdFromDirectory(dashed));
    const dbPath = join(root, "slug-collision.db");
    const live = await bootServer(dbPath, paths.dataBaseDir);
    let sessionId = "";
    try {
      const ack = commandAckSchema.parse(
        await requestResult(
          live.server,
          command("create-spaced", "createSession", {
            workspaceId: spaced,
            firstInput: { text: "another project", modelSelection: MODEL },
          }),
        ),
      );
      if (ack.result?.type !== "createSession") throw new Error("Expected createSession result");
      sessionId = ack.result.sessionId;
      await waitFor(async () => {
        const messages = await live.store.messages({ sessionID: sessionId as SessionId });
        return messages.some((message) => message.info.role === "user");
      });
    } finally {
      await live.close();
    }

    const cold = await bootServer(dbPath, paths.dataBaseDir);
    try {
      const rejected = await cold.server.handleMessage({
        id: "reject-slug-collision",
        method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
        params: { sessionId, workspace: { workspaceKey: dashed, workspacePath: dashed } },
      });
      expect(rejected).toHaveProperty("error");
      expect(cold.apps).toHaveLength(0);
    } finally {
      await cold.close();
    }
  });

  it("Cold recovery entrances (plans, name changes) other than subscribe use the project workspace injected by the Host", async () => {
    const dbPath = join(root, "query-resume.db");
    const live = await bootServer(dbPath, paths.dataBaseDir);
    let sessionId = "";
    try {
      const ack = commandAckSchema.parse(
        await requestResult(
          live.server,
          command("create-wt-query", "createSession", {
            workspaceId: paths.source,
            cwd: paths.worktree,
            firstInput: { text: "planned directory cold resume", modelSelection: MODEL },
          }),
        ),
      );
      if (ack.result?.type !== "createSession") throw new Error("Expected createSession result");
      sessionId = ack.result.sessionId;
      await waitFor(async () => {
        const messages = await live.store.messages({ sessionID: sessionId as SessionId });
        return messages.some((message) => message.info.role === "user");
      });
    } finally {
      await live.close();
    }

    const project = { workspaceKey: paths.source, workspacePath: paths.source };
    // After the runtime is unloaded, the scheduled directory query comes first, not the subscribe (WT-37).
    const queried = await bootServer(dbPath, paths.dataBaseDir);
    try {
      await requestResult(queried.server, {
        id: "plans-cold",
        method: V4_METHODS.conversationPlans,
        params: { sessionId, workspace: project },
      });
      const resumed = queried.apps.at(-1)!;
      expect(resumed.options.workspaceKey).toBe(paths.source);
      expect(resumed.options.runtimeConfig?.workingDirectory).toBe(paths.worktree);
    } finally {
      await queried.close();
    }

    // The historical row rename is cold restored through the command envelope, and the identity injected by the Host is also used.
    const renamed = await bootServer(dbPath, paths.dataBaseDir);
    try {
      const envelope = command(
        "rename-cold",
        "renameSession",
        { title: "after rename" },
        { sessionId },
      );
      const ack = commandAckSchema.parse(
        await requestResult(renamed.server, {
          ...envelope,
          params: { ...envelope.params, workspace: project },
        }),
      );
      expect(ack.status).toBe("accepted");
      expect(renamed.apps.at(-1)?.options.workspaceKey).toBe(paths.source);
    } finally {
      await renamed.close();
    }
  });

  it("createSession.cwd points to the normal directory: project identity falls back to cwd; remote workspace structured rejection", async () => {
    const booted = await bootServer(join(root, "fallback.db"), paths.dataBaseDir);
    try {
      const ack = commandAckSchema.parse(
        await requestResult(
          booted.server,
          command("create-plain", "createSession", { workspaceId: paths.source, cwd: paths.plain }),
        ),
      );
      expect(ack.status).toBe("accepted");
      expect(booted.apps.at(-1)!.app.runtime.getProjectId()).toBe(
        projectIdFromDirectory(paths.plain),
      );

      const remote = commandAckSchema.parse(
        await requestResult(
          booted.server,
          command("create-remote", "createSession", {
            workspaceId: "remote:ssh:example.test:22:coder:/workspace/project",
            cwd: "/workspace/project-wt",
          }),
        ),
      );
      expect(remote.status).not.toBe("accepted");
    } finally {
      await booted.close();
    }
  });

  it("forkAssistant.targetCwd: child is registered in the same process as workspace, cwd is worktree, append mark, retry idempotent", async () => {
    const dbPath = join(root, "fork.db");
    await seedParentSession(dbPath, paths.source);
    const booted = await bootServer(dbPath, paths.dataBaseDir);
    const childSessionId = "sess_worktree_fork_child";
    try {
      const parentId = PARENT_SESSION_ID;
      const snapshot = await conversationSnapshot(booted, parentId);
      const assistantRow = snapshot.rows.window.find(
        (row) => row.kind === "assistantText" && row.actions?.canFork,
      )!;
      const appsBeforeFork = booted.apps.length;
      const forkPayload = {
        target: { rowId: assistantRow.rowId, entityId: assistantRow.entityId },
        targetCwd: {
          cwd: paths.worktree,
          childSessionId,
          worktreeCreation: { path: paths.worktree, sha: paths.sha, ref: null, output: "" },
        },
      };
      const fork = (id: string) =>
        command(id, "forkAssistant", forkPayload, {
          sessionId: parentId,
          baseRevision: snapshot.revision,
          baseLogEpoch: snapshot.logEpoch,
        });
      const ack = commandAckSchema.parse(await requestResult(booted.server, fork("fork-1")));
      expect(ack).toMatchObject({
        status: "accepted",
        result: { type: "forkAssistant", sessionId: childSessionId },
      });
      // Same workspace: child is registered in the current process (no longer handed over to another CLI process for cold recovery).
      expect(booted.apps.length).toBe(appsBeforeFork + 1);
      const childApp = booted.apps.at(-1)!;
      expect(childApp.options.runtimeConfig?.workingDirectory).toBe(paths.worktree);
      expect(childApp.options.workspaceKey).toBe(paths.source);

      const child = await booted.store.getSession(childSessionId as SessionId);
      expect(child).toMatchObject({
        parentID: parentId,
        taskType: "fork",
        directory: paths.worktree,
        path: paths.worktree,
        projectID: projectIdFromDirectory(paths.source),
      });
      expect(child?.workspaceID).toBeUndefined();
      // The fork of core calculates the Gen UI directory of the sub-session according to targetCwd.directory (key is [workspace path, sessionId]),
      // And write the environment update of the sub-session; the workspace path of the sub-session runtime must be the same value, otherwise the directories on both sides are inconsistent.
      expect(childApp.options.runtimeConfig?.workspacePath).toBe(paths.worktree);
      expect(childApp.options.runtimeConfig?.workspacePath).toBe(child?.path);

      const childKinds = rowKinds(await conversationSnapshot(booted, childSessionId));
      expect(childKinds).toContain("marker:forkNotice");
      expect(childKinds.indexOf("marker:worktreeCreated")).toBeGreaterThan(
        childKinds.indexOf("marker:forkNotice"),
      );

      const retry = commandAckSchema.parse(await requestResult(booted.server, fork("fork-2")));
      expect(["accepted", "duplicate"]).toContain(retry.status);
      expect(retry.result).toEqual({ type: "forkAssistant", sessionId: childSessionId });
      expect(await sessionsIndexIds(booted, paths.source)).toEqual(
        [parentId, childSessionId].sort(),
      );
    } finally {
      await booted.close();
    }
  });
});
