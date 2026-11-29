import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { PIXCODE_CUA_OFFICIAL_PLUGIN_ID } from "@pixcode/shared";
import {
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_TASK_SETTINGS_BUTTON,
  TID_CHAT_MODEL_SELECT_TRIGGER,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  setCurrentElectronRendererContentSize,
  restoreElectronRendererContentSize,
} from "#e2e/helpers/desktop-app";
import { UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL } from "#e2e/helpers/upstream-provider";
import {
  prepareV4ConversationE2E,
  loginWithApiKey,
  switchV4Model,
  switchV4Mode,
} from "#e2e/helpers/v4-conversation";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";

import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";

const CASE_NAME = "conversation-session-composer-compression";
const evidence = join(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? join(process.cwd(), ".e2e-artifacts"),
  CASE_NAME,
);

async function snapshot() {
  return browser.execute((testId) => {
    const model = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
    const root =
      model.closest<HTMLElement>("[data-composer-toolbar]") ??
      model.closest<HTMLElement>(".group\\/toolbar")!;
    if (!root) throw new Error("Could not find the real composer toolbar");
    const visible = (el: Element | null) =>
      Boolean(
        el &&
        el.getBoundingClientRect().width > 0 &&
        el.getBoundingClientRect().height > 0 &&
        getComputedStyle(el).visibility !== "hidden",
      );
    const controls = ["0", "1", "2", "3"].map((priority) =>
      root.querySelector<HTMLElement>(`[data-composer-collapse-priority="${priority}"]`),
    );
    // Think has been merged into the model button; the green bar is within the button and there is no longer a separate Think control.
    const thought = model;
    const prefix = model.querySelector(".composer-provider-prefix");
    const bar = thought?.querySelector(".bg-success") ?? null;
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const modelIcon = root.dataset.composerModelIcon === "true";
    const providerHidden = root.dataset.composerProviderCompact === "true";
    const compact = controls.map((el) => el?.dataset.composerCompact ?? "full");
    const stage = modelIcon
      ? 5
      : compact[3] === "true"
        ? 4
        : compact[2] === "true"
          ? 3
          : compact[1] === "true"
            ? 2
            : compact[0] === "true"
              ? 1
              : 0;
    return {
      stage,
      compact,
      providerHidden,
      modelIcon,
      prefix: prefix?.textContent ?? null,
      prefixVisible: visible(prefix),
      barVisible: visible(bar),
      bar: bar ? rect(bar) : null,
      track: bar?.parentElement ? rect(bar.parentElement) : null,
      label: model.querySelector("span[title]") ? rect(model.querySelector("span[title]")!) : null,
      modelText: model.querySelector("span[title] > span > span:last-child")
        ? rect(model.querySelector("span[title] > span > span:last-child")!)
        : null,
      providerText: prefix ? rect(prefix) : null,
      title: model.querySelector("[title]")?.getAttribute("title") ?? null,
      controls: controls.map((el) => (el ? rect(el) : null)),
      model: rect(model),
      root: rect(root),
      leading: rect(root.querySelector("[data-composer-leading-content]")!),
      trailing: rect(root.querySelector("[data-composer-trailing-actions]")!),
      text: model.innerText,
    };
  }, TID_CHAT_MODEL_SELECT_TRIGGER);
}

type Snapshot = Awaited<ReturnType<typeof snapshot>>;
function assertLayout(s: Snapshot) {
  const expected: string[] = [s.stage >= 1, s.stage >= 2, s.stage >= 3].map((compact) =>
    compact ? "true" : "full",
  );
  expected.push(s.stage >= 4 ? "true" : "full");
  assert.deepEqual(s.compact, expected, JSON.stringify(s));
  assert.equal(s.prefixVisible, false, JSON.stringify(s));
  assert.equal(s.barVisible, s.stage >= 4, JSON.stringify(s));
  for (const [i, control] of s.controls.entries()) {
    assert.ok(control, "Every desktop entry must really exist");
    if (i < 3 && s.compact[i] === "true") {
      assert.ok(
        Math.abs(control.width - 28) < 1 && Math.abs(control.height - 28) < 1,
        JSON.stringify(s),
      );
    }
  }
  if (s.modelIcon)
    assert.equal(
      s.text.includes(UPSTREAM_SECONDARY_MODEL),
      false,
      "The last breakpoint shows the model icon",
    );
  else
    assert.ok(
      s.text.includes(UPSTREAM_SECONDARY_MODEL),
      "The model label must remain visible through the last breakpoint",
    );
  if (!s.modelIcon) {
    assert.ok(s.label && s.modelText, "The expanded state must keep the full model label");
    assert.ok(
      s.modelText.x >= s.label.x - 1 && s.modelText.right <= s.label.right + 1,
      "The model label must not be clipped horizontally",
    );
    assert.ok(
      s.modelText.y >= s.label.y - 2 && s.modelText.bottom <= s.label.bottom + 2,
      "The model label must not wrap to a clipped second line",
    );
    if (s.prefixVisible)
      assert.ok(
        s.providerText && Math.abs(s.providerText.y - s.modelText.y) < 1,
        "Provider and model must be on the same line",
      );
  }
  if (s.barVisible) {
    assert.ok(s.bar && s.track && s.bar.width > 0 && s.bar.height > 0);
    assert.ok(
      Math.abs(s.bar.height - s.track.height) < 1,
      "At the max breakpoint the green bar should fill the track",
    );
  }
  assert.ok(s.leading.right <= s.trailing.x + 1, "The two button groups must not overlap");
  assert.ok(s.trailing.right <= s.root.right + 1, "The send area must not overflow");
  assert.ok(
    Math.abs(s.model.y - s.controls[3]!.y) < 2,
    "Model and think controls must stay on one line",
  );
}

