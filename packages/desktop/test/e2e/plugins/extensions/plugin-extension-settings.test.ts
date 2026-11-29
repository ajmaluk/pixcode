// PLM-EXT-P2D: Plug-in settings and extended settings capabilities (docs/plugins/extension-host.md §16.7; see CLI spec for storage
// apps/pixcode-cli/docs/design/v2/plugin-compat.md "Sensitive Option Storage").
// Isolated HOME: Two pure JS fixture extensions (test/e2e/fixtures/fs/plugins/plugin-extension-settings/) are loaded via plugins.dirs:
// - e2e-ext-settings:userConfig There are sensitive keys token with normal keys region(default eu).env.onDidChange time tune settings.get,
//   Also subscribe to settings.onDidChange. The log only has hasToken, token length, region and key name.
//   View account's tool login / logout calls settings.update (P4 H1, §18.1), and the use case calls these two tools through the sandbox page.
// - e2e-ext-settings-other: only its own mode (default lite), verify that settings.get cannot get the value of other plug-ins.
//   settings.update cannot write keys that do not belong to it (when trying to write env for the first time, invalid-input will be reported).
// Settings are saved and cleared via the actual settings page (Plugin Management Details → Advanced). No model is required.
// Runtime evidence: Main log (E2E_SETTINGS_* of [extensions]/fixture), isolation HOME's config.json and
// plugin-secrets.json, settings page DOM; scan and isolate HOME and App data directories, the original token text can only appear in plugin-secrets.json.
import { randomUUID } from "node:crypto";
import { cp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  TID_NAV_PRIMARY_ITEM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SIDE_PANE_EXTENSION_VIEW_ITEM,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  createExtensionLog,
  evaluateInViewPage,
  openLauncher,
  openLauncherView,
  waitForViewPane,
  writePluginDirsConfig,
} from "#e2e/helpers/extension-host-views";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  clickPluginControl,
  openInstalledPluginSettingsAdvanced,
  openPluginManagementSettings,
  requirePluginManualReview,
  setPluginPresentation,
  waitForPluginControl,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-P2D";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(
  process.cwd(),
  "test/e2e/fixtures/fs/plugins/plugin-extension-settings",
);
const PLUGINS = ["e2e-ext-settings", "e2e-ext-settings-other"];
const PLUGIN_ID = "e2e-ext-settings@inline";
// Run a new value each time: scans for leaks will not be misidentified by historical files.
const TOKEN = `E2E-SECRET-${randomUUID()}`;
// The second value written by settings.update (P4 H1): is different from the value saved in the settings page and can be judged separately during scanning.
const UPDATE_TOKEN = `E2E-UPDATE-${randomUUID()}`;
const REGION = "us-east";
const UPDATED_REGION = "ap-south";
const ACCOUNT_VIEW = `${PLUGIN_ID}/account`;

const evidence: Record<string, unknown> = {};
const log = createExtensionLog();

function cliPath(...segments: string[]): string {
  return join(getE2EAppDataPaths().homeDir, ".pixcode", "cli", ...segments);
}

async function seedFixtures(): Promise<void> {
  const target = join(getE2EAppDataPaths().homeDir, "fixtures", "extension-settings");
  await mkdir(target, { recursive: true });
  for (const name of PLUGINS) {
    await cp(join(FIXTURE_ROOT, name), join(target, name), { recursive: true, force: true });
  }
  await writePluginDirsConfig(
    PLUGINS.map((name) => join(target, name)),
    PLUGINS.map((name) => `${name}@inline`),
  );
}

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, "utf8").catch(() => "{}")) as Record<string, unknown>;
}

/** `~/.pixcode/cli/config.json` contains the user layer options of this plug-in. */
async function readConfigOptions(): Promise<Record<string, unknown>> {
  const config = await readJson(cliPath("config.json"));
  const plugins = (config.plugins ?? {}) as { options?: Record<string, Record<string, unknown>> };
  return plugins.options?.[PLUGIN_ID] ?? {};
}

