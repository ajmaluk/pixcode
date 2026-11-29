import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";

const TEST_TIMEOUT_MS = 120000;
const TID_PROMPT_SUGGESTION_PANEL = "prompt-suggestion-panel";
const TID_PROMPT_SUGGESTION_OPTION = "prompt-suggestion-option";
const TID_PROMPT_SUGGESTION_STATUS = "prompt-suggestion-status";
const createdWorkspacePaths: string[] = [];

interface PanelOptionSnapshot {
  id: string | null;
  index: number;
  sectionId: string | null;
  selected: boolean;
  text: string;
}

interface PanelSnapshot {
  options: PanelOptionSnapshot[];
  statuses: Array<{ sectionId: string | null; status: string | null; text: string }>;
  trigger: string | null;
}

describe("Session Composer Prefix Prompt Routing E2E", () => {
  before(async function () {
    this.timeout(TEST_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    // The first frame follows the host language, which is English on mac runner; this spec asserts Chinese copywriting and the language must be fixed.
    await pinE2ELocale("zh-CN");
  });

  beforeEach(async function () {
    this.timeout(TEST_TIMEOUT_MS);

    // The files and candidate fixtures belong to the project; global new will switch to unclassified cwd, and the files here cannot be read.
    await startDraftFromProject(DEFAULT_WORKSPACE);
  });

  after(async () => {
    await Promise.all(
      createdWorkspacePaths.map((targetPath) => rm(targetPath, { recursive: true, force: true })),
    );
    await browser.electron.restoreAllMocks();
    // Reason for fix: task index sqlite is held by host/service life cycle, on Windows
    // Deleting the entire appData in spec-level after will hit the -shm file that is still open. global e2e
    // beforeSession will reset the isolation HOME, and the cleanup after Electron exits will be handled by the wdio life cycle.
  });

  it("@ aggregate plugin/file/session/whiteboard, / prompt command/skill/subagent, $ compatible panel is retained, and keyboard selection is written correctly mention", async function () {
    this.timeout(TEST_TIMEOUT_MS);

    const runId = Date.now();
    const seed = {
      commandName: `e2e-cmd-${runId}`,
      directoryName: `e2e-route-dir-${runId}`,
      fileName: `e2e-route-file-${runId}.ts`,
      skillName: `e2e-skill-${runId}`,
      subagentName: `e2e-agent-${runId}`,
      whiteboardName: `e2e-route-board-${runId}`,
    };

    // The directory is now held by the CLI runtime. The old test write renderer store will be overwritten by the real load;
    // Prepare files before cold start to ensure that the frozen directory of this round of prewarm contains these three types of candidates.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        await seedWorkspaceFileCandidates(seed);
        await seedPromptCatalogFiles(seed);
      },
    });
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await createWhiteboard(seed.whiteboardName);

    await setComposerText(`@${seed.fileName}`);
    const atFilePanel = await waitForPanelSections(
      "@",
      ["files"],
      "@ file candidate panel did not open",
    );
    expect(optionTexts(atFilePanel).join("\n")).toContain(seed.fileName);
    assertPanelExcludesSections(atFilePanel, ["commands", "subagents", "skills"]);
    await browser.keys("Enter");
    await waitForComposerMarkdownContaining(
      seed.fileName,
      "Enter on the @ file candidate did not write the file mention markdown",
    );

    await setComposerText(`@${seed.directoryName}`);
    const atDirectoryPanel = await waitForPanelSections(
      "@",
      ["files"],
      "@ folder candidate panel did not open",
    );
    expect(optionTexts(atDirectoryPanel).join("\n")).toContain(seed.directoryName);
    await browser.keys("Tab");
    await waitForComposerMarkdownContaining(
      `${seed.directoryName}/`,
      "Tab on the @ folder candidate did not write the directory mention markdown",
    );

    await setComposerText(`@${seed.whiteboardName}`);
    const atWhiteboardPanel = await waitForPanelSections(
      "@",
      ["whiteboards"],
      "@ canvas candidate panel did not open",
    );
    expect(optionTexts(atWhiteboardPanel).join("\n")).toContain(seed.whiteboardName);
    assertPanelExcludesSections(atWhiteboardPanel, ["commands", "subagents", "skills"]);

    // S01 semantics: `@` fixed by plugins → files → sessions → whiteboards route;
    // The current query only hits Plugin, and the existing canonical plugin:// markdown is still written after selection.
    // The official content-only plugin skill-creator is enabled by default as a deterministic candidate; select write canonical plugin:// markdown.
    await setComposerText("@skill-creator");
    const atPluginPanel = await waitForPanelSections(
      "@",
      ["plugins"],
      "@ plugin candidate panel did not open",
    );
    // The display name changes with the language; the selected canonical plugin logo is still accurately verified below.
    // The Chinese alternative below matches the zh-CN locale resource.
    expect(optionTexts(atPluginPanel).join("\n")).toMatch(/skill-creator|技能创建器/u);
    assertPanelExcludesSections(atPluginPanel, ["commands", "subagents", "skills"]);
    await browser.keys("Enter");
    await waitForComposerMarkdownContaining(
      "plugin://skill-creator@pixcode-plugins-official",
      "Enter on the @ plugin candidate did not write the canonical plugin mention markdown",
    );

    // After the candidate list is virtualized, the subagent of the empty query may not have been mounted to the DOM;
    // Hit three groups at the same time using the prefix common to the three disk fixtures, and still accurately verify the grouping order and exclusions.
    await setComposerText("/e2e-");
    const slashPanel = await waitForPanelSections(
      "/",
      ["commands", "skills", "subagents"],
      "/ candidate panel did not open",
    );
    assertPanelExcludesSections(slashPanel, ["files", "whiteboards"]);

    await setComposerText(`/${seed.commandName}`);
    // Reason for repair: Subagent’s keywords contain .md file paths, and the / panel performs character-by-character subsequence matching on keywords;
    // When the path contains both runId numbers and c/m/d characters, `/e2e-cmd-<runId>` will also bring out the subagent with the same runId.
    // (verify log: two groups of commands + subagents). This is the product's existing relaxed fuzzy matching, which is related to the length of the path.
    // What needs to be verified in this step is "the target candidate is selected and Enter is written correctly mention", so wait until the target candidate falls
    // Grouping is expected and selected, rather than asserting that the panel has only one group; group composition has been overridden by the `/e2e-` step above.
    await waitForSelectedOption(
      "/",
      "commands",
      `/${seed.commandName}`,
      "/ command candidate panel did not open or the target candidate was not selected",
    );
    await browser.keys("Enter");
    await waitForComposerMarkdown(
      `/${seed.commandName}`,
      "Enter on the / command candidate did not write the slash command mention markdown",
    );

    await setComposerText(`/${seed.skillName}`);
    await waitForSelectedOption(
      "/",
      "skills",
      `$${seed.skillName}`,
      "/ skill candidate panel did not open or the target candidate was not selected",
    );
    await browser.keys("Enter");
    await waitForComposerMarkdownContaining(
      `$${seed.skillName}`,
      "Enter on the / skill candidate did not write the skill mention markdown",
    );

    await setComposerText(`/${seed.subagentName}`);
    await waitForSelectedOption(
      "/",
      "subagents",
      seed.subagentName,
      "/ subagent candidate panel did not open or the target candidate was not selected",
    );
    await browser.keys("Tab");
    await waitForComposerMarkdown(
      `@${seed.subagentName}`,
      "Tab on the / subagent candidate did not write the subagent mention markdown",
    );

    await setComposerText(`$${seed.skillName}`);
    const skillPanel = await waitForPanelSections(
      "$",
      ["skills"],
      "$ skill candidate panel did not open",
    );
    expect(optionTexts(skillPanel).join("\n")).toContain(seed.skillName);
    assertPanelExcludesSections(skillPanel, ["files", "whiteboards", "commands", "subagents"]);
    await browser.keys("Enter");
    await waitForComposerMarkdownContaining(
      `$${seed.skillName}`,
      "Enter on the $ skill candidate did not write the skill mention markdown",
    );
  });
});

