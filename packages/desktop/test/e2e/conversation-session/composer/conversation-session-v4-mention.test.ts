import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
// S01 / S05 / S08 access control: composer aggregation entry, compatible triggers and Session Skill catalog life cycle.
// Evidence layer L3:
// 1) The first round of fixed replies creates a session (write sessions-index);
// 2) New draft → `@` and `#` can both find the same sessions-index candidate;
// 3) After selecting both entries, write the original `#session-id` canonical mention;
// 4) `$` / `¥` / `￥` Continue to open the Skills panel and write the original Skill mention;
// 5) `+` menu display @ / / / $ prompt at the bottom, manually enter $ to open skill candidates;
// 6) After the Session is initialized, SKILL.md is added manually, the old Session directory is frozen, and the new task is rediscovered.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  clearAppData,
  getE2EAppDataPaths,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import { TID_CHAT_ATTACHMENT_BUTTON, TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import {
  clickV4SlashOption,
  getV4ComposerText,
  getV4SlashOptionIds,
  hasV4SlashPanel,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4MentionOptionPrefix,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const SESSION_SKILL_NAME = "e2e-session-skill-catalog";
const SESSION_SKILL_DIRECTORY = join(
  getE2EAppDataPaths().workspace,
  ".pixcode",
  "skills",
  SESSION_SKILL_NAME,
);
const SESSION_SKILL_PATH = join(SESSION_SKILL_DIRECTORY, "SKILL.md");

function isSessionSkillOption(optionId: string) {
  return optionId.startsWith("skill:") && optionId.includes(SESSION_SKILL_NAME);
}

async function waitForSessionSkillAbsent(trigger: "/" | "$") {
  let snapshot: { hasTarget: boolean; status: string | null } | undefined;
  let stableEmptyPolls = 0;
  await browser.waitUntil(
    async () => {
      if (!(await hasV4SlashPanel())) {
        stableEmptyPolls = 0;
        return false;
      }
      snapshot = await browser.execute((skillName) => {
        const optionIds = Array.from(
          document.querySelectorAll<HTMLElement>("[data-option-id]"),
        ).map((element) => element.dataset.optionId ?? "");
        const status = document
          .querySelector<HTMLElement>('[data-section-id="skills"][data-status]')
          ?.getAttribute("data-status");
        return {
          hasTarget: optionIds.some(
            (optionId) => optionId.startsWith("skill:") && optionId.includes(skillName),
          ),
          status: status ?? null,
        };
      }, SESSION_SKILL_NAME);
      if (snapshot.hasTarget || snapshot.status === "empty" || snapshot.status === "error") {
        return true;
      }
      if (snapshot.status === "loading") {
        stableEmptyPolls = 0;
        return false;
      }
      // The single group panel of `$` will directly omit the Skills row when the filter result is empty, so there is no explicit empty state.
      // Continuously observe that the panel exists, there is no loading, and there are no target candidates to avoid misjudgment of the incomplete first frame as the final empty result.
      stableEmptyPolls += 1;
      return stableEmptyPolls >= 3;
    },
    {
      timeout: 15000,
      timeoutMsg: `${trigger} did not finish the old Session Skill catalog query`,
    },
  );
  expect(snapshot?.status).not.toBe("error");
  expect(snapshot?.hasTarget).toBe(false);
}

async function waitForSessionSkillPresent(trigger: "/" | "$") {
  let optionId: string | undefined;
  await browser.waitUntil(
    async () => {
      optionId = (await getV4SlashOptionIds()).find(isSessionSkillOption);
      return Boolean(optionId);
    },
    {
      timeout: 15000,
      timeoutMsg: `${trigger} did not show the Skill rediscovered for the new task: ${SESSION_SKILL_NAME}`,
    },
  );
  return optionId as string;
}

describe("S01 / S05 / S08: composer candidate entry and Session Skill catalog", () => {
  before(async () => {
    await rm(SESSION_SKILL_DIRECTORY, { recursive: true, force: true });
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(SESSION_SKILL_DIRECTORY, { recursive: true, force: true });
    await clearAppData();
  });

  it("@ shares sessions-index with #, + menu highlights @, / and $", async () => {
    await prepareV4ConversationE2E();

    // 1) Create a session (for @ / # directories to hit together)
    await sendV4Prompt("E2E_V4_MENTION_SEED establish a session that can be mentioned");
    await waitForV4TimelineContaining("V4_MENTION_SEED_OK", 45000);
    const seedPane = await waitForV4Pane(
      (s) => !s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not return to idle and bind a session",
      45000,
    );
    const seedSessionId = seedPane.sessionId;
    if (!seedSessionId || seedSessionId === "draft") {
      throw new Error(`Could not obtain a referenceable seed session: ${JSON.stringify(seedPane)}`);
    }

    // 2) New draft → Clean input box
    // Global New will assign a virtual directory; Hooks, Skills, and Session Candidates must continue to use the fixture's owning project.
    await openWorkspaceDraftFromSidebar(getE2EAppDataPaths().workspace);

    // 3) `@` aggregation entry loads sessions-index, and still writes # canonical mention.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "@E2E_V4_MENTION_SEED", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
    const atSessionOptionId = await waitForV4MentionOptionPrefix("session:");
    expect(atSessionOptionId.startsWith("session:")).toBe(true);
    expect(await clickV4SlashOption(atSessionOptionId)).toBe(true);
    await browser.waitUntil(
      async () => ((await getV4ComposerText()) ?? "").includes(`#${seedSessionId}`),
      {
        timeout: 15000,
        timeoutMsg: "@ session candidate did not write the original #session-id canonical mention",
      },
    );
    await browser.waitUntil(async () => !(await hasV4SlashPanel()), {
      timeout: 15000,
      timeoutMsg: "Panel did not close after selecting the @ session candidate",
    });

    // 4) Compatible `#` panels continue to work and use the same sessions-index authority as @.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "#E2E_V4_MENTION_SEED", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
    const hashSessionOptionId = await waitForV4MentionOptionPrefix("session:");
    expect(hashSessionOptionId).toBe(atSessionOptionId);
    expect(await clickV4SlashOption(hashSessionOptionId)).toBe(true);
    await browser.waitUntil(
      async () => ((await getV4ComposerText()) ?? "").includes(`#${seedSessionId}`),
      {
        timeout: 15000,
        timeoutMsg: "# session candidate did not write the original #session-id canonical mention",
      },
    );
    await browser.waitUntil(async () => !(await hasV4SlashPanel()), {
      timeout: 15000,
      timeoutMsg: "Panel did not close after selecting the # session candidate",
    });

    // 5) The old Skills trigger (with both Yen keyboard aliases) continues to open the same candidate panel.
    let expectedSkillOptionId: string | undefined;
    let expectedSkillMarkdown: string | undefined;
    for (const skillTrigger of ["$", "¥", "￥"] as const) {
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, skillTrigger, {
        timeout: 15000,
        timeoutMsg: `Could not type the Skills-compatible trigger ${skillTrigger}`,
      });
      const skillOptionId = await waitForV4MentionOptionPrefix("skill:");
      expect(skillOptionId.startsWith("skill:")).toBe(true);
      if (expectedSkillOptionId) {
        expect(skillOptionId).toBe(expectedSkillOptionId);
      } else {
        expectedSkillOptionId = skillOptionId;
      }
      expect(await clickV4SlashOption(skillOptionId)).toBe(true);
      let selectedSkillMarkdown: string | undefined;
      await browser.waitUntil(
        async () => {
          selectedSkillMarkdown = (await getV4ComposerText()) ?? undefined;
          return Boolean(
            selectedSkillMarkdown?.startsWith("[$") && selectedSkillMarkdown.includes("SKILL.md)"),
          );
        },
        {
          timeout: 15000,
          timeoutMsg: `${skillTrigger} candidate did not write the original Skill canonical mention`,
        },
      );
      if (expectedSkillMarkdown) {
        expect(selectedSkillMarkdown).toBe(expectedSkillMarkdown);
      } else {
        expectedSkillMarkdown = selectedSkillMarkdown;
      }
      await browser.waitUntil(async () => !(await hasV4SlashPanel()), {
        timeout: 15000,
        timeoutMsg: `Panel did not close after selecting the ${skillTrigger} Skill candidate`,
      });
    }

    // 6) + The menu introduces quick input with a bottom tip; the tip is no longer a clickable menu item.
    // Place it after the mention assertion to prevent the Radix menu's closing focus from competing with the Lexical input.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "Could not clear the input before verifying the action menu",
    });
    const actionMenuButton = await $(`[data-testid="${TID_CHAT_ATTACHMENT_BUTTON}"]`);
    await actionMenuButton.waitForDisplayed({ timeout: 15000 });
    await actionMenuButton.click();
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const triggers = Array.from(
            document.querySelectorAll<HTMLElement>('[data-trigger="+"] code'),
          ).map((element) => element.textContent);
          return JSON.stringify(triggers) === JSON.stringify(["@", "/", "$"]);
        }),
      {
        timeout: 15000,
        timeoutMsg: "+ menu did not show the @, /, and $ hints in order",
      },
    );
    await browser.keys("Escape");
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "$", { timeout: 15000 });
    expect((await waitForV4MentionOptionPrefix("skill:")).startsWith("skill:")).toBe(true);
    await browser.keys("Escape");

    // Clear the draft to avoid old mentions interfering with S08's unique name filtering.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });

    // 7) First return to the initialized S1, and then manually add Skill from the file system.
    // Root cause of the bug: The old Composer used to reuse the UI snapshot when the workspace was mounted for a long time, resulting in new tasks not being able to see file changes;
    // The correct boundary fixed here is that old resident Sessions are not hot updated, while new runtimes created by new tasks are rediscovered.
    await selectV4TaskById(seedSessionId);
    await mkdir(SESSION_SKILL_DIRECTORY, { recursive: true });
    await writeFile(
      SESSION_SKILL_PATH,
      [
        "---",
        `name: ${SESSION_SKILL_NAME}`,
        "description: E2E fixture for the Session Skill catalog lifecycle.",
        "---",
        "",
        "# Session Skill Catalog E2E",
      ].join("\n"),
      "utf-8",
    );

    // 8) S1 still reads the runtime catalog that was frozen when the context was initialized for the first time, and neither / nor $ can see the new Skill.
    for (const trigger of ["/", "$"] as const) {
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, `${trigger}${SESSION_SKILL_NAME}`, {
        timeout: 15000,
        timeoutMsg: `Could not type the Skill trigger ${trigger} in the old Session`,
      });
      await waitForSessionSkillAbsent(trigger);
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
        timeout: 15000,
        timeoutMsg: `Composer was not cleared after the old Session ${trigger} assertion`,
      });
    }

    // 9) Create a new task to create a new prewarm/runtime; the same real SKILL.md must enter / and $ candidates at the same time.
    // Global New will assign a virtual directory; Hooks, Skills, and Session Candidates must continue to use the fixture's owning project.
    await openWorkspaceDraftFromSidebar(getE2EAppDataPaths().workspace);
    let slashSkillOptionId: string | undefined;
    for (const trigger of ["/", "$"] as const) {
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, `${trigger}${SESSION_SKILL_NAME}`, {
        timeout: 15000,
        timeoutMsg: `Could not type the Skill trigger ${trigger} in the new task`,
      });
      const optionId = await waitForSessionSkillPresent(trigger);
      if (slashSkillOptionId) {
        expect(optionId).toBe(slashSkillOptionId);
      } else {
        slashSkillOptionId = optionId;
      }
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
        timeout: 15000,
        timeoutMsg: `Composer was not cleared after the new task ${trigger} assertion`,
      });
    }
  });
});
