import { BufferReader, BufferWriter, deserialize, serialize, VSBuffer } from "@pixcode/rpc";
import type { ProjectTree } from "@pixcode/services";
import { ServiceChannels } from "@pixcode/shared";
import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import { ensureUpstreamProviderForE2E } from "#e2e/helpers/upstream-provider";
import {
  clickV4Stop,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const CASE_TIMEOUT_MS = 120_000;
const PROMPT_MARKER = "E2E_SIDEBAR_STOP_STATUS_RACE";
interface SidebarIndicatorProbe {
  seenTerminal: boolean;
  loadingReappeared: boolean;
}
interface ProjectReadHold {
  requests: number[][];
  release(index: number, response: number[]): void;
  restore(): void;
}
declare global {
  interface Window {
    __sidebarProjectReadHold?: ProjectReadHold;
  }
}

describe("TSL18: Stop final state refuses to return the old project directory in transit", () => {
  afterEach(async () => {
    await browser.execute(() => window.__sidebarProjectReadHold?.restore()).catch(() => undefined);
    await restoreHandoffProbes().catch(() => undefined);
    await disposeSidebarIndicatorProbe().catch(() => undefined);
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Stop when running refresh is in progress. After the old reply packet is returned, the sidebar spinner disappears and does not rebound.", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await prepareV4ConversationE2E();
    await ensureUpstreamProviderForE2E();
    await sendV4Prompt(`E2E_SLOW_STREAM ${PROMPT_MARKER}: Reply with exactly "upstream-e2e-ok".`);
    await waitForV4Pane(
      (snapshot) =>
        snapshot.canStop && snapshot.sessionId !== null && snapshot.sessionId !== "draft",
      "TSL18 precondition request did not enter controlled streaming of a formal session",
      45_000,
    );
    const taskId = (await getV4PaneSnapshot()).sessionId!;
    await waitForTaskLoadingIndicator(
      taskId,
      true,
      "Running task did not show the sidebar spinner",
    );

    // The old membership aggregator has been retired and the old gate is no longer called by the product. Only the current directory RPC is pending,
    // Snapshots are from the real host; Controller activity and Stop commands are still delivered along the official link.
    await installHandoffRpcProbe();
    await holdProjectReads();
    const request = await waitForHeldProjectRead(0);
    const reader = new BufferReader(VSBuffer.wrap(Uint8Array.from(request)));
    const header = deserialize(reader);
    expect(header).toEqual([100, expect.any(Number), ServiceChannels.Project, "readTree"]);
    const args = deserialize(reader);
    const runningTree = await callHandoffHost<ProjectTree>(
      ServiceChannels.Project,
      "readTree",
      args,
    );
    // The project directory only holds member facts; running is provided by the Controller activity projection and should not require the directory to have status.
    expect(runningTree.tasks.find((task) => task.taskId === taskId)).toBeDefined();
    await waitForTaskLoadingIndicator(
      taskId,
      true,
      "Controlled request ended unexpectedly while the directory response was held",
    );

    await installSidebarIndicatorProbe(taskId);
    await clickV4Stop();
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "TSL18 conversation did not exit streaming after Stop",
      30_000,
    );
    await waitForTaskLoadingIndicator(
      taskId,
      false,
      "Stop terminal state did not reach the sidebar while the directory response was held",
    );

    const writer = new BufferWriter();
    serialize(writer, [201, header[1]]);
    serialize(writer, runningTree);
    await browser.execute((response) => {
      window.__sidebarProjectReadHold!.release(0, response);
      window.dispatchEvent(new Event("focus"));
    }, Array.from(writer.buffer.buffer));
    // The next round of directory requests is a barrier to the end of the old read, and there is no delay in guessing whether the old snapshot has been consumed.
    await waitForHeldProjectRead(1);
    await waitForTwoAnimationFrames();
    await waitForTaskLoadingIndicator(
      taskId,
      false,
      "A stale running directory response made the Stop spinner bounce back",
    );
    expect(await getSidebarIndicatorProbe()).toEqual({
      seenTerminal: true,
      loadingReappeared: false,
    });
    await browser.execute(() => window.__sidebarProjectReadHold!.restore());
  });
});