async function seedWorkspaceFileCandidates(seed: { directoryName: string; fileName: string }) {
  const directoryPath = join(DEFAULT_WORKSPACE, seed.directoryName);
  const filePath = join(DEFAULT_WORKSPACE, seed.fileName);
  await mkdir(directoryPath, { recursive: true });
  await writeFile(filePath, "export const e2eComposerPrefixRouting = true;\n", "utf-8");
  createdWorkspacePaths.push(directoryPath, filePath);
}

async function seedPromptCatalogFiles(seed: {
  commandName: string;
  skillName: string;
  subagentName: string;
}) {
  const files: Array<[string, string]> = [
    [
      join(DEFAULT_WORKSPACE, ".pixcode", "commands", `${seed.commandName}.md`),
      `---\ndescription: E2E prefix command\nargument-hint: [topic]\n---\nPrefix fixture $ARGUMENTS.\n`,
    ],
    [
      join(DEFAULT_WORKSPACE, ".pixcode", "skills", seed.skillName, "SKILL.md"),
      `---\nname: ${seed.skillName}\ndescription: E2E prefix skill\n---\nUse only for prefix routing.\n`,
    ],
    [
      join(DEFAULT_WORKSPACE, ".pixcode", "agents", `${seed.subagentName}.md`),
      `---\nname: ${seed.subagentName}\ndescription: E2E prefix subagent\ntools: Read\n---\nUse only for prefix routing.\n`,
    ],
  ];
  for (const [file, body] of files) {
    await mkdir(join(file, ".."), { recursive: true });
    await writeFile(file, body, "utf8");
    createdWorkspacePaths.push(file);
  }
}

