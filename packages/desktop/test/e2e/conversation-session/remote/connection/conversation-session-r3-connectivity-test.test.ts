import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_MODEL_PROVIDER_MODEL_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { getUpstreamRequestRecordCount } from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readRemoteTabSnapshot, runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import { selectV4TaskById } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_CONNECTIVITY_TEST";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-connectivity-test",
);

async function openModelProviderSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: No settings entry`,
  });
  await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed({ timeout: 15_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: Settings page has no model provider section`,
  });
}

/** Select the target provider card on the settings page and click the "Test Model" button (title copy) to return to the prompt text that appears subsequently. */
async function runConnectivityTest(
  providerName: string,
  modelId: string,
): Promise<{ clicked: boolean; toast: string }> {
  await browser.waitUntil(
    () =>
      browser.execute((name) => {
        const item = Array.from(
          document.querySelectorAll<HTMLElement>(
            "button, a, [role='button'], [role='treeitem'], li",
          ),
        ).find((node) => node.innerText.trim() === name && node.getClientRects().length);
        item?.click();
        return Boolean(item);
      }, providerName),
    {
      timeout: 30_000,
      interval: 300,
      timeoutMsg: `${CASE_MARKER}: Settings page has no provider ${providerName}`,
    },
  );
  // Feedback is deduplicated according to provider/model; close the previous result first to avoid new calls being satisfied by the old "connection successful".
  await browser.execute((provider) => {
    for (const item of document.querySelectorAll<HTMLElement>(
      "[data-provider-detail-feedback-state]",
    )) {
      if (item.innerText.includes(provider))
        item.querySelector<HTMLButtonElement>("button")?.click();
    }
  }, providerName);
  await browser.waitUntil(
    () =>
      browser.execute(
        (provider) =>
          !Array.from(
            document.querySelectorAll<HTMLElement>("[data-provider-detail-feedback-state]"),
          ).some((item) => item.innerText.includes(provider)),
        providerName,
      ),
    { timeout: 10_000, timeoutMsg: `${CASE_MARKER}: Previous model test feedback did not close` },
  );
  let clicked = false;
  await browser.waitUntil(
    async () => {
      clicked = await browser.execute(
        (model, prefix) => {
          const label = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}-"]`),
          ).find((node) => node.textContent?.trim() === model && node.getClientRects().length);
          if (!label) return false;
          let row = label.parentElement;
          while (row) {
            const button = Array.from(row.querySelectorAll<HTMLButtonElement>("button")).find(
              (item) => item.title === "测试模型",
            );
            if (button) {
              if (button.disabled) return false;
              button.click();
              return true;
            }
            row = row.parentElement;
          }
          return false;
        },
        modelId,
        TID_MODEL_PROVIDER_MODEL_INPUT,
      );
      return clicked;
    },
    {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Could not find the test button for target model ${modelId}`,
    },
  );
  let toast = "";
  await browser.waitUntil(
    async () => {
      toast = await browser.execute(
        (provider, model) =>
          Array.from(
            document.querySelectorAll<HTMLElement>("[data-provider-detail-feedback-state]"),
          )
            .filter(
              (item) =>
                item.getClientRects().length &&
                item.dataset.providerDetailFeedbackState !== "pending" &&
                item.innerText.includes(provider) &&
                item.innerText.includes(model),
            )
            .map((item) => item.innerText.trim())
            .join(" | "),
        providerName,
        modelId,
      );
      return toast.length > 0;
    },
    {
      timeout: 60_000,
      interval: 200,
      timeoutMsg: `${CASE_MARKER}: Target model did not produce terminal feedback for this test run`,
    },
  );
  return { clicked, toast };
}

describe(`${CASE_MARKER}: where the model connectivity test runs while a remote workspace is active`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "connectivity-test.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-PRV-17 is executed locally when there is a local workspace (playback request is received, and there is no remote log); when there is no local tab and memory path, it is executed locally using the local session directory; the Linux path is not handed over to the local Agent", async function () {
    this.timeout(25 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    await selectV4TaskById(taskA.taskId);
    const remoteLogBefore = await runSSHCommand(
      prepared.config,
      'F=$(ls -t ~/.pixcode/cli/log/*.jsonl | head -n1); grep -c "model.network" "$F" || true',
    );

    // ① Remote workspace activation + local default workspace tab exists: test Upstream E2E (local playback is reachable) → local execution.
    const requestsBefore = await getUpstreamRequestRecordCount();
    await openModelProviderSettings();
    const withLocal = await runConnectivityTest("Upstream E2E", "deepseek-v4-flash");
    await browser.pause(2_000);
    const requestsAfter = await getUpstreamRequestRecordCount();
    const remoteLogAfter = await runSSHCommand(
      prepared.config,
      'F=$(ls -t ~/.pixcode/cli/log/*.jsonl | head -n1); grep -c "model.network" "$F" || true',
    );
    facts.withLocalWorkspace = {
      ...withLocal,
      localReplayRequestsDelta: requestsAfter - requestsBefore,
      remoteModelNetworkDelta:
        Number.parseInt(remoteLogAfter.stdout.trim() || "0", 10) -
        Number.parseInt(remoteLogBefore.stdout.trim() || "0", 10),
    };
    expect(withLocal.clicked).toBe(true);
    expect(requestsAfter - requestsBefore).toBeGreaterThanOrEqual(1);
    expect(withLocal.toast).toMatch(/连接成功/u);
    expect(
      (facts.withLocalWorkspace as { remoteModelNetworkDelta: number }).remoteModelNetworkDelta,
    ).toBe(0);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Settings page back button did not appear`,
    });

    // ② Construct a fixture that really has no local candidates: close the local workspace and clear the local source path reserved by the remote tab.
    // You can still legally use localWorkspacePath by just closing the tab; you cannot use this to treat the correct local request as a business return.
    const closedLocal = await browser.execute((localPath) => {
      const store = (
        window as Window & {
          __pixcodeTabStoreE2E?: {
            getState?: () => {
              tabs?: Array<{
                id: string;
                kind?: string;
                workspacePath?: string;
                workspaceIdentity?: string;
                remoteSessionId?: string;
              }>;
              closeTab?: (id: string, origin: "user-close") => void;
            };
          };
        }
      ).__pixcodeTabStoreE2E;
      const state = store?.getState?.();
      const locals = (state?.tabs ?? []).filter(
        (tab) => tab.kind === "workspace" && !tab.workspaceIdentity && !tab.remoteSessionId,
      );
      for (const tab of locals) state?.closeTab?.(tab.id, "user-close");
      return {
        closed: locals.length,
        remaining: (store?.getState?.().tabs ?? []).map((tab) => tab.workspacePath ?? ""),
        localPath,
      };
    }, DEFAULT_WORKSPACE);
    facts.closedLocalTabs = closedLocal;
    await browser.pause(1_500);
    await selectV4TaskById(taskA.taskId);
    const routingFixture = await browser.execute((identity) => {
      type Tab = {
        id: string;
        kind: string;
        workspacePath?: string;
        workspaceIdentity?: string;
        remoteSessionId?: string;
        localWorkspacePath?: string;
      };
      const store = (
        window as Window & {
          __pixcodeTabStoreE2E?: {
            getState(): { tabs: Tab[]; activeWorkspaceIdentity?: string | null };
            setState(patch: { tabs: Tab[] }): void;
          };
        }
      ).__pixcodeTabStoreE2E;
      if (!store) throw new Error("Missing TabStore fixture bridge");
      const state = store.getState();
      const remote = state.tabs.find((tab) => tab.workspaceIdentity === identity);
      if (!remote || state.activeWorkspaceIdentity !== identity)
        throw new Error("Remote workspace is not active");
      const localTabs = state.tabs.filter(
        (tab) => tab.kind === "workspace" && !tab.workspaceIdentity && !tab.remoteSessionId,
      );
      if (localTabs.length)
        throw new Error(
          "Local workspaces still exist; the negative-case precondition was not established",
        );
      store.setState({
        tabs: state.tabs.map((tab) =>
          tab.workspaceIdentity === identity ? { ...tab, localWorkspacePath: undefined } : tab,
        ),
      });
      return {
        activeIdentity: identity,
        previousLocalPath: remote.localWorkspacePath ?? null,
        localTabCount: localTabs.length,
      };
    }, taskA.identity);
    facts.withoutLocalRoutingFixture = routingFixture;
    const requestsBefore2 = await getUpstreamRequestRecordCount();
    await openModelProviderSettings();
    const withoutLocal = await runConnectivityTest("Upstream E2E", "deepseek-v4-flash");
    await browser.pause(2_000);
    const requestsAfter2 = await getUpstreamRequestRecordCount();
    const remoteLogAfter2 = await runSSHCommand(
      prepared.config,
      'F=$(ls -t ~/.pixcode/cli/log/*.jsonl | head -n1); grep -c "model.network" "$F" || true',
    );
    facts.withoutLocalWorkspace = {
      ...withoutLocal,
      localReplayRequestsDelta: requestsAfter2 - requestsBefore2,
      remoteModelNetworkDelta:
        Number.parseInt(remoteLogAfter2.stdout.trim() || "0", 10) -
        Number.parseInt(remoteLogAfter.stdout.trim() || "0", 10),
    };
    // ZCT-2112556538453495808: When only opening remote projects, the old logic reports "Local workspace is unavailable"; now the local Host
    // The conversation directory accepts the test, and the request still only goes to the local machine for playback, and there is no model request from the remote end.
    expect(withoutLocal.clicked).toBe(true);
    expect(withoutLocal.toast).toMatch(/连接成功/u);
    expect(requestsAfter2 - requestsBefore2).toBeGreaterThanOrEqual(1);
    expect(
      (facts.withoutLocalWorkspace as { remoteModelNetworkDelta: number }).remoteModelNetworkDelta,
    ).toBe(0);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Settings page back button did not appear`,
    });
    expect((await readRemoteTabSnapshot(taskA.identity)).remoteSessionId).toBe(
      taskA.remoteSessionId,
    );
  });
});
