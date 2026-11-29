// Workspace Hook Trust end-to-end integration (docs/specs/workspace-hook-trust.md D23/D24).
// Real file system + real configuration discovery + real Trust store + bootstrap's createWorkspaceHookRuntimeSecurity assembly,
// Just use the logging ExecutionPort instead of process startup:
// 1) Remote workspace: Settings pre-trust → notify active session reload → Hook execution → block after revoke;
// 2) Replace or delete trusted scripts in the session: HookRunBlocked, do not create a process; onError: deny guard interception tool call.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HookEventName,
  SessionEventType,
  type ExecutionPort,
  type HookInput,
  type HookRunLifecyclePayload,
  type Logger,
  type SessionEvent,
} from "@pixcode/contracts";
import { createConfigWithPluginMigrations } from "@pixcode/adapters/config";
import { InMemoryWorkspaceHookPolicyProvider, createConfiguredHookRunner } from "@pixcode/core";
import { buildRemoteWorkspaceIdentity } from "@pixcode/shared";
import { createWorkspaceHookRuntimeSecurity } from "../src/app/workspace-hook-trust.js";
import { grantWorkspaceHookTrust } from "../src/workspace-hook-trust-cli.js";
import { grantWorkspaceHookTrustForProtocol } from "../src/pixcode-protocol/workspace-hook-trust.js";
import { notifyWorkspaceHookTrustGrantSessions } from "../src/pixcode-protocol/server.js";

const logger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => logger,
};
const SSH = { kind: "ssh", host: "example.test", port: 22, username: "coder" } as const;
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function fixture(event: "SessionStart" | "PreToolUse", hook: Record<string, unknown>) {
  const root = await mkdtemp(join(tmpdir(), "pixcode-hook-trust-flow-"));
  roots.push(root);
  const homeDir = join(root, "home");
  const workspace = join(root, "workspace");
  const userConfigPath = join(homeDir, ".pixcode", "cli", "config.json");
  await mkdir(join(homeDir, ".pixcode", "security"), { recursive: true });
  await mkdir(join(homeDir, ".pixcode", "cli"), { recursive: true });
  await mkdir(join(workspace, ".pixcode"), { recursive: true });
  await mkdir(join(workspace, ".git"));
  // storage.dir points to the test HOME: CLI/protocol authorization and session assembly read and write the same Trust store, without touching the real HOME.
  await writeFile(
    userConfigPath,
    JSON.stringify({ storage: { dir: join(homeDir, ".pixcode") }, hooks: { enabled: true, events: {} } }),
  );
  await writeFile(
    join(workspace, ".pixcode", "config.json"),
    JSON.stringify({ hooks: { enabled: true, events: { [event]: [{ hooks: [hook] }] } } }),
  );
  await writeFile(join(workspace, "hook.sh"), "echo one\n", "utf8");
  return { homeDir, userConfigPath, workspace };
}

