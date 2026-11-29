import { mkdir, rm, writeFile } from "node:fs/promises";
import {
  clearAppData,
  restoreElectronRendererContentSize,
  setCurrentElectronRendererContentSize,
} from "#e2e/helpers/desktop-app";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  clickV4TurnNavigatorItemByIndex,
  focusV4TurnNavigatorItemByIndex,
  getV4TimelineScrollState,
  getV4TurnNavigatorState,
  hoverV4TurnNavigatorItemByIndex,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
  waitForV4TurnNavigator,
  waitForV4TurnNavigatorTooltip,
} from "#e2e/helpers/v4-conversation";

const CASE_NAME = "conversation-session-v4-turn-navigator";
const CASE_RUNTIME_ROOT = resolveE2ERuntimePath(CASE_NAME);
const TOOL_SECRET_FILE_PATH = resolveE2ERuntimePath(CASE_NAME, "tool-secret.txt");
const TOOL_SECRET_CONTENT = "TN_TOOL_SECRET_CONTENT";

let modelProviderReplayServer: Awaited<
  ReturnType<typeof startConversationModelProviderReplayServer>
> | null = null;

describe("v4 Conversation Turn Navigator", () => {
  before(async function () {
    this.timeout(240000);
    await mkdir(CASE_RUNTIME_ROOT, { recursive: true });
    await writeFile(TOOL_SECRET_FILE_PATH, `${TOOL_SECRET_CONTENT}\n`, "utf-8");
    modelProviderReplayServer = await startConversationModelProviderReplayServer(CASE_NAME);
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(CASE_RUNTIME_ROOT, { force: true, recursive: true });
    await modelProviderReplayServer?.stop();
    modelProviderReplayServer = null;
  });

  it("TN01-TN03: shows a wide-screen query map, previews user queries, and jumps by bar", async function () {
    this.timeout(260000);
    await prepareV4ConversationE2E();
    const originalContentSize = await setCurrentElectronRendererContentSize(1280);

    try {
      await sendV4Prompt(
        "E2E_V4_TURN_NAV_1 TN_TOOL_BACKED_PROMPT: read the fixture, then summarize.",
      );
      await waitForV4TimelineContaining("TN_ASSISTANT_1_EXCERPT", 60000);
      await waitForV4Pane((snapshot) => !snapshot.canStop, "turn1 did not return to idle", 45000);
      await waitForV4TurnNavigator(
        (state) => !state.exists || !state.visible || state.itemCount < 2,
        "Navigator should not be shown with only one navigable turn",
      );

      await sendV4Prompt("E2E_V4_TURN_NAV_2: make the navigator visible.");
      await waitForV4TimelineContaining("TN_ASSISTANT_2_EXCERPT", 60000);
      await waitForV4Pane((snapshot) => !snapshot.canStop, "turn2 did not return to idle", 45000);
      await waitForV4TurnNavigator(
        (state) => state.visible && state.itemCount === 2,
        "Navigator was not shown with two navigable turns on a wide screen",
      );

      await sendV4Prompt("E2E_V4_TURN_NAV_3: add a scroll target.");
      await waitForV4TimelineContaining("TN_ASSISTANT_3_EXCERPT", 60000);
      await waitForV4Pane((snapshot) => !snapshot.canStop, "turn3 did not return to idle", 45000);
      await sendV4Prompt("E2E_V4_TURN_NAV_4: finish at the bottom.");
      await waitForV4TimelineContaining("TN_ASSISTANT_4_EXCERPT", 60000);
      await waitForV4Pane((snapshot) => !snapshot.canStop, "turn4 did not return to idle", 45000);
      const navigator = await waitForV4TurnNavigator(
        (state) => state.visible && state.itemCount >= 4,
        "Navigator item count is insufficient after four navigable turns",
      );
      expect(navigator.items).toHaveLength(4);
      // Navigation restores left spacing while retaining the 24px hit area; you cannot just check the width and miss the welt return.
      const rail = await browser.execute(() => {
        const pane = document.querySelector<HTMLElement>(
          '[data-testid="v4-session-pane-workspace-main"]',
        )!;
        const nav = pane.querySelector<HTMLElement>('[data-testid="v4-turn-navigator"]')!;
        const bounds = nav.getBoundingClientRect();
        return {
          width: bounds.width,
          inset: bounds.left - pane.getBoundingClientRect().left,
        };
      });
      expect(rail.width).toBe(24);
      expect(Math.abs(rail.inset - 12)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(navigator.centerOffsetPx)).toBeLessThanOrEqual(24);
      const itemTopGaps = navigator.items
        .slice(1)
        .map((item, index) => item.top - navigator.items[index]!.top);
      expect(Math.min(...itemTopGaps)).toBeGreaterThanOrEqual(10);
      expect(Math.max(...itemTopGaps)).toBeLessThanOrEqual(12);
      for (let index = 1; index < navigator.items.length; index += 1) {
        const previous = navigator.items[index - 1]!;
        const current = navigator.items[index]!;
        expect(Math.abs(current.top - (previous.top + previous.height))).toBeLessThanOrEqual(1);
      }
      expect(
        navigator.items.every((item) => item.visualTone === "idle" && item.visualScale === 1),
      ).toBe(true);

      await focusV4TurnNavigatorItemByIndex(0);
      await hoverV4TurnNavigatorItemByIndex(0);
      await waitForV4TurnNavigator(
        (state) =>
          state.items[0]?.visualTone === "peak" &&
          state.items[0]?.visualColorTone === "focus" &&
          state.items[1]?.visualTone === "near" &&
          state.items[1]?.visualColorTone === "muted" &&
          state.items[2]?.visualTone === "mid" &&
          state.items[2]?.visualColorTone === "muted" &&
          Number(state.items[0]?.visualScale ?? 0) > Number(state.items[1]?.visualScale ?? 0) &&
          Number(state.items[1]?.visualScale ?? 0) > Number(state.items[2]?.visualScale ?? 0),
        "Navigator did not form a peak decreasing from the center to neighboring bars after hover/focus",
        15000,
      );
      await browser.waitUntil(
        async () =>
          browser.execute(() => {
            const buttons = [
              ...document.querySelectorAll<HTMLElement>(
                '[data-testid="v4-turn-navigator"] button[data-item-index]',
              ),
            ];
            return (
              buttons.length >= 4 &&
              buttons.every((button) => {
                const bar = button.querySelector<HTMLElement>("span span")!.getBoundingClientRect();
                const hit = button.getBoundingClientRect();
                return Math.abs(bar.left - hit.left) <= 0.5 && bar.right <= hit.right + 0.5;
              })
            );
          }),
        {
          timeout: 5000,
          timeoutMsg: "Navigator bar should be left-aligned and not extend past the hit area",
        },
      );
      const tooltip = await waitForV4TurnNavigatorTooltip(
        (text) =>
          text.includes("E2E_V4_TURN_NAV_1") &&
          text.includes("TN_ASSISTANT_1_EXCERPT") &&
          !text.includes(TOOL_SECRET_CONTENT),
        "Query navigator tooltip did not show the user+assistant summary or leaked tool body text",
      );
      expect(tooltip).not.toContain(TOOL_SECRET_CONTENT);

      const beforeClick = await getV4TurnNavigatorState();
      const targetUnitIndex = beforeClick.items[1]?.unitIndex;
      expect(typeof targetUnitIndex).toBe("number");
      await clickV4TurnNavigatorItemByIndex(1);
      await waitForV4TimelineContaining("TN_ASSISTANT_2_EXCERPT", 15000);
      await waitForV4TurnNavigator(
        (state) => state.items[1]?.active === true,
        "Active highlight did not update after clicking the second navigator bar",
        15000,
      );
      const scrolled = await getV4TimelineScrollState();
      expect(scrolled.following).toBe("false");

      // TN01 rules display by pane width and no longer relies on the old composer side reserved space.
      await setCurrentElectronRendererContentSize(820);
      const narrowPane = await waitForV4TurnNavigator(
        (state) => state.paneWidthPx < 864 && (!state.exists || !state.visible),
        "Navigator did not hide after the primary pane narrowed",
        15000,
      );
      expect(narrowPane.paneWidthPx).toBeLessThan(864);

      await setCurrentElectronRendererContentSize(1280);
      const restoredPane = await waitForV4TurnNavigator(
        (state) => state.visible && state.itemCount === 4 && state.paneWidthPx >= 864,
        "Navigator did not return after the primary pane width was restored",
        15000,
      );
      expect(restoredPane.paneWidthPx).toBeGreaterThanOrEqual(864);
      // After the narrow window is restored, the clear session pane is still used as the coordinate reference, and does not rely on the DOM parent-child hierarchy of nav.
      expect(
        await browser.execute(() => {
          const pane = document.querySelector<HTMLElement>(
            '[data-testid="v4-session-pane-workspace-main"]',
          )!;
          const nav = pane.querySelector<HTMLElement>('[data-testid="v4-turn-navigator"]')!;
          return Math.abs(
            nav.getBoundingClientRect().left - pane.getBoundingClientRect().left - 12,
          );
        }),
      ).toBeLessThanOrEqual(0.5);
    } finally {
      await restoreElectronRendererContentSize(originalContentSize);
    }
  });
});