async function createWhiteboard(name: string) {
  await browser.execute(
    (workspacePath, boardName) => {
      const store = (
        window as unknown as {
          __whiteboardStoreE2E: {
            getState(): {
              createBoard(params: { defaultNamePrefix: string; workspacePath: string }): {
                id: string;
              };
              renameBoard(params: { boardId: string; name: string; workspacePath: string }): void;
            };
          };
        }
      ).__whiteboardStoreE2E;
      const board = store
        .getState()
        .createBoard({ workspacePath, defaultNamePrefix: "E2E route board" });
      store.getState().renameBoard({ workspacePath, boardId: board.id, name: boardName });
    },
    DEFAULT_WORKSPACE,
    name,
  );
}

async function setComposerText(text: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (inputTestId, nextText) => {
          const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`) as
            | (HTMLElement & {
                __pixcodeLexicalInputE2E?: {
                  focus: () => void;
                  setText: (value: string) => void;
                };
              })
            | null;
          const bridge = input?.__pixcodeLexicalInputE2E;
          if (!bridge) {
            return false;
          }
          bridge.setText(nextText);
          bridge.focus();
          return true;
        },
        TID_V4_COMPOSER_INPUT,
        text,
      ),
    {
      timeout: 10000,
      timeoutMsg: `composer prefix routing: input E2E bridge is not ready; cannot type ${text}`,
    },
  );
}

async function waitForPanelSections(
  trigger: string,
  expectedSectionIds: string[],
  timeoutMsg: string,
) {
  let latest: PanelSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      latest = await getPanelSnapshot();
      // Reason for fix: Lexical text updates and suggestion filtering on CI runner are completed across frames.
      // Just waiting for trigger/options will read the full panel of the previous frame, causing misjudgment of query-specific assertions.
      return (
        latest.trigger === trigger &&
        latest.options.length > 0 &&
        arraysEqual(optionSectionIds(latest), expectedSectionIds)
      );
    },
    {
      timeout: 15000,
      timeoutMsg,
    },
  );
  return latest ?? getPanelSnapshot();
}

/** Wait until the target candidate appears in the specified group and is selected (Enter/Tab will act on it). */
async function waitForSelectedOption(
  trigger: string,
  sectionId: string,
  textIncludes: string,
  timeoutMsg: string,
) {
  await browser.waitUntil(
    async () => {
      const snapshot = await getPanelSnapshot();
      return (
        snapshot.trigger === trigger &&
        snapshot.options.some(
          (option) =>
            option.sectionId === sectionId && option.selected && option.text.includes(textIncludes),
        )
      );
    },
    { timeout: 15000, timeoutMsg },
  );
}

function arraysEqual(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function getPanelSnapshot(): Promise<PanelSnapshot> {
  return browser.execute(
    (panelTestId, optionPrefix, statusPrefix) => {
      const panel = document.querySelector<HTMLElement>(`[data-testid="${panelTestId}"]`);
      const options = Array.from(
        panel?.querySelectorAll<HTMLElement>(`[data-testid^="${optionPrefix}-"]`) ?? [],
      ).map((element) => ({
        id: element.getAttribute("data-option-id"),
        index: Number(element.getAttribute("data-option-index") ?? "0"),
        sectionId: element.getAttribute("data-section-id"),
        selected: element.getAttribute("data-selected") === "true",
        text: (element.innerText || element.textContent || "").replace(/\u00a0/g, " ").trim(),
      }));
      const statuses = Array.from(
        panel?.querySelectorAll<HTMLElement>(`[data-testid^="${statusPrefix}-"]`) ?? [],
      ).map((element) => ({
        sectionId: element.getAttribute("data-section-id"),
        status: element.getAttribute("data-status"),
        text: (element.innerText || element.textContent || "").replace(/\u00a0/g, " ").trim(),
      }));
      return {
        options,
        statuses,
        trigger: panel?.getAttribute("data-trigger") ?? null,
      };
    },
    TID_PROMPT_SUGGESTION_PANEL,
    TID_PROMPT_SUGGESTION_OPTION,
    TID_PROMPT_SUGGESTION_STATUS,
  );
}

function optionSectionIds(snapshot: PanelSnapshot) {
  return [
    ...new Set(
      snapshot.options
        .map((item) => item.sectionId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
}

function optionTexts(snapshot: PanelSnapshot) {
  return snapshot.options.map((option) => option.text);
}

function assertPanelExcludesSections(snapshot: PanelSnapshot, excludedSectionIds: string[]) {
  const actualSectionIds = optionSectionIds(snapshot);
  for (const excluded of excludedSectionIds) {
    expect(actualSectionIds).not.toContain(excluded);
  }
}

async function waitForComposerMarkdown(expected: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await getComposerMarkdown()).trim() === expected, {
    timeout: 10000,
    timeoutMsg,
  });
}

async function waitForComposerMarkdownContaining(expected: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await getComposerMarkdown()).includes(expected), {
    timeout: 10000,
    timeoutMsg,
  });
}

function getComposerMarkdown(): Promise<string> {
  return browser.execute((inputTestId) => {
    const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`) as
      | (HTMLElement & {
          __pixcodeLexicalInputE2E?: { getText: () => string };
        })
      | null;
    return input?.__pixcodeLexicalInputE2E?.getText() ?? "";
  }, TID_V4_COMPOSER_INPUT);
}