/** `~/.pixcode/cli/plugin-secrets.json` contains the sensitive value of the user layer of this plug-in. */
async function readSecretOptions(): Promise<Record<string, unknown>> {
  const secrets = (await readJson(cliPath("plugin-secrets.json"))) as {
    user?: Record<string, Record<string, unknown>>;
  };
  return secrets.user?.[PLUGIN_ID] ?? {};
}

async function setConfigInput(configKey: string, value: string): Promise<void> {
  await waitForPluginControl("plugin-store-config-input", { configKey });
  const done = await browser.execute(
    (key, next) => {
      const element = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
        (candidate) =>
          candidate.dataset.testid === "plugin-store-config-input" &&
          candidate.dataset.configKey === key,
      );
      if (!(element instanceof HTMLInputElement)) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        element,
        next,
      );
      element.dispatchEvent(new InputEvent("input", { bubbles: true, data: next }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    },
    configKey,
    value,
  );
  if (!done) throw new Error(`could not set the plugin config input ${configKey}`);
}

interface ConfigUi {
  tokenInputType: string | null;
  tokenValueLength: number;
  region: string | null;
  clearKeys: string[];
  scopes: Record<string, string>;
}

/** The configuration area of ​​this plug-in in the settings page: sensitive input box type, clear button, scope tag (the token value itself is not read). */
async function readConfigUi(): Promise<ConfigUi> {
  return browser.execute((pluginId) => {
    const section = document.querySelector<HTMLElement>(
      `[data-testid="plugin-store-config"][data-plugin-id="${pluginId}"]`,
    );
    const input = (key: string) =>
      section?.querySelector<HTMLInputElement>(
        `[data-testid="plugin-store-config-input"][data-config-key="${key}"]`,
      ) ?? null;
    const scopes: Record<string, string> = {};
    for (const label of Array.from(section?.querySelectorAll<HTMLElement>("label") ?? [])) {
      const key = label.querySelector<HTMLElement>("[data-config-key]")?.dataset.configKey;
      const scope =
        label.querySelector<HTMLElement>("[data-settings-scope]")?.dataset.settingsScope;
      if (key && scope) scopes[key] = scope;
    }
    return {
      tokenInputType: input("token")?.type ?? null,
      tokenValueLength: input("token")?.value.length ?? 0,
      region: input("region")?.value ?? null,
      clearKeys: Array.from(
        section?.querySelectorAll<HTMLElement>('[data-testid="plugin-store-config-clear"]') ?? [],
      ).map((element) => element.dataset.configKey ?? ""),
      scopes,
    };
  }, PLUGIN_ID);
}

async function waitForConfigUi(
  predicate: (ui: ConfigUi) => boolean,
  message: string,
): Promise<ConfigUi> {
  let latest: ConfigUi | null = null;
  await browser.waitUntil(
    async () => {
      latest = await readConfigUi();
      return predicate(latest);
    },
    { timeout: 30000, interval: 300, timeoutMsg: `${message}: ${JSON.stringify(latest)}` },
  );
  return latest!;
}

/** Wait for log lines that meet the conditions to appear after the from line (the language at startup may already be en-US, and old detection lines cannot be counted). */
async function waitForLogAfter(
  from: number,
  predicate: (line: string) => boolean,
  message: string,
): Promise<string> {
  let found = "";
  await browser.waitUntil(
    async () => {
      found = (await log.lines()).slice(from).find(predicate) ?? "";
      return Boolean(found);
    },
    { timeout: 30000, interval: 500, timeoutMsg: message },
  );
  return found;
}

/** Recursively find files containing needle (only read files ≤ 20MB). */
async function findFilesContaining(root: string, needle: string): Promise<string[]> {
  const hits: string[] = [];
  const bytes = Buffer.from(needle);
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") await walk(path);
      } else if (entry.isFile()) {
        const info = await stat(path).catch(() => null);
        if (!info || info.size > 20 * 1024 * 1024) continue;
        const content = await readFile(path).catch(() => null);
        if (content?.includes(bytes)) hits.push(path);
      }
    }
  };
  await walk(root);
  return hits;
}

