// HK16 (catalog HK group): PermissionRequest hook and approval interaction race (permission-responder-race).
// Incident regression (2026-08-26): When the synchronous PermissionRequest command hook is blocked waiting for an external response,
// The old sequence ranks the registration sequence of the broker response channel after the hook chain. Although the confirmation window is visible, the user approval is blocked.
// resolveInteraction idempotent semantics silently discard → turn suspends permanently. After repair hook chain and broker
// Concurrent racing, whoever comes first wins. spec:apps/pixcode-cli/docs/design/v2/permission-responder-race.md.
import { readFile, mkdir, rm } from "node:fs/promises";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath, resolveE2EToolPath } from "#e2e/helpers/e2e-runtime-paths";
import {
  installPermissionHookRaceFixture,
  PERMISSION_HOOK_RACE_FINAL_MARKER,
  PERMISSION_HOOK_RACE_MARKER,
  PERMISSION_HOOK_RACE_RESULT_CONTENT,
  readPermissionHookRaceTrace,
  restorePermissionHookRaceFixture,
  waitForBlockingHookStarted,
} from "#e2e/helpers/permission-hook-race-fixture";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4PermissionDialogInComposerDock,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const PERMISSION_HOOK_RACE_CASE = "conversation-session-permission-hook-race";
const PERMISSION_HOOK_RACE_DIR = resolveE2ERuntimePath(PERMISSION_HOOK_RACE_CASE);
const PERMISSION_HOOK_RACE_OUTPUT_PATH = resolveE2EToolPath(
  PERMISSION_HOOK_RACE_CASE,
  "write-output.txt",
);

describe("PermissionRequest hook and approval interaction racing", () => {
  before(async function () {
    this.timeout(120000);
    await rm(PERMISSION_HOOK_RACE_DIR, { recursive: true, force: true });
    await mkdir(PERMISSION_HOOK_RACE_DIR, { recursive: true });
    await installPermissionHookRaceFixture();
    await prepareV4ConversationE2E();
  });

  after(async () => {
    await restorePermissionHookRaceFixture();
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(PERMISSION_HOOK_RACE_DIR, { recursive: true, force: true });
  });

  it("HK16: The blocked PermissionRequest hook no longer blocks the confirmation window response. The first one to approve by the user wins.", async function () {
    this.timeout(180000);

    await sendV4Prompt(
      `${PERMISSION_HOOK_RACE_MARKER} please write to file ${PERMISSION_HOOK_RACE_OUTPUT_PATH}`,
    );

    // Reverse permission request → confirmation window rendering (emitPermissionRequested issued).
    const dockState = await waitForV4PermissionDialogInComposerDock();
    expect(dockState.inDock).toBe(true);
    expect(dockState.composerHidden).toBe(true);

    // Prerequisite for racing: The blocking hook has actually been started (otherwise, this case will degenerate into ordinary approval and pass empty).
    await waitForBlockingHookStarted();

    // Accident assertion point: When the hook is still blocked (the 120s sleep is far from over), the approval must be closed immediately.
    // Instead of being silently discarded by resolveInteraction by no-pending-interaction.
    const dismissed = await approveV4Permission();
    expect(dismissed).toBe(true);

    // The broker wins → the tool is executed according to the original input → tool_result is refilled → the final text is output within 60s.
    // Under the old timing, turn can be advanced only after the hook is full/times out, so it will inevitably fail due to timeout.
    await waitForV4TimelineContaining(PERMISSION_HOOK_RACE_FINAL_MARKER, 60000);

    expect(await readFile(PERMISSION_HOOK_RACE_OUTPUT_PATH, "utf8")).toBe(
      PERMISSION_HOOK_RACE_RESULT_CONTENT,
    );

    // hook is the loser: started only once, settled-without-decision
    // It will only appear if you have slept for 120 seconds). aborted records rely on POSIX signals and do not make assertions across platforms.
    const trace = await readPermissionHookRaceTrace();
    expect(trace.filter((record) => record.phase === "started")).toHaveLength(1);
    expect(trace.some((record) => record.phase === "settled-without-decision")).toBe(false);
  });
});
