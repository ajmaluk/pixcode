import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  grantWorkspaceHookTrust,
  inspectWorkspaceHookTrust,
  revokeWorkspaceHookTrustCli,
} from "../src/workspace-hook-trust-cli.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "pixcode-hook-trust-cli-"));
  roots.push(root);
  const workspacePath = join(root, "workspace");
  const storagePath = join(root, "user-data");
  const userConfigPath = join(root, "config.json");
  await mkdir(join(workspacePath, ".pixcode"), { recursive: true });
  await writeFile(
    userConfigPath,
    JSON.stringify({ storage: { dir: storagePath }, hooks: { enabled: true, events: {} } }),
  );
  await writeFile(
    join(workspacePath, ".pixcode", "config.json"),
    JSON.stringify({
      hooks: {
        enabled: true,
        events: {
          SessionStart: [
            {
              matcher: "startup",
              // The process writing method binds the entry on all platforms (command is not bound on Windows), and the assertion is also true on Windows CI.
              hooks: [{ type: "process", command: "sh", args: ["start.sh"] }],
            },
          ],
        },
      },
    }),
  );
  // The entry script must exist for authorization (D24).
  await writeFile(join(workspacePath, "start.sh"), "echo one\n", "utf8");
  return { storagePath, workspacePath, userConfigPath };
}

describe("Workspace Hook Trust CLI domain", () => {
  it("status exposes exact bundle/declaration digests and exact grant/revoke persists", async () => {
    const target = await fixture();
    const pending = await inspectWorkspaceHookTrust(target);
    expect(pending.reasonCode).toBe("workspace_hooks_pending_trust");
    expect(pending.bundleDigest).toMatch(/^[a-f0-9]{64}$/u);
    expect(pending.items).toHaveLength(1);
    const digest = pending.items[0]!.hookDeclarationDigest;

    const granted = await grantWorkspaceHookTrust({
      ...target,
      hookDeclarationDigests: [digest],
      appVersion: "test",
    });
    expect(granted.reasonCode).toBe("workspace_hooks_trusted_persistent");
    expect(granted.items[0]?.trustState).toBe("trusted_persistent");

    const revoked = await revokeWorkspaceHookTrustCli({
      ...target,
      hookDeclarationDigests: [digest],
    });
    expect(revoked.reasonCode).toBe("workspace_hooks_pending_trust");
  });

  it("all-current rejects a stale bundle without writing Trust", async () => {
    const target = await fixture();
    await expect(
      grantWorkspaceHookTrust({
        ...target,
        allCurrent: true,
        bundleDigest: "f".repeat(64),
      }),
    ).rejects.toThrow("workspace_hooks_bundle_changed");
    expect((await inspectWorkspaceHookTrust(target)).items[0]?.trustState).toBe("pending_trust");
  });

  it("exact grant rejects a stale Settings bundle before writing Trust", async () => {
    const target = await fixture();
    const pending = await inspectWorkspaceHookTrust(target);
    await expect(
      grantWorkspaceHookTrust({
        ...target,
        bundleDigest: "f".repeat(64),
        hookDeclarationDigests: [pending.items[0]!.hookDeclarationDigest],
      }),
    ).rejects.toThrow("workspace_hooks_bundle_changed");
    expect((await inspectWorkspaceHookTrust(target)).items[0]?.trustState).toBe("pending_trust");
  });

  it("corrupt Trust store rejects the first grant instead of silently replacing it", async () => {
    const target = await fixture();
    const pending = await inspectWorkspaceHookTrust(target);
    const securityPath = join(target.storagePath, "security");
    await mkdir(securityPath, { recursive: true });
    await writeFile(join(securityPath, "workspace-hook-trust-v1.json"), "{ invalid json");

    await expect(
      grantWorkspaceHookTrust({
        ...target,
        bundleDigest: pending.bundleDigest!,
        hookDeclarationDigests: [pending.items[0]!.hookDeclarationDigest],
      }),
    ).rejects.toThrow("workspace_hooks_trust_store_corrupt");
  });

  // SG-02 regression: status must explicitly report corrupt stores and cannot be disguised as pending_trust——
  // Otherwise, if the user executes grant as prompted, they will only get trust_store_corrupt, and the recovery instructions are contradictory.
  it("status surfaces corrupt Trust store as its own reasonCode instead of pending_trust", async () => {
    const target = await fixture();
    const securityPath = join(target.storagePath, "security");
    await mkdir(securityPath, { recursive: true });
    // The JSON is legal but the structure is illegal (schemaVersion/required fields are missing). If the schema verification fails, it is also corrupt.
    await writeFile(
      join(securityPath, "workspace-hook-trust-v1.json"),
      JSON.stringify({ schemaVersion: 1, records: [{ workspaceIdentity: "/anywhere" }] }),
    );

    const status = await inspectWorkspaceHookTrust(target);
    expect(status.reasonCode).toBe("workspace_hooks_trust_store_corrupt");
    // Any digest under corrupt is untrustworthy: all entries must not display trusted_persistent.
    for (const item of status.items) {
      expect(item.trustState).toBe("pending_trust");
    }
  });
});