async function settledSnapshot() {
  // Wait for two drawings after the ResizeObserver layout is written back, and do not directly set the compression state.
  await browser.executeAsync((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  );
  return snapshot();
}

describe("Composer five-speed compression", () => {
  before(async () => {
    await browser.waitUntil(
      async () =>
        browser.execute(
          (login, settings) =>
            Boolean(
              document.querySelector(
                `[data-testid="${login}"], [data-testid="${settings}"], [data-testid="onboarding-page"]`,
              ),
            ),
          TID_LOGIN_USE_API_KEY_BUTTON,
          TID_TASK_SETTINGS_BUTTON,
        ),
      { timeout: 30000 },
    );
    if (await $(`[data-testid="${TID_LOGIN_USE_API_KEY_BUTTON}"]`).isExisting())
      await loginWithApiKey();
    await skipOccupationOnboardingIfPresent();
  });
  after(async () => {
    await clearAppData();
  });

  it("CMP01: The real window is narrowed and relaxed step by step. The merged model entrance is compressed in five steps and the green bar is retained.", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        const paths = getE2EAppDataPaths();
        const settingsFile = join(paths.appDataDir, "setting.json");
        const settings = JSON.parse(await readFile(settingsFile, "utf8"));
        await writeFile(
          settingsFile,
          JSON.stringify({
            ...settings,
            computerUseComposerEntryHidden: false,
            locale: "zh-CN",
            localePreference: "zh-CN",
          }),
        );
        const configFile = join(paths.homeDir, ".pixcode", "cli", "config.json");
        const config = JSON.parse(
          await readFile(configFile, "utf8").catch((error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT") return "{}";
            throw error;
          }),
        );
        await mkdir(dirname(configFile), { recursive: true });
        await writeFile(
          configFile,
          JSON.stringify({
            ...config,
            plugins: {
              ...config.plugins,
              enabled: true,
              enabledPlugins: {
                ...config.plugins?.enabledPlugins,
                [PIXCODE_CUA_OFFICIAL_PLUGIN_ID]: true,
              },
            },
          }),
        );
        const repo = new NodePersonalProviderConfigRepository({
          filePath: paths.configFile,
          pollingIntervalMs: false,
        });
        try {
          await repo.update((current) => ({
            ...current,
            providers: current.providers.setRule({
              ...current.providers.getRule(UPSTREAM_PROVIDER_ID)!,
              providerName: "E2E",
            }),
          }));
        } finally {
          repo.dispose();
        }
      },
    });
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "max");
    // Reason for repair: CUA entry must wait for the renderer plug-in store to be initialized (plugin-management.listPlugins,
    // The cold start test lasted 7s+, and the plug-in was found to be enabled only after the same agent serial chain as the official plug-in seed).
    // The default 5s implicit waiting is not enough under cold start. Here we explicitly wait for the control with priority 0 according to the actual time taken.
    await $('[data-composer-collapse-priority="0"]').waitForDisplayed({
      timeout: 60000,
      timeoutMsg: "CUA entry did not appear (plugin store not ready or plugin not enabled?)",
    });
    await switchV4Mode("plan");
    await $('[data-composer-collapse-priority="2"]').waitForDisplayed({ timeout: 30000 });
    await mkdir(evidence, { recursive: true });
    const original = await setCurrentElectronRendererContentSize(1600, 760);
    const minimum = await browser.electron.execute((electron, id) => {
      const win = electron.BrowserWindow.fromId(id)!;
      const min = win.getMinimumSize();
      win.setMinimumSize(320, 400);
      return min;
    }, original.windowId);
    const samples: { width: number; state: Snapshot }[] = [];
    const stages = new Map<number, number>();
    try {
      let previous = 0;
      for (let width = 1600; width >= 320; width -= 8) {
        await setCurrentElectronRendererContentSize(width, 760);
        const state = await settledSnapshot();
        samples.push({ width, state });
        assertLayout(state);
        assert.ok(state.stage >= previous, "Narrowing must not expand in reverse");
        previous = state.stage;
        if (!stages.has(state.stage)) {
          stages.set(state.stage, width);
          await browser.saveScreenshot(join(evidence, `stage-${state.stage}.png`));
        }
        if (state.stage === 5) break;
      }
      assert.deepEqual(
        [...stages.keys()],
        [0, 1, 2, 3, 4, 5],
        "All independent breakpoints must be observed; do not visit only the first and last states",
      );
      for (const [stage, width] of [...stages.entries()].reverse()) {
        await setCurrentElectronRendererContentSize(width, 760);
        const state = await settledSnapshot();
        assertLayout(state);
        assert.equal(
          state.stage,
          stage,
          "Widening to the same width must restore the same breakpoint",
        );
      }
    } finally {
      await writeFile(join(evidence, "compression.json"), JSON.stringify(samples, null, 2));
      await browser.electron.execute(
        (electron, id, min) => electron.BrowserWindow.fromId(id)?.setMinimumSize(min[0]!, min[1]!),
        original.windowId,
        minimum,
      );
      await restoreElectronRendererContentSize(original);
    }
  });
});
