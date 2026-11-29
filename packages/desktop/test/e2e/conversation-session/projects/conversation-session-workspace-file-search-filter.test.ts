import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E, setV4ComposerText } from "#e2e/helpers/v4-conversation";

// E2E case for catalog SFF01 (Workspace File Search Default Filter).
// Verify the visibility bounds of the @file candidate default filter matrix on a real Electron Desktop:
//   - The hidden directory can be searched for future generations: .github/workflows/<marker>.yml appears
//   - Release the directory that is too wide: build/<marker>.txt appears
//   - .env.* Excluded by default: .env.<marker> does not appear
//   - node_modules is excluded by default: node_modules/<pkg>/<marker>.js does not appear
// The filtering authority is completely in the service layer (packages/services/src/file/workspaceFileMentionFilter.ts),
// The UI does not maintain the second blacklist; this spec only obtains the matrix visible to the end user and does not trigger the provider request.
const TEST_TIMEOUT_MS = 120000;
const TID_PROMPT_SUGGESTION_PANEL = "prompt-suggestion-panel";
const TID_PROMPT_SUGGESTION_OPTION = "prompt-suggestion-option";
const TID_PROMPT_SUGGESTION_STATUS = "prompt-suggestion-status";

const createdPaths: string[] = [];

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

describe("Session area Workspace file search default filter matrix E2E", () => {
  before(async function () {
    this.timeout(TEST_TIMEOUT_MS);

    await prepareV4ConversationE2E();
  });

  beforeEach(async function () {
    this.timeout(TEST_TIMEOUT_MS);

    // Reason: Global new drafts can inherit from other projects; the search fixture must be bound to its actual project.
    await startDraftFromProject(DEFAULT_WORKSPACE);
  });

  after(async () => {
    await Promise.all(
      createdPaths.map((targetPath) => rm(targetPath, { recursive: true, force: true })),
    );
    await browser.electron.restoreAllMocks();
  });

  it("@ files candidate default filtering: hidden directories are searchable for future generations, build is released, node_modules and .env are excluded", async function () {
    this.timeout(TEST_TIMEOUT_MS);

    // Unique marker prevents cross-talk across spec/history seeds.
    const runId = Date.now();
    const marker = `sff-e2e-${runId}`;
    const seed = {
      envFileName: `.env.${marker}`,
      hiddenWorkflowRelPath: join(".github", "workflows", `${marker}.yml`),
      buildFileRelPath: join("build", `${marker}.txt`),
      nodeModulesFileRelPath: join("node_modules", "sff-e2e-pkg", `${marker}.js`),
    };

    await seedWorkspaceFileFilterCandidates(seed);

    // Hidden directory descendants: .github/workflows/<marker>.yml must be searchable
    await setV4ComposerText(`@${marker}.yml`);
    const hiddenPanel = await waitForPanelSections(
      "@",
      ["files"],
      "@ file candidate panel did not open",
    );
    expect(optionSectionIds(hiddenPanel)).toEqual(["files"]);
    expect(optionTexts(hiddenPanel).join("\n")).toContain(`${marker}.yml`);

    // Open the directory that is too wide: build/<marker>.txt must be searchable
    await setV4ComposerText(`@${marker}.txt`);
    const buildPanel = await waitForPanelSections(
      "@",
      ["files"],
      "@ build file candidate panel did not open",
    );
    expect(optionTexts(buildPanel).join("\n")).toContain(`${marker}.txt`);

    // node_modules is excluded by default: node_modules/<pkg>/<marker>.js is not searchable
    // needle uses the package directory name sff-e2e-pkg (only exists under node_modules) to avoid naked markers from mismatching other candidates.
    await setV4ComposerText(`@${marker}.js`);
    await waitForPanelNoOptionContaining(
      "sff-e2e-pkg",
      "node_modules files must not appear as candidates",
    );

    // .env.* Excluded by default: .env.<marker> is not searchable
    await setV4ComposerText(`@${marker}`);
    await waitForPanelNoOptionContaining(
      `.env.${marker}`,
      ".env files must not appear as candidates",
    );
  });
});

