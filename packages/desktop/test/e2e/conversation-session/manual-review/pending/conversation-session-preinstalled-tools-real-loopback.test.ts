import { cp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type {
  PreinstalledToolResource,
  PreinstalledToolsState,
} from "@pixcode/shared/preinstalled-tools";
import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
} from "#e2e/helpers/conversation-session-network";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { resolveE2ERuntimePath, resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { preinstalledEntryPath } from "#e2e/helpers/preinstalled-tools-fixture";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE = "conversation-session-preinstalled-tools-real-loopback";
const tools = ["python", "qpdf", "pandoc", "poppler", "libreoffice"];
const card = (id: string) => `[data-tool-id="${id}"]`;
const fixture = () => process.env.PIXCODE_E2E_PREINSTALL_FIXTURE_URL!;
const state = () =>
  browser.execute(async () =>
    (
      window as typeof window & {
        pixcode: { getPreinstalledToolsState(): Promise<PreinstalledToolsState> };
      }
    ).pixcode.getPreinstalledToolsState(),
  );
const http = async () =>
  (await fetch(`${fixture()}/status`)).json() as Promise<{
    requests: number;
    completed: number;
    maxActive: number;
    events: Array<{ event: string; toolId: string; resourceId: string }>;
    tools: Record<string, { requests: number }>;
  }>;
async function openDialog() {
  await $('[data-testid="workspace-help-menu-trigger"]').click();
  await $('[data-testid="workspace-help-menu-preinstalled-tools"]').click();
  await $('[data-testid="preinstalled-tools-dialog"]').waitForDisplayed();
}
async function waitStatus(id: string, expected: string) {
  let failure: string | undefined;
  await browser.waitUntil(
    async () => {
      // Polling only returns a brief status of the tool to avoid repeated log writing of complete snapshots of the five tools, affecting the acceptance of real resources.
      const current = await browser.execute(async (toolId: string) => {
        const snapshot = await (
          window as typeof window & {
            pixcode: { getPreinstalledToolsState(): Promise<PreinstalledToolsState> };
          }
        ).pixcode.getPreinstalledToolsState();
        const tool = snapshot.tools.find((item) => item.toolId === toolId)!;
        return { status: tool.status, phase: tool.phase, errorKind: tool.error };
      }, id);
      if (current.status === "failed") {
        failure = JSON.stringify(current);
        return true;
      }
      return current.status === expected;
    },
    // The upper limit for a single tool from download to ready. Windows Defender will scan the unpacked and written files one by one, real Python resources
    // Unpacking on Windows takes about 2.4 to 2.7 minutes. The original 180 seconds has no margin, so it times out; it is relaxed to 300 seconds.
    { timeout: 300000, interval: 500, timeoutMsg: `${id} did not reach ${expected}` },
  );
  // waitUntil will swallow conditional exceptions and continue polling; failure status must be reported immediately outside of the condition.
  if (failure) throw new Error(`${id} preparation failed: ${failure}`);
}
async function absent(path: string) {
  await expect(stat(path)).rejects.toHaveProperty("code", "ENOENT");
}
/**
 * The Agent's Bash on Windows is Git Bash; the bare bash may be WSL, and locate the same installation by the location of git.exe.
 * Reason for fix: The probe needs to observe the actual command parsing order of the Agent session. Git's bin\bash.exe is a wrapper that will
 * /ucrt64/bin and /usr/bin are put at the front of PATH, so the pdftotext that comes with Git takes precedence over the pre-installed entry;
 * Use usr\bin\bash.exe without rewriting PATH, and use the order in which <bin> is placed first in the Agent session.
 */
async function resolveAgentBash(): Promise<string> {
  if (process.platform !== "win32") return "/bin/bash";
  const { stdout } = await promisify(execFile)("where.exe", ["git"], { windowsHide: true });
  const git = stdout.split(/\r?\n/).find((line) => line.toLowerCase().endsWith("\\cmd\\git.exe"));
  if (!git) throw new Error("Git for Windows was not found");
  const candidate = join(dirname(dirname(git)), "usr", "bin", "bash.exe");
  await stat(candidate);
  return candidate;
}

describe("Five real pre-installed tools loopback (to be reviewed)", () => {
  after(async () => {
    try {
      await cp(
        resolveE2ERuntimePath(CASE),
        `${process.env.PIXCODE_E2E_ARTIFACT_DIR}/real-document-results`,
        { recursive: true },
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  });
  it("PT-01/13/14/17/18: Original session, four plug-ins, switch, upgrade, delete and document results", async function () {
    // Consistent with the WDIO outer budget: Windows measured 14 minutes and 11 seconds, leaving less than 1 minute of the original 15 minutes.
    this.timeout(1500000);
    // The platform and resourceId are based on the real .artifact.json and are not hard-coded according to the development machine.
    const artifactPaths = JSON.parse(
      await readFile(process.env.PIXCODE_E2E_PREINSTALL_ARTIFACTS!, "utf8"),
    ) as string[];
    const readResource = async (path: string) =>
      (JSON.parse(await readFile(path, "utf8")) as { resource: PreinstalledToolResource }).resource;
    const resources = await Promise.all(artifactPaths.map(readResource));
    const upgradeResource = await readResource(
      process.env.PIXCODE_E2E_PREINSTALL_UPGRADE_ARTIFACT!,
    );
    for (const resource of [...resources, upgradeResource])
      if (
        !resource.platforms.some(
          (item) => item.platform === process.platform && item.arch === process.arch,
        )
      )
        throw new Error(
          `${resource.resourceId} is not applicable to ${process.platform}-${process.arch}`,
        );
    const qpdfResourceIds = {
      before: resources.find((resource) => resource.toolId === "qpdf")!.resourceId,
      after: upgradeResource.resourceId,
    };
    const python = process.env.PIXCODE_E2E_DOCUMENT_PYTHON;
    const samples = process.env.PIXCODE_E2E_DOCUMENT_SAMPLES;
    const systemApplication = process.env.PIXCODE_E2E_LIBREOFFICE_SYSTEM_APP;
    const defaultProfile = process.env.PIXCODE_E2E_LIBREOFFICE_DEFAULT_PROFILE;
    if (!python || !samples || !systemApplication || !defaultProfile)
      throw new Error(
        "Provisioning Python, real samples, system LibreOffice, and default config paths must be provided",
      );
    const sourcePackageVersion = JSON.parse(
      await readFile(new URL("../../../../../../../package.json", import.meta.url), "utf8"),
    ).version as string;
    await prepareV4ConversationE2E();
    await switchV4Mode("yolo");
    const directory = resolveE2ERuntimePath(CASE);
    const root = join(resolveE2EStorageRoot(), "preinstalled-tools", "development");
    await mkdir(directory, { recursive: true });
    await cp(
      new URL(`../../../fixtures/fs/conversation-session/${CASE}/`, import.meta.url),
      directory,
      { recursive: true },
    );
    // The non-ASCII directory and document names below are functional loopback fixture data.
    await mkdir(join(directory, "中文 空格"), { recursive: true });
    for (const name of ["中文 字体验收.docx", "中文 字体验收.pptx", "legacy/中文 字体验收.doc"]) {
      await mkdir(join(directory, "中文 空格", name, ".."), { recursive: true });
      await cp(join(samples, name), join(directory, "中文 空格", name));
    }
    const helper = new URL(
      "../../../../../../../apps/pixcode-cli/packages/documents-plugin/scripts/pixcode_libreoffice.py",
      import.meta.url,
    );
    await writeFile(
      join(directory, "config.json"),
      JSON.stringify({
        python,
        systemApplication,
        defaultProfile,
        storageRoot: resolveE2EStorageRoot(),
        root,
        bash: await resolveAgentBash(),
        qpdfResourceIds,
        helperSha256: createHash("sha256")
          .update(await readFile(helper))
          .digest("hex"),
      }),
    );
    let sessionId: string | null = null;
    const observations: Record<string, unknown> = {};
    const observe = async (phase: string, timeout = 240000) => {
      const marker = `E2E_PT_REAL_${phase.toUpperCase().replaceAll("-", "_")}`;
      await sendV4Prompt(`${marker}: Run the exact real preinstalled tools acceptance phase.`);
      await waitForV4AssistantMessageContaining(`${marker}_DONE`, timeout);
      await waitForV4ConversationState(
        (value) => value.state === "idle",
        `${phase} did not finish`,
      );
      const result = await getLatestUpstreamToolResultByToolCallId(
        `toolu_pt_real_${phase.replaceAll("-", "_")}`,
      );
      expect(result?.isError).toBe(false);
      const current = (await getV4PaneSnapshot()).sessionId;
      expect(current).not.toBeNull();
      if (sessionId) expect(current).toBe(sessionId);
      sessionId = current;
      const receipt = JSON.parse(await readFile(join(directory, `${phase}.json`), "utf8"));
      observations[phase] = receipt;
      return receipt;
    };
    await waitStatus("python", "preparing");
    expect((await state()).tools.find((tool) => tool.toolId === "python")?.phase).toBe(
      "downloading",
    );
    const before = await observe("before");
    expect(before.systemCheck.source).toBe("system");
    expect(before.snapshots.length).toBeGreaterThan(0);
    const requestsBefore = await countUpstreamRequests({
      includes: ["E2E_PT_REAL"],
      excludes: ["Generate a concise title"],
    });
    await fetch(`${fixture()}/release`);
    for (const tool of tools) await waitStatus(tool, "ready");
    expect(
      await countUpstreamRequests({
        includes: ["E2E_PT_REAL"],
        excludes: ["Generate a concise title"],
      }),
    ).toBe(requestsBefore);
    const downloads = await http();
    expect(
      downloads.events.filter((event) => event.event === "requested").map((event) => event.toolId),
    ).toEqual(tools);
    expect(downloads.maxActive).toBe(1);
    expect(downloads.completed).toBe(5);
    await openDialog();
    // The same reason as tracer: concurrent reading of element attributes on Windows will encounter chromedriver rejecting new connections and executing once instead.
    expect(
      await browser.execute(() =>
        Array.from(document.querySelectorAll("[data-tool-id]"), (element) =>
          element.getAttribute("data-tool-id"),
        ),
      ),
    ).toEqual(tools);
    await browser.saveScreenshot(`${process.env.PIXCODE_E2E_ARTIFACT_DIR}/five-tools-ready.png`);
    await $('[data-testid="preinstalled-tools-auto-install"]').click();
    await browser.waitUntil(async () => !(await state()).autoInstallEnabled);
    await browser.keys("Escape");
    const main = await observe("main", 360000);
    expect(main.plugins).toEqual(["documents", "pdf", "spreadsheets", "presentations"]);
    expect(main.formulas).toEqual({ C1: 5, D1: "#DIV/0!" });
    // On Windows, pdf2image resolves to the entry with extension in the entry directory; the probe has checked the directory according to the actual PATH result.
    expect(main.pdf2imageEntry.toLowerCase()).toContain(
      join(root, "bin", "pdftoppm").toLowerCase(),
    );
    const records = Object.fromEntries(
      await Promise.all(
        tools.map(async (tool) => [
          tool,
          JSON.parse(await readFile(join(root, "tools", tool, "installation.json"), "utf8")),
        ]),
      ),
    );
    for (const tool of tools) {
      await openDialog();
      const toggle = $(`${card(tool)} [data-testid="preinstalled-tools-agent-enabled"]`);
      await toggle.scrollIntoView();
      await toggle.click();
      await browser.waitUntil(
        async () => !(await state()).tools.find((item) => item.toolId === tool)?.agentEnabled,
      );
      await browser.keys("Escape");
      await observe(`${tool}-off`);
      for (const id of tools)
        expect(
          JSON.parse(await readFile(join(root, "tools", id, "installation.json"), "utf8")),
        ).toEqual(records[id]);
      await openDialog();
      await $(`${card(tool)} [data-testid="preinstalled-tools-agent-enabled"]`).scrollIntoView();
      await $(`${card(tool)} [data-testid="preinstalled-tools-agent-enabled"]`).click();
      await browser.waitUntil(
        async () => !!(await state()).tools.find((item) => item.toolId === tool)?.agentEnabled,
      );
      await browser.keys("Escape");
      await observe(`${tool}-on`);
    }
    expect((await http()).requests).toBe(5);
    await observe("fallbacks", 180000);
    const finish = await observe("finish");
    expect(finish.pythonBaseUnchanged).toBe(true);
    expect(finish.defaultProfileUnchanged).toBe(true);
    expect(finish.signatures).toBe(
      process.platform === "darwin" ? "valid-before-and-after" : "not-applicable",
    );
    const originalSessionId = sessionId;
    await writeFile(
      join(directory, "initial-session-evidence.json"),
      JSON.stringify({ sessionId, observations, downloads: await http() }, null, 2),
    );
    // Main reuses the initial catalog when the worker restarts; the new version of the catalog is only loaded when the app is actually restarted.
    await fetch(`${fixture()}/upgrade`);
    const previousAppPid = await browser.electron.execute(() => process.pid);
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await prepareV4ConversationE2E();
    await switchV4Mode("yolo");
    const upgradedAppPid = await browser.electron.execute(() => process.pid);
    expect(upgradedAppPid).not.toBe(previousAppPid);
    sessionId = null;
    await waitStatus("qpdf", "not-installed");
    expect((await http()).requests).toBe(5);
    await openDialog();
    await $(`${card("qpdf")} [data-testid="preinstalled-tools-update"]`).click();
    await waitStatus("qpdf", "preparing");
    await browser.keys("Escape");
    await observe("upgrade-before");
    await fetch(`${fixture()}/release/${qpdfResourceIds.after}`);
    await waitStatus("qpdf", "ready");
    await observe("upgrade-after");
    await expect(stat(records.qpdf.installationDir)).resolves.toBeDefined();
    for (const id of tools.filter((tool) => tool !== "qpdf")) {
      expect((await http()).tools[id]!.requests).toBe(1);
      expect(
        JSON.parse(await readFile(join(root, "tools", id, "installation.json"), "utf8")),
      ).toEqual(records[id]);
    }
    await writeFile(
      join(directory, "session-evidence.json"),
      JSON.stringify(
        {
          originalSessionId,
          upgradeSessionId: sessionId,
          appReload: { previousAppPid, upgradedAppPid },
          observations,
          downloads: await http(),
          requestsBefore,
          sourcePackageVersion,
          // The getVersion of default-App may be the Electron package version and cannot pretend to be the product version of this warehouse.
          electronReportedAppVersion: await browser.electron.execute((electron) =>
            electron.app.getVersion(),
          ),
          electronVersion: await browser.electron.execute(() => process.versions.electron),
          platform: process.platform,
          arch: process.arch,
        },
        null,
        2,
      ),
    );
    // The old version will not be recycled until the actual app is started; first end the original session for acceptance, and then restart through the exit barrier.
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await prepareV4ConversationE2E();
    for (const tool of tools) await waitStatus(tool, "ready");
    await absent(records.qpdf.installationDir);
    await openDialog();
    const remainingRecords = Object.fromEntries(
      await Promise.all(
        tools.map(async (tool) => [
          tool,
          JSON.parse(await readFile(join(root, "tools", tool, "installation.json"), "utf8")),
        ]),
      ),
    );
    for (const tool of tools) {
      const recordPath = join(root, "tools", tool, "installation.json");
      const installed = JSON.parse(await readFile(recordPath, "utf8"));
      await $(`${card(tool)} [data-testid="preinstalled-tools-delete"]`).scrollIntoView();
      await $(`${card(tool)} [data-testid="preinstalled-tools-delete"]`).click();
      await $('[data-testid="preinstalled-tools-delete-confirm"]').waitForDisplayed();
      if (tool === "python")
        expect(await $('[data-testid="preinstalled-tools-delete-confirm"]').getText()).toContain(
          "Agent 额外安装的 Python 包也会删除",
        );
      await $('[data-testid="preinstalled-tools-delete-confirm-accept"]').click();
      await waitStatus(tool, "not-installed");
      await browser.waitUntil(
        async () => $(`${card(tool)} [data-testid="preinstalled-tools-download"]`).isEnabled(),
        { timeout: 30000 },
      );
      await absent(recordPath);
      await absent(installed.installationDir);
      expect(await readdir(join(root, "tools", tool, "versions"))).toEqual([]);
      expect((await state()).tools.find((item) => item.toolId === tool)?.agentEnabled).toBe(true);
      // The Windows entry is <name>.exe plus <name>.shim; only checking the path without extension will make the deletion assertion always true.
      for (const entry of installed.entries) {
        await absent(preinstalledEntryPath(join(root, "bin"), entry.name));
        if (process.platform === "win32") await absent(join(root, "bin", `${entry.name}.shim`));
      }
      delete remainingRecords[tool];
      for (const [other, expected] of Object.entries(remainingRecords)) {
        expect(
          JSON.parse(await readFile(join(root, "tools", other, "installation.json"), "utf8")),
        ).toEqual(expected);
        expect((await state()).tools.find((item) => item.toolId === other)?.status).toBe("ready");
      }
    }
    expect((await http()).requests).toBe(6);
    await browser.saveScreenshot(`${process.env.PIXCODE_E2E_ARTIFACT_DIR}/five-tools-deleted.png`);
    await writeFile(
      join(directory, "deletion-evidence.json"),
      JSON.stringify(
        { tools, oldQpdfRemovedOnAppRestart: true, http: await http(), state: await state() },
        null,
        2,
      ),
    );
    await cp(directory, `${process.env.PIXCODE_E2E_ARTIFACT_DIR}/real-document-results`, {
      recursive: true,
    });
  });
});