/** Isolate files containing needle in HOME, App data directory and runtime log directory. */
async function scanLeaks(needle: string): Promise<{ roots: string[]; hits: string[] }> {
  const { homeDir, appDataDir } = getE2EAppDataPaths();
  const roots = [
    ...new Set([homeDir, appDataDir, process.env.PIXCODE_E2E_RUNTIME_LOG_DIR ?? ""]),
  ].filter(Boolean);
  const hits = (await Promise.all(roots.map((root) => findFilesContaining(root, needle)))).flat();
  return { roots, hits: [...new Set(hits)] };
}

/** Another plug-in user layer option in `~/.pixcode/cli/config.json`. */
async function readOtherConfigOptions(): Promise<Record<string, unknown>> {
  const config = await readJson(cliPath("config.json"));
  const plugins = (config.plugins ?? {}) as { options?: Record<string, Record<string, unknown>> };
  return plugins.options?.["e2e-ext-settings-other@inline"] ?? {};
}

/** The first one in an element svg of class(Lucide icon strip `lucide-<name>`). */
async function readIconClass(selector: string): Promise<string | null> {
  return browser.execute(
    (target) => document.querySelector(target)?.querySelector("svg")?.getAttribute("class") ?? null,
    selector,
  );
}

/** Call the view tool in the sandbox page of the account view (the same path as the login in the GitLab panel page) and return CallToolResult. */
async function callAccountTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const pane = await waitForViewPane(
    ACCOUNT_VIEW,
    (item) => item.phase === "running" && item.displayed,
    "the account view should be running",
  );
  const raw = await evaluateInViewPage<string>(
    pane.sandbox!,
    `window.pixcode.ready()
      .then(() => window.pixcode.callTool(${JSON.stringify(name)}, ${JSON.stringify(args)}))
      .then((result) => JSON.stringify(result))`,
  );
  if (!raw) throw new Error(`the account view did not answer the ${name} tool call`);
  return JSON.parse(raw) as unknown;
}