/**
 * D24 (ZP-20261110-06): When the entry script does not exist or cannot be read, there is no auditable content and authorization is denied;
 * The old Trust no longer hits after the content of the authorized script changes.
 */
describe("Workspace Hook Trust CLI entry script binding (D24)", () => {

  it("After the script content changes, the old Trust is not hit and will be restored after re-authorization.", async () => {
    const target = await fixture();
    const pending = await inspectWorkspaceHookTrust(target);
    await grantWorkspaceHookTrust({
      ...target,
      hookDeclarationDigests: [pending.items[0]!.hookDeclarationDigest],
    });
    expect((await inspectWorkspaceHookTrust(target)).items[0]?.trustState).toBe(
      "trusted_persistent",
    );

    await writeFile(join(target.workspacePath, "start.sh"), "echo two\n", "utf8");
    const changed = await inspectWorkspaceHookTrust(target);
    expect(changed.items[0]?.trustState).toBe("pending_trust");
    expect(changed.items[0]?.hookDeclarationDigest).not.toBe(
      pending.items[0]!.hookDeclarationDigest,
    );

    await grantWorkspaceHookTrust({
      ...target,
      hookDeclarationDigests: [changed.items[0]!.hookDeclarationDigest],
    });
    expect((await inspectWorkspaceHookTrust(target)).items[0]?.trustState).toBe(
      "trusted_persistent",
    );
  });

  it("The script does not exist: status is blocked_untrusted, both exact and all-current authorizations are denied and store is not written.", async () => {
    const target = await fixture();
    await rm(join(target.workspacePath, "start.sh"));
    const status = await inspectWorkspaceHookTrust(target);
    expect(status.items[0]?.trustState).toBe("blocked_untrusted");
    expect(status.reasonCode).toBe("workspace_hook_script_unavailable");

    await expect(
      grantWorkspaceHookTrust({
        ...target,
        hookDeclarationDigests: [status.items[0]!.hookDeclarationDigest],
      }),
    ).rejects.toThrow("workspace_hook_script_unavailable");
    await expect(
      grantWorkspaceHookTrust({
        ...target,
        allCurrent: true,
        bundleDigest: status.bundleDigest!,
      }),
    ).rejects.toMatchObject({
      message: "workspace_hook_script_unavailable",
      unavailableItems: [expect.stringContaining("sh start.sh")],
    });

    // After the file appears, a new digest is generated based on the actual content and is authorized by the user for the first time.
    await writeFile(join(target.workspacePath, "start.sh"), "echo one\n", "utf8");
    const created = await inspectWorkspaceHookTrust(target);
    expect(created.items[0]?.trustState).toBe("pending_trust");
    expect(created.items[0]?.hookDeclarationDigest).not.toBe(
      status.items[0]!.hookDeclarationDigest,
    );
  });

  it("Authorized scripts are deleted: the old Trust is no longer allowed", async () => {
    const target = await fixture();
    const pending = await inspectWorkspaceHookTrust(target);
    await grantWorkspaceHookTrust({
      ...target,
      hookDeclarationDigests: [pending.items[0]!.hookDeclarationDigest],
    });
    await rm(join(target.workspacePath, "start.sh"));
    expect((await inspectWorkspaceHookTrust(target)).items[0]?.trustState).toBe(
      "blocked_untrusted",
    );
  });
});