async function session(input: {
  homeDir: string;
  userConfigPath: string;
  workspace: string;
  workspaceKey?: string;
}) {
  const config = await createConfigWithPluginMigrations({
    env: {},
    userConfigPath: input.userConfigPath,
    workingDirectory: input.workspace,
    ...(input.workspaceKey ? { workspaceIdentity: input.workspaceKey } : {}),
  });
  const snapshot = config.sources.project.workspaceHookSnapshot;
  if (!snapshot) throw new Error("expected workspace hook snapshot");
  const security = createWorkspaceHookRuntimeSecurity({
    homeDir: input.homeDir,
    logger,
    policyProvider: new InMemoryWorkspaceHookPolicyProvider(),
    reviewHost: { taskId: "task-1", runId: "run-1", workspaceLabel: "workspace" },
    emitReviewEvent: async () => undefined,
    runtimeRoot: { enabled: true, timeoutMs: 60_000, maxOutputBytes: 32_768 },
    sessionId: "sess-flow" as never,
    snapshot,
    userConfigPath: input.userConfigPath,
    workspaceHookTrustEnabled: true,
    ...(input.workspaceKey ? { workspaceKey: input.workspaceKey } : {}),
    workingDirectory: input.workspace,
  });
  if (!security) throw new Error("expected runtime security");
  const commands: string[] = [];
  const events: SessionEvent[] = [];
  const executionPort: ExecutionPort = {
    async run(request) {
      commands.push(
        request.command.mode === "shell"
          ? request.command.command
          : [request.command.file, ...(request.command.args ?? [])].join(" "),
      );
      const now = new Date();
      return {
        status: "completed",
        exitCode: 0,
        stdout: { text: "", bytes: 0, truncated: false },
        stderr: { text: "", bytes: 0, truncated: false },
        durationMs: 1,
        timedOut: false,
        cancelled: false,
        startedAt: now,
        completedAt: now,
      };
    },
  };
  const runner = createConfiguredHookRunner({
    config: { enabled: true, events: {}, maxOutputBytes: 32_768, timeoutMs: 60_000 },
    emitEvent: async (event) => {
      events.push(event);
    },
    executionPort,
    getWorkingDirectory: () => input.workspace,
    workspaceHookAdmission: security.admission,
    workspaceHookSnapshot: security.snapshot,
  });
  if (!runner) throw new Error("expected configured runner");
  await security.admission.activate("startup");
  return { commands, events, runner, security, snapshot };
}

function hookInput(event: HookEventName, cwd: string): HookInput {
  return {
    cwd,
    hookEventName: event,
    mode: "build",
    sessionId: "sess-flow" as never,
    source: "startup",
    timestamp: new Date().toISOString(),
    toolInput: {},
    toolName: "Write",
    traceId: "trace-flow" as never,
  } as HookInput;
}

function lastErrorCode(events: SessionEvent[]): string | undefined {
  return (events.at(-1)?.payload as HookRunLifecyclePayload | undefined)?.errorCode;
}

describe("Remote workspace: Settings pre-trust → active session reload → Hook execution → block after revoke", () => {
  it("The full link uses the host + execution directory as the Trust identity, and sessions from other hosts are not notified.", async () => {
    const value = await fixture("SessionStart", {
      type: "process",
      command: "sh",
      args: ["hook.sh"],
    });
    const workspaceKey = buildRemoteWorkspaceIdentity(value.workspace, SSH);
    const live = await session({ ...value, workspaceKey });
    const entry = live.snapshot.hooks[0]!;
    expect(live.snapshot.workspaceIdentity).toBe(workspaceKey);
    expect(entry.scriptEntry?.state.kind).toBe("file");

    // Untrusted: Blocked, no process created.
    await live.runner.run(hookInput(HookEventName.SessionStart, value.workspace), {
      matchValue: "startup",
    });
    expect(live.commands).toEqual([]);
    expect(lastErrorCode(live.events)).toBe("workspace_hooks_pending_trust");

    // Settings are pre-trusted (protocol entry without task), and the store is written in the test HOME.
    const ref = { workspacePath: value.workspace, workspaceIdentity: workspaceKey, workspaceKey };
    await expect(
      grantWorkspaceHookTrustForProtocol(
        {
          workspace: ref,
          bundleDigest: live.snapshot.bundleDigest,
          hookDeclarationDigest: entry.hookDeclarationDigest,
        },
        {
          grant: (input) => grantWorkspaceHookTrust({ ...input, userConfigPath: value.userConfigPath }),
          policyProvider: new InMemoryWorkspaceHookPolicyProvider(),
        },
      ),
    ).resolves.toEqual({ accepted: true });

    // After the authorization is placed, the active session will be notified according to the Trust identity to reload; sessions with the same path on other hosts will not be affected.
    const otherReload = vi.fn(async () => undefined);
    const otherKey = buildRemoteWorkspaceIdentity(value.workspace, {
      ...SSH,
      host: "other.example.test",
    });
    await notifyWorkspaceHookTrustGrantSessions({
      grantedWorkspace: ref,
      sessions: new Map([
        ["live", { workspace: ref, app: { reloadWorkspaceHookTrust: () => live.security.reloadTrust() } }],
        [
          "other",
          {
            workspace: { workspacePath: value.workspace, workspaceIdentity: otherKey, workspaceKey: otherKey },
            app: { reloadWorkspaceHookTrust: otherReload },
          },
        ],
      ]) as never,
    });
    expect(otherReload).not.toHaveBeenCalled();

    await live.runner.run(hookInput(HookEventName.SessionStart, value.workspace), {
      matchValue: "startup",
    });
    expect(live.commands).toEqual(["sh hook.sh"]);
    expect(live.events.at(-1)?.type).toBe(SessionEventType.HookRunCompleted);

    // The next dispatch after revoke is blocked and no process will be created.
    await expect(
      live.security.revokeCurrent({
        sessionId: "sess-flow",
        workspaceIdentity: workspaceKey,
        bundleDigest: live.snapshot.bundleDigest,
        hookDeclarationDigests: [entry.hookDeclarationDigest],
      }),
    ).resolves.toMatchObject({ accepted: true });
    await live.runner.run(hookInput(HookEventName.SessionStart, value.workspace), {
      matchValue: "startup",
    });
    expect(live.commands).toEqual(["sh hook.sh"]);
    expect(live.events.at(-1)?.type).toBe(SessionEventType.HookRunBlocked);
  });
});