describe("PLM-EXT-P2D plug-in settings and extended settings capabilities", () => {
  after(async () => {
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(), "plm-ext-p2d-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await clearAppData();
  });

  it("Sensitive values ​​are stored in private files, settings.get is only for this plug-in, onDidChange is triggered after saving and clearing", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    await seedFixtures();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () => log.mark(),
    });
    await prepareV4ConversationE2E();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (a) Before saving: settings.get only has default values.
    evidence.initialProbe = await log.waitFor(
      (line) =>
        line.includes("E2E_SETTINGS_PROBE plugin=e2e-ext-settings ") &&
        line.includes("locale=zh-CN"),
      "the settings extension should read its defaults",
      60000,
    );
    expect(String(evidence.initialProbe)).toContain("hasToken=false tokenLength=0 region=eu");
    evidence.initialOtherProbe = await log.waitFor(
      (line) =>
        line.includes("E2E_SETTINGS_PROBE plugin=e2e-ext-settings-other") &&
        line.includes("locale=zh-CN"),
      "the other extension should read its own defaults",
      60000,
    );
    expect(String(evidence.initialOtherProbe)).toContain("hasToken=false mode=lite keys=mode");

    // (b) The settings page saves two keys: normal values ​​go into config.json, and sensitive values ​​only go into plugin-secrets.json.
    await openPluginManagementSettings();
    await openInstalledPluginSettingsAdvanced(PLUGIN_ID);
    const before = await waitForConfigUi(
      (ui) => ui.tokenInputType !== null,
      "the plugin settings should show the config fields",
    );
    evidence.configUiBefore = before;
    expect(before.tokenInputType).toBe("password");
    expect(before.scopes).toMatchObject({ token: "default", region: "default" });
    await capturePluginManualReview(CASE_ID, "settings-before-zh-CN-pixcode-light");
    const linesBeforeSave = (await log.lines()).length;
    await setConfigInput("token", TOKEN);
    await setConfigInput("region", REGION);
    await clickPluginControl("plugin-store-config-save", { pluginId: PLUGIN_ID });
    await browser.waitUntil(async () => (await readConfigOptions()).region === REGION, {
      timeout: 30000,
      timeoutMsg: "region should be saved in config.json",
    });
    const configOptions = await readConfigOptions();
    const secretOptions = await readSecretOptions();
    evidence.configOptions = configOptions;
    evidence.secretKeys = Object.keys(secretOptions);
    expect(configOptions).toEqual({ region: REGION });
    expect(secretOptions.token).toBe(TOKEN);
    expect(JSON.stringify(await readJson(cliPath("config.json")))).not.toContain(TOKEN);

    // (c) onDidChange: This plug-in receives the new value after successful saving.
    evidence.changedLog = await log.waitFor(
      (line) => line.includes("E2E_SETTINGS_CHANGED plugin=e2e-ext-settings hasToken=true"),
      "settings.onDidChange should fire after saving",
    );
    expect(String(evidence.changedLog)).toContain(
      `tokenLength=${TOKEN.length} region=${REGION} keys=region,token`,
    );
    evidence.windowHostSettingsLog = (await log.lines()).filter((line) =>
      line.includes("[extensions] settings"),
    );

    // (e) Settings page: Sensitive value mask, user scope has a clear button, and the scope tag changes with the source.
    const after = await waitForConfigUi(
      (ui) => ui.scopes.token === "user" && ui.scopes.region === "user",
      "the scope markers should show the user scope after saving",
    );
    evidence.configUiAfter = after;
    expect(after.tokenInputType).toBe("password");
    expect(after.clearKeys).toContain("token");
    for (const [locale, theme] of [
      ["zh-CN", "pixcode-light"],
      ["zh-CN", "pixcode-dark"],
      ["en-US", "pixcode-light"],
      ["en-US", "pixcode-dark"],
    ] as const) {
      await setPluginPresentation({ locale, theme, width: 1400, height: 900 });
      await capturePluginManualReview(CASE_ID, `settings-saved-${locale}-${theme}`);
    }

    // (d) settings.get: Change the language and let the two extensions read again. The first one gets the token (only the length) and region; the second one only has its own value.
    evidence.probeAfterSave = await waitForLogAfter(
      linesBeforeSave,
      (line) =>
        line.includes("E2E_SETTINGS_PROBE plugin=e2e-ext-settings ") &&
        line.includes("locale=en-US"),
      "the settings extension should read the saved values",
    );
    expect(String(evidence.probeAfterSave)).toContain(
      `hasToken=true tokenLength=${TOKEN.length} region=${REGION} keys=region,token`,
    );
    evidence.otherProbeAfterSave = await waitForLogAfter(
      linesBeforeSave,
      (line) =>
        line.includes("E2E_SETTINGS_PROBE plugin=e2e-ext-settings-other") &&
        line.includes("locale=en-US"),
      "the other extension should read only its own values",
    );
    expect(String(evidence.otherProbeAfterSave)).toContain("hasToken=false mode=lite keys=mode");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (g) Clear sensitive values: delete both places, onDidChange is triggered again, hasToken=false.
    const changedBefore = (await log.lines()).filter((line) =>
      line.includes("E2E_SETTINGS_CHANGED"),
    ).length;
    await clickPluginControl("plugin-store-config-clear", {
      pluginId: PLUGIN_ID,
      configKey: "token",
    });
    await clickPluginControl("plugin-store-config-save", { pluginId: PLUGIN_ID });
    await browser.waitUntil(async () => !("token" in (await readSecretOptions())), {
      timeout: 30000,
      timeoutMsg: "the cleared token should leave plugin-secrets.json",
    });
    evidence.clearedLog = await log.waitFor(
      (line) =>
        line.includes("E2E_SETTINGS_CHANGED plugin=e2e-ext-settings hasToken=false") &&
        line.includes(`region=${REGION}`),
      "settings.onDidChange should fire after clearing the token",
    );
    expect(
      (await log.lines()).filter((line) => line.includes("E2E_SETTINGS_CHANGED")).length,
    ).toBeGreaterThan(changedBefore);
    expect(await readConfigOptions()).toEqual({ region: REGION });
    const cleared = await waitForConfigUi(
      (ui) => ui.scopes.token === "default",
      "the token scope marker should fall back to default after clearing",
    );
    evidence.configUiCleared = cleared;
    await capturePluginManualReview(CASE_ID, "settings-cleared-zh-CN-pixcode-light");

    // (h) settings.update (P4 H1, §18.1): View tool login writes sensitive keys. Only enter plugin-secrets.json, onDidChange is triggered.
    // The view is in the sidebar of the main conversation view: first close the settings page.
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
      timeoutMsg: "the settings back button should be visible",
    });
    const linesBeforeLogin = (await log.lines()).length;
    // H4 (§18.1): Use GitLab sample icons (log-in, git-merge, git-pull-request) for startup page entries, navigation entries, and view labels,
    // Generic plug-in icons are not returned. Read the svg class rendered by Lucide.
    await openLauncher();
    evidence.icons = {
      launcher: await readIconClass(
        `[data-testid="${TID_SIDE_PANE_EXTENSION_VIEW_ITEM}"][data-side-pane-open-tab-item="extension-view:${ACCOUNT_VIEW}"]`,
      ),
      nav: await readIconClass(
        `[data-testid="${TID_NAV_PRIMARY_ITEM}"][data-extension-item="${PLUGIN_ID}/nav"]`,
      ),
    };
    await openLauncherView(ACCOUNT_VIEW);
    const loginResult = await callAccountTool("login", { token: UPDATE_TOKEN });
    (evidence.icons as Record<string, string | null>).tab = await readIconClass(
      `[data-side-pane-tab-id="extension-view:${ACCOUNT_VIEW}"]`,
    );
    expect(evidence.icons).toMatchObject({
      launcher: expect.stringContaining("lucide-log-in"),
      nav: expect.stringContaining("lucide-git-merge"),
      tab: expect.stringContaining("lucide-git-pull-request"),
    });
    evidence.loginResult = loginResult;
    expect(JSON.stringify(loginResult)).toContain('"ok":true');
    expect(JSON.stringify(loginResult)).not.toContain(UPDATE_TOKEN);
    await browser.waitUntil(async () => (await readSecretOptions()).token === UPDATE_TOKEN, {
      timeout: 30000,
      timeoutMsg: "settings.update should store the token in plugin-secrets.json",
    });
    expect(await readConfigOptions()).toEqual({ region: REGION });
    expect(JSON.stringify(await readJson(cliPath("config.json")))).not.toContain(UPDATE_TOKEN);
    evidence.updateChangedLog = await waitForLogAfter(
      linesBeforeLogin,
      (line) =>
        line.includes("E2E_SETTINGS_CHANGED plugin=e2e-ext-settings hasToken=true") &&
        line.includes(`tokenLength=${UPDATE_TOKEN.length} region=${REGION}`),
      "settings.onDidChange should fire after settings.update",
    );
    evidence.updateServiceLog = (await log.lines())
      .slice(linesBeforeLogin)
      .filter(
        (line) => line.includes("[extensions] settings") || line.includes("E2E_SETTINGS_UPDATE"),
      );
    expect(JSON.stringify(evidence.updateServiceLog)).toContain(
      `settings update plugin=${PLUGIN_ID} keys=1 cleared=0`,
    );
    await capturePluginManualReview(CASE_ID, "settings-update-account-view-zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await capturePluginManualReview(CASE_ID, "settings-update-account-view-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (i) Only write your own plug-in: the second extension writes a token that does not belong to it and a mode that does not match the type. Both of them report invalid-input and write nothing.
    evidence.foreignTokenLog = await log.waitFor(
      (line) => line.includes("E2E_SETTINGS_FOREIGN token "),
      "the other extension should try to write a foreign key",
    );
    expect(String(evidence.foreignTokenLog)).toContain("code=invalid-input");
    evidence.foreignTypeLog = await log.waitFor(
      (line) => line.includes("E2E_SETTINGS_FOREIGN mode-type "),
      "the other extension should try to write a wrong value type",
    );
    expect(String(evidence.foreignTypeLog)).toContain("code=invalid-input");
    expect(await readOtherConfigOptions()).toEqual({});
    expect((await readSecretOptions()).token).toBe(UPDATE_TOKEN);

    // (j) No leakage after writing: the original text of the new token is only in plugin-secrets.json.
    const updateScan = await scanLeaks(UPDATE_TOKEN);
    evidence.updateTokenHits = updateScan.hits;
    expect(updateScan.hits).toEqual([cliPath("plugin-secrets.json")]);

    // (k) Clear settings.update: delete both logout places, and trigger onDidChange again with hasToken=false.
    const linesBeforeLogout = (await log.lines()).length;
    const logoutResult = await callAccountTool("logout", {});
    evidence.logoutResult = logoutResult;
    expect(JSON.stringify(logoutResult)).toContain('"ok":true');
    await browser.waitUntil(async () => !("token" in (await readSecretOptions())), {
      timeout: 30000,
      timeoutMsg: "settings.update clear should remove the token from plugin-secrets.json",
    });
    expect(await readConfigOptions()).toEqual({ region: REGION });
    evidence.logoutChangedLog = await waitForLogAfter(
      linesBeforeLogout,
      (line) =>
        line.includes("E2E_SETTINGS_CHANGED plugin=e2e-ext-settings hasToken=false") &&
        line.includes(`region=${REGION}`),
      "settings.onDidChange should fire after clearing through settings.update",
    );

    // (m) settings.update Write normal keys: enter only config.json of plugins.options, not entering plugin-secrets.json;onDidChange trigger.
    // Host behavior, previously only asserted by the sample plug-in use case PLM-JARVIS-2 (Jarvis' settings panel saves common settings such as models).
    const linesBeforeRegion = (await log.lines()).length;
    const regionResult = await callAccountTool("setRegion", { region: UPDATED_REGION });
    evidence.regionResult = regionResult;
    expect(JSON.stringify(regionResult)).toContain('"ok":true');
    await browser.waitUntil(async () => (await readConfigOptions()).region === UPDATED_REGION, {
      timeout: 30000,
      timeoutMsg: "settings.update should store the normal key in config.json",
    });
    expect(await readConfigOptions()).toEqual({ region: UPDATED_REGION });
    expect(Object.keys(await readSecretOptions())).not.toContain("region");
    evidence.regionChangedLog = await waitForLogAfter(
      linesBeforeRegion,
      (line) =>
        line.includes("E2E_SETTINGS_CHANGED plugin=e2e-ext-settings hasToken=false") &&
        line.includes(`region=${UPDATED_REGION}`),
      "settings.onDidChange should fire after settings.update wrote the normal key",
    );

    // (f) Logs and other files are not leaked: the original texts of the two tokens are not in the App/CLI log and data directories (plugin-secrets.json has been cleared).
    const scan = await scanLeaks(TOKEN);
    const updateScanAfterClear = await scanLeaks(UPDATE_TOKEN);
    evidence.tokenScanRoots = scan.roots;
    evidence.tokenLeaks = scan.hits;
    evidence.updateTokenLeaksAfterClear = updateScanAfterClear.hits;
    expect(scan.hits).toEqual([]);
    expect(updateScanAfterClear.hits).toEqual([]);
  });
});