async function seedWorkspaceFileFilterCandidates(seed: {
  envFileName: string;
  hiddenWorkflowRelPath: string;
  buildFileRelPath: string;
  nodeModulesFileRelPath: string;
}) {
  const envFilePath = join(DEFAULT_WORKSPACE, seed.envFileName);
  const hiddenWorkflowPath = join(DEFAULT_WORKSPACE, seed.hiddenWorkflowRelPath);
  const buildFilePath = join(DEFAULT_WORKSPACE, seed.buildFileRelPath);
  const nodeModulesFilePath = join(DEFAULT_WORKSPACE, seed.nodeModulesFileRelPath);

  await mkdir(join(DEFAULT_WORKSPACE, ".github", "workflows"), { recursive: true });
  await mkdir(join(DEFAULT_WORKSPACE, "build"), { recursive: true });
  await mkdir(join(DEFAULT_WORKSPACE, "node_modules", "sff-e2e-pkg"), {
    recursive: true,
  });

  // Put markers in the content to facilitate reuse if content assertions need to be made in the future. Currently, only file names are used as candidate assertions.
  await writeFile(envFilePath, `MARKER=${Date.now()}\n`, "utf-8");
  await writeFile(hiddenWorkflowPath, `name: ${Date.now()}\n`, "utf-8");
  await writeFile(buildFilePath, `sff e2e build marker ${Date.now()}\n`, "utf-8");
  await writeFile(nodeModulesFilePath, `export const sffMarker = ${Date.now()};\n`, "utf-8");

  createdPaths.push(envFilePath, hiddenWorkflowPath, buildFilePath, nodeModulesFilePath);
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

// Default exclusion assertion.
// Design basis: mentionSearch's buildVisibleMentionGroups will discard "non-loading + no item + no error" partitions,
// So when a query correctly hits 0 files, the files partition will disappear entirely (there will be no status line or option line).
// Therefore, judging that the exclusion is effective cannot rely on the "files partition appearing and not containing needle" - the absence of the partition itself is a signal that the exclusion is effective.
// Key premise: The first two positive assertions (.yml / .txt) of this spec have triggered listWorkspaceFiles and cached the index, and subsequent negative queries
// The result is almost instant; here we use "two consecutive frame snapshots are consistent" to determine stability, and then assert that any files candidate does not contain needle.
async function waitForPanelNoOptionContaining(needle: string, timeoutMsg: string) {
  let previous: PanelSnapshot | null = null;
  let stable: PanelSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      const snapshot = await getPanelSnapshot();
      // Use option + section signature comparison to ignore meaningless jitters such as selected/index.
      const signature = panelSignature(snapshot);
      const previousSignature = previous ? panelSignature(previous) : null;
      previous = snapshot;
      if (previousSignature !== null && previousSignature === signature) {
        stable = snapshot;
        return true;
      }
      return false;
    },
    {
      timeout: 10000,
      timeoutMsg: `${timeoutMsg} (candidate panel kept jittering; cannot determine a stable final state)`,
    },
  );
  const finalSnapshot = stable ?? previous ?? (await getPanelSnapshot());
  const finalTexts = finalSnapshot.options
    .filter((option) => option.sectionId === "files")
    .map((option) => option.text);
  if (finalTexts.some((text) => text.includes(needle))) {
    throw new Error(
      `${timeoutMsg} (needle="${needle}", actual files candidates: ${JSON.stringify(finalTexts)})`,
    );
  }
}

// Panel stable signature: status collection of files partition + files candidate text list.
// When the exclusion query hits 0 files, the files partition will be discarded by buildVisibleMentionGroups.
// At this time, the signature is a stable empty string; when the file is hit, the signature will not change after the candidate stabilizes.
function panelSignature(snapshot: PanelSnapshot): string {
  const filesStatuses = snapshot.statuses
    .filter((entry) => entry.sectionId === "files")
    .map((entry) => `${entry.status ?? "?"}:${entry.text}`)
    .join("|");
  const filesOptions = snapshot.options
    .filter((option) => option.sectionId === "files")
    .map((option) => option.text)
    .join("|");
  return `trigger=${snapshot.trigger ?? "?"};filesStatus=${filesStatuses};filesOptions=${filesOptions}`;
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
