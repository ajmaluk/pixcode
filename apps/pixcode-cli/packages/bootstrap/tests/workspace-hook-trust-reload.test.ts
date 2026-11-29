import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HookEventName, SessionEventType, createWorkspaceHookBundleSnapshot } from "@pixcode/contracts";
import type { Logger } from "@pixcode/contracts";
import { buildRemoteWorkspaceIdentity } from "@pixcode/shared";
import { toWorkspaceHookReviewTarget } from "../src/app/workspace-hook-review-request.js";
import { createWorkspaceHookRuntimeSecurity } from "../src/app/workspace-hook-trust.js";

const WORKSPACE = "local:/workspace";
const BUNDLE = "c".repeat(64);
const DIGEST_A = "a".repeat(64);

const logger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => logger,
};

// P2 regression: After Settings pretrust (no task) authorizes disk writing, the running session must pass
// reloadTrust reloads the Trust store into the coordinator and resends the admission status - otherwise
// The trusted Hook continues to be rejected, and the banner pendingCount remains at the old value (see the root cause of the bug)
// workspace-hook-trust.ts reloadTrust comment).
describe("createWorkspaceHookRuntimeSecurity reloadTrust", () => {
  const cleanup: (() => Promise<void>)[] = [];

  afterEach(async () => {
    await Promise.all(cleanup.splice(0).map((fn) => fn()));
  });

  async function tempHome(): Promise<{ homeDir: string; storePath: string }> {
    const homeDir = await mkdtemp(join(tmpdir(), "hook-trust-reload-"));
    cleanup.push(async () => {
      const { rm } = await import("node:fs/promises");
      await rm(homeDir, { recursive: true, force: true });
    });
    const { mkdir } = await import("node:fs/promises");
    const securityDir = join(homeDir, ".pixcode", "security");
    await mkdir(securityDir, { recursive: true });
    const storePath = join(securityDir, "workspace-hook-trust-v1.json");
    await writeFile(storePath, JSON.stringify({ schemaVersion: 1, records: [] }), "utf8");
    return { homeDir, storePath };
  }

  function snapshot(workspaceIdentity = WORKSPACE) {
    return createWorkspaceHookBundleSnapshot({
      schemaVersion: 1,
      workspaceIdentity,
      discoveredAt: "2026-08-06T00:00:00.000Z",
      digestAlgorithm: "sha256",
      bundleDigest: BUNDLE,
      sourceFiles: [
        {
          canonicalPath: "/workspace/.pixcode/config.json",
          baseDir: "/workspace",
          discoveryOrder: 0,
          configFileKind: ".pixcode/config.json",
          explicitProjectConfig: false,
          editable: true,
          hooksRoot: { enabled: true },
        },
      ],
      hooks: [
        {
          reviewItemId: "item-0",
          event: HookEventName.SessionStart,
          matcherIndex: 0,
          hookIndex: 0,
          sourceFileIndex: 0,
          sourceRelativePath: ".pixcode/config.json",
          matcher: "startup",
          type: "command",
          command: "echo project",
          resolvedTimeoutMs: 60_000,
          resolvedMaxOutputBytes: 32_768,
          declarationEnabled: true,
          sourceRootEnabled: true,
          runtimeHooksEnabled: true,
          configuredEnabled: true,
          editable: true,
          declarationDigestAlgorithm: "sha256",
          hookDeclarationDigest: DIGEST_A,
        },
      ],
    });
  }

  it("reloads externally granted trust into the live admission and re-emits state", async () => {
    const { homeDir, storePath } = await tempHome();
    // userConfigPath points to the empty configuration under the temporary home: readUserConfig handles the empty configuration when it cannot find the file.
    // store path = <homeDir>/.pixcode/security/workspace-hook-trust-v1.json.
    const userConfigPath = join(homeDir, ".pixcode", "cli", "config.json");

    const emitted: Array<{ pendingCount: number }> = [];
    const security = createWorkspaceHookRuntimeSecurity({
      emitAdmissionEvent: async (event) => {
        emitted.push({ pendingCount: event.payload.pendingCount });
      },
      homeDir,
      logger,
      runtimeRoot: { enabled: true },
      sessionId: "sess_test",
      snapshot: snapshot(),
      userConfigPath,
      workspaceHookTrustEnabled: true,
      workingDirectory: "/workspace",
    });
    if (!security) throw new Error("security not created");

    await security.admission.activate("startup");
    expect(emitted.at(-1)?.pendingCount).toBe(1);

    // Simulate Settings pretrust: Another writer directly appends a trusted record to the store file.
    const grantTime = new Date().toISOString();
    await writeFile(
      storePath,
      JSON.stringify({
        schemaVersion: 1,
        records: [
          {
            workspaceIdentity: WORKSPACE,
            hookDeclarationDigest: DIGEST_A,
            digestAlgorithm: "sha256",
            decision: "trusted",
            grantedAt: grantTime,
            bundleDigestAtGrant: BUNDLE,
            eventAtGrant: "SessionStart",
            displayCommandAtGrant: "echo project",
            sourcePathAtGrant: ".pixcode/config.json",
            sourceDiscoveryOrderAtGrant: 0,
            matcherAtGrant: "startup",
            matcherIndexAtGrant: 0,
            hookIndexAtGrant: 0,
          },
        ],
      }),
      "utf8",
    );

    await security.reloadTrust();

    // The coordinator has been reloaded: the statement has changed from pending to trusted, and the admission is reissued with pendingCount=0.
    expect(emitted.at(-1)?.pendingCount).toBe(0);
    expect(
      security.admission.evaluateDispatch({
        reviewItemId: "item-0",
        hookDeclarationDigest: DIGEST_A,
        bundleDigest: BUNDLE,
      }),
    ).toEqual({ allowed: true });

    // The store file has not been rewritten by the reload path (read-only reload).
    const after = JSON.parse(await readFile(storePath, "utf8"));
    expect(after.records).toHaveLength(1);
  });

  it("D23: AdmissionUpdated to the outgoing session workspaceKey, not the Trust identity of the snapshot", async () => {
    const { homeDir } = await tempHome();
    const workspaceKey = "/data/.pixcode/worktrees/3f2a/workspace";
    const emitted: Array<{ workspaceIdentity?: string }> = [];
    const security = createWorkspaceHookRuntimeSecurity({
      emitAdmissionEvent: async (event) => {
        emitted.push({ workspaceIdentity: event.payload.workspaceIdentity });
      },
      homeDir,
      logger,
      runtimeRoot: { enabled: true },
      sessionId: "sess_test",
      snapshot: snapshot(),
      userConfigPath: join(homeDir, ".pixcode", "cli", "config.json"),
      workspaceHookTrustEnabled: true,
      workspaceKey,
      workingDirectory: "/workspace",
    });
    if (!security) throw new Error("security not created");
    await security.admission.activate("startup");
    expect(security.snapshot.workspaceIdentity).toBe(WORKSPACE);
    expect(emitted.at(-1)).toEqual({ workspaceIdentity: workspaceKey });
  });

  // Round 3 CR-02 Return: Remote Trust identity = host + execution directory. The audit target had the entire workspaceKey
  // When parsed as a path, host:/remote:... and snapshot are never equal, and all remote session audits and revocations fail.
  it("Remote sessions can request review, trust, and revocation via the real assembly chain; keys from other workspaces are rejected", async () => {
    const { homeDir } = await tempHome();
    const ssh = { kind: "ssh", host: "example.test", port: 22, username: "coder" } as const;
    const workspaceKey = buildRemoteWorkspaceIdentity("/workspace/repo", ssh);
    const requests: unknown[] = [];
    const security = createWorkspaceHookRuntimeSecurity({
      emitReviewEvent: async (event) => {
        if (event.type === SessionEventType.WorkspaceHookReviewRequested) requests.push(event);
      },
      homeDir,
      logger,
      reviewHost: { taskId: "task-1", runId: "run-1", workspaceLabel: "repo" },
      runtimeRoot: { enabled: true },
      sessionId: "sess_test",
      // create-app gets the snapshot identity from the execution directory by the same resolver.
      snapshot: snapshot(workspaceKey),
      userConfigPath: join(homeDir, ".pixcode", "cli", "config.json"),
      workspaceHookTrustEnabled: true,
      workspaceKey,
      workingDirectory: "/workspace/repo",
    });
    if (!security) throw new Error("security not created");
    await security.admission.activate("startup");

    const otherKey = buildRemoteWorkspaceIdentity("/workspace/other", ssh);
    await expect(
      security.requestReview({ workspaceIdentity: otherKey, bundleDigest: BUNDLE }),
    ).resolves.toEqual({ accepted: false, reasonCode: "workspace_hooks_snapshot_mismatch" });

    await expect(
      security.requestReview({ workspaceIdentity: workspaceKey, bundleDigest: BUNDLE }),
    ).resolves.toMatchObject({ accepted: true });
    const request = (requests[0] as { payload: { request: Parameters<typeof toWorkspaceHookReviewTarget>[0] } })
      .payload.request;
    await expect(
      security.respond(toWorkspaceHookReviewTarget(request), {
        action: "trust_selected",
        reviewItemIds: ["item-0"],
      }),
    ).resolves.toMatchObject({ accepted: true });
    expect(
      security.admission.evaluateDispatch({
        reviewItemId: "item-0",
        hookDeclarationDigest: DIGEST_A,
        bundleDigest: BUNDLE,
      }),
    ).toEqual({ allowed: true });

    await expect(
      security.revokeCurrent({
        sessionId: "sess_test",
        workspaceIdentity: workspaceKey,
        bundleDigest: BUNDLE,
        hookDeclarationDigests: [DIGEST_A],
      }),
    ).resolves.toMatchObject({ accepted: true });
  });

  it("is a safe no-op when the trust feature is disabled", async () => {
    const { homeDir } = await tempHome();
    const security = createWorkspaceHookRuntimeSecurity({
      homeDir,
      logger,
      runtimeRoot: { enabled: true },
      sessionId: "sess_test",
      snapshot: snapshot(),
      userConfigPath: join(homeDir, ".pixcode", "cli", "config.json"),
      workspaceHookTrustEnabled: false,
      workingDirectory: "/workspace",
    });
    if (!security) throw new Error("security not created");
    await expect(security.reloadTrust()).resolves.toBeUndefined();
  });
});