describe("Replace or delete trusted scripts in session (real file system)", () => {
  async function trustedGuard() {
    const value = await fixture("PreToolUse", {
      type: "process",
      command: "sh",
      args: ["hook.sh"],
      onError: "deny",
    });
    const live = await session(value);
    const entry = live.snapshot.hooks[0]!;
    await grantWorkspaceHookTrust({
      workspacePath: value.workspace,
      userConfigPath: value.userConfigPath,
      hookDeclarationDigests: [entry.hookDeclarationDigest],
    });
    await live.security.reloadTrust();
    const first = await live.runner.run(hookInput(HookEventName.PreToolUse, value.workspace));
    expect(live.commands).toEqual(["sh hook.sh"]);
    expect(first.permissionBehavior).toBeUndefined();
    return { ...value, ...live };
  }

  it("The script is replaced: HookRunBlocked(declaration_changed), no process is created, onError: deny interception tool", async () => {
    const value = await trustedGuard();
    await writeFile(join(value.workspace, "hook.sh"), "echo replaced\n", "utf8");
    const result = await value.runner.run(hookInput(HookEventName.PreToolUse, value.workspace));
    expect(value.commands).toEqual(["sh hook.sh"]);
    expect(value.events.at(-1)?.type).toBe(SessionEventType.HookRunBlocked);
    expect(lastErrorCode(value.events)).toBe("workspace_hook_declaration_changed");
    expect(result.permissionBehavior).toBe("deny");
  });

  it("The script is deleted: HookRunBlocked(script_unavailable), no process is created, onError: deny interception tool", async () => {
    const value = await trustedGuard();
    await rm(join(value.workspace, "hook.sh"));
    const result = await value.runner.run(hookInput(HookEventName.PreToolUse, value.workspace));
    expect(value.commands).toEqual(["sh hook.sh"]);
    expect(lastErrorCode(value.events)).toBe("workspace_hook_script_unavailable");
    expect(result.permissionBehavior).toBe("deny");
  });

  // There is no auditable content in the discovery phase, and it is impossible to prove that the current statement is the one that was once trusted (DoS in the seventh round of CR). Skip as untrusted.
  it("Next session discovery phase script removed: guards skipped, processes not started, tools not intercepted", async () => {
    const value = await trustedGuard();
    await rm(join(value.workspace, "hook.sh"));
    const next = await session(value);
    expect(next.snapshot.hooks[0]?.scriptEntry?.state.kind).toBe("missing");
    const result = await next.runner.run(hookInput(HookEventName.PreToolUse, value.workspace));
    expect(next.commands).toEqual([]);
    expect(lastErrorCode(next.events)).toBe("workspace_hook_script_unavailable");
    expect(result.permissionBehavior).toBeUndefined();
  });
});
