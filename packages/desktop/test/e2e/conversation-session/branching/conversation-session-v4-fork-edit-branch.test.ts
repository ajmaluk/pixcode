// catalog E09 (forkUsesEditedActiveBranch) acceptance (case catalog campaign).
// Evidence layer L3: edit reruns the replacement branch → fork the edited assistant → child only contains the active branch,
// Without the old user/assistant branch that was rewinded. Historical reconciliation link = rowId→messageId translation +
// RewindTriggered truncation + fork copy + child cold subscription transcript synthesis hydration (there have been bugs).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickFirstV4Fork,
  editFirstV4UserQuery,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Edit,
  waitForV4Fork,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 catalog E09: fork uses the edited active branch", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After edit reruns, fork → child only contains the editing branch, not the old branch.", async () => {
    await prepareV4ConversationE2E();

    // original first round
    await sendV4Prompt("E2E_V4_BRANCH_T1 original question");
    await waitForV4TimelineContaining("V4_BRANCH_T1_REPLY", 60000);
    const parent = await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null && !s.canStop,
      "First turn did not complete",
      45000,
    );
    const parentSessionId = parent.sessionId;

    // edit: inline newText + Send → rewind truncate + rerun
    await waitForV4Edit();
    // D20: The branch cut of the first round of edit cannot be turned into a drawable empty frame; the real link records the intermediate frames instead of just looking at the final state.
    await browser.execute(() => {
      const scope = window as typeof window & {
        __editFrames?: { at: number; hasRows: boolean; height: number }[];
        __editFrameRequest?: number;
      };
      scope.__editFrames = [];
      const sample = () => {
        const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
        scope.__editFrames!.push({
          at: performance.now(),
          hasRows: Boolean(timeline?.querySelector('[data-testid^="v4-row-"]')),
          height: timeline?.scrollHeight ?? 0,
        });
        scope.__editFrameRequest = requestAnimationFrame(sample);
      };
      sample();
    });
    try {
      await editFirstV4UserQuery("E2E_V4_BRANCH_EDITED edited question");
      await waitForV4TimelineContaining("E2E_V4_BRANCH_EDITED", 30000);
      await waitForV4TimelineContaining("V4_BRANCH_EDITED_REPLY", 60000);
    } finally {
      const frames = await browser.execute(() => {
        const scope = window as typeof window & {
          __editFrames?: { at: number; hasRows: boolean; height: number }[];
          __editFrameRequest?: number;
        };
        cancelAnimationFrame(scope.__editFrameRequest!);
        const result = scope.__editFrames ?? [];
        delete scope.__editFrames;
        delete scope.__editFrameRequest;
        return result;
      });
      await writeFile(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "edit-presentation-frames.json"),
        JSON.stringify(frames, null, 2),
      );
      expect(frames.length).toBeGreaterThan(0);
      expect(frames.filter((frame) => !frame.hasRows)).toEqual([]);
    }
    const afterEdit = await getV4PaneSnapshot();
    expect(afterEdit.timelineText).not.toContain("V4_BRANCH_T1_REPLY");
    expect(afterEdit.timelineText).not.toContain("E2E_V4_BRANCH_T1");

    // fork the edited assistant line
    await waitForV4Pane((s) => !s.canStop, "Edit rerun did not finish", 45000);
    await waitForV4Fork();
    expect(await clickFirstV4Fork()).toBe(true);

    const child = await waitForV4Pane(
      (s) => s.sessionId !== null && s.sessionId !== "draft" && s.sessionId !== parentSessionId,
      "Pane did not switch to the child session after fork",
      60000,
    );
    expect(child.sessionId).not.toBe(parentSessionId);

    // child history = edited active branch; old branches must not enter the child.
    // Note: rewind synthetic notice (rewoundPromptPreview) will reference the edited original prompt text.
    // This is transcript's record of rewind, not the resurrection of the old branch - a strong assertion that only old assistant replies are viewed
    // Whether the old user turn exists as a real turn.
    await waitForV4TimelineContaining("V4_BRANCH_EDITED_REPLY", 30000);
    const childSnapshot = await getV4PaneSnapshot();
    expect(childSnapshot.timelineText).toContain("E2E_V4_BRANCH_EDITED");
    expect(childSnapshot.timelineText).not.toContain("V4_BRANCH_T1_REPLY");
  });
});