async function holdProjectReads() {
  await browser.execute((channel) => {
    const original = MessagePort.prototype.postMessage;
    const held = new Map<number, { port: MessagePort; data: Uint8Array }>();
    const probe: ProjectReadHold = {
      requests: [],
      release(index, response) {
        const request = held.get(index);
        if (!request) throw new Error("Missing held project read");
        held.delete(index);
        request.port.dispatchEvent(
          new MessageEvent("message", { data: Uint8Array.from(response) }),
        );
      },
      restore() {
        MessagePort.prototype.postMessage = original;
        for (const request of held.values()) original.call(request.port, request.data);
        held.clear();
        delete window.__sidebarProjectReadHold;
      },
    };
    MessagePort.prototype.postMessage = function (message: unknown, options?: unknown) {
      if (message instanceof Uint8Array) {
        const text = new TextDecoder().decode(message);
        if (text.includes(channel) && text.includes("readTree")) {
          held.set(probe.requests.length, { port: this, data: message.slice() });
          probe.requests.push(Array.from(message));
          return;
        }
      }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
    window.__sidebarProjectReadHold = probe;
    window.dispatchEvent(new Event("focus"));
  }, ServiceChannels.Project);
}
async function waitForHeldProjectRead(index: number): Promise<number[]> {
  await browser.waitUntil(
    () => browser.execute((i) => Boolean(window.__sidebarProjectReadHold?.requests[i]), index),
    {
      timeout: 30_000,
      timeoutMsg: `TSL18 did not capture real project-directory read #${index + 1}`,
    },
  );
  return browser.execute((i) => window.__sidebarProjectReadHold!.requests[i]!, index);
}

// The rotation animation has been moved to an HTML slot outside the icon and is viewed as a state style, which cannot be constrained to SVG.
async function waitForTaskLoadingIndicator(taskId: string, expected: boolean, timeoutMsg: string) {
  await browser.waitUntil(
    () =>
      browser
        .execute(
          (taskItemTestId) =>
            Boolean(
              document
                .querySelector<HTMLElement>(`[data-testid="${taskItemTestId}"]`)
                ?.querySelector(".animate-spin"),
            ),
          testId(TID_TASK_ITEM, taskId),
        )
        .then((loading) => loading === expected),
    { timeout: 30_000, timeoutMsg },
  );
}

async function installSidebarIndicatorProbe(taskId: string) {
  const installed = await browser.execute(
    (taskItemTestId) => {
      type ProbeWindow = Window & {
        __pixcodeSidebarIndicatorProbe?: SidebarIndicatorProbe & {
          observer: MutationObserver;
        };
      };
      const probeWindow = window as ProbeWindow;
      probeWindow.__pixcodeSidebarIndicatorProbe?.observer.disconnect();
      const probe = {
        seenTerminal: false,
        loadingReappeared: false,
        observer: null as unknown as MutationObserver,
      };
      const sample = () => {
        const row = document.querySelector<HTMLElement>(`[data-testid="${taskItemTestId}"]`);
        if (!row) return;
        const loading = Boolean(row.querySelector(".animate-spin"));
        if (!loading) {
          probe.seenTerminal = true;
        } else if (probe.seenTerminal) {
          probe.loadingReappeared = true;
        }
      };
      probe.observer = new MutationObserver(sample);
      probe.observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
      });
      probeWindow.__pixcodeSidebarIndicatorProbe = probe;
      sample();
      return Boolean(document.querySelector(`[data-testid="${taskItemTestId}"]`));
    },
    testId(TID_TASK_ITEM, taskId),
  );
  expect(installed).toBe(true);
}

async function getSidebarIndicatorProbe(): Promise<SidebarIndicatorProbe | null> {
  return browser.execute(() => {
    const probe = (
      window as Window & {
        __pixcodeSidebarIndicatorProbe?: SidebarIndicatorProbe;
      }
    ).__pixcodeSidebarIndicatorProbe;
    return probe
      ? {
          seenTerminal: probe.seenTerminal,
          loadingReappeared: probe.loadingReappeared,
        }
      : null;
  });
}

async function disposeSidebarIndicatorProbe() {
  await browser.execute(() => {
    type ProbeWindow = Window & {
      __pixcodeSidebarIndicatorProbe?: SidebarIndicatorProbe & {
        observer?: MutationObserver;
      };
    };
    const probeWindow = window as ProbeWindow;
    probeWindow.__pixcodeSidebarIndicatorProbe?.observer?.disconnect();
    delete probeWindow.__pixcodeSidebarIndicatorProbe;
  });
}

async function waitForTwoAnimationFrames() {
  await browser.executeAsync((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  });
}
