import { BufferReader, BufferWriter, deserialize, serialize, VSBuffer } from "@pixcode/rpc";
import { join } from "node:path";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import {
  InternalChannels,
  PlatformChannels,
  ServiceChannels,
  buildRemoteHostWorkspaceIdentity,
  parseRemoteWorkspaceIdentity,
  remoteHostIdFromWorkspaceIdentity,
} from "@pixcode/shared";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_TASK_ITEM,
  TID_WORKSPACE_FILE_TREE_PANEL,
  TID_WORKSPACE_FILE_TREE_REFRESH_BUTTON,
  TID_WORKSPACE_FILE_TREE_ROW,
  testId,
} from "@pixcode/shared/test-ids";
import type { ProjectTree } from "@pixcode/services";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { getToastMessages } from "#e2e/helpers/conversation-session-toast";
import {
  ensureProjectExpanded,
  projectSectionSelector,
  selectRemoteProjectDirectory,
  startDraftFromProject,
} from "#e2e/helpers/project-sidebar";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import {
  connectRemoteSourceFromSettings,
  disconnectRemoteSource,
  waitForDeviceStatus,
} from "#e2e/helpers/remote-project-actions";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";
import {
  getV4ConversationState,
  prepareV4ConversationE2E,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";

// RPN-18 (2026-10-20 user log regression): Click the remote task when the Source is online and there is no project session in the window, and the first connection
// Provisioning can take up to ten seconds. Clicking again during this period resulted in: Repeated connect was rejected by Main ("No renderer available yet"
// attachment"), the old click releases the shared session after the connection succeeds late, and the latest click also fails.
// RPN-19 (ZCT-2117174788253970432): During the automatic reconnection of the project after the device was restored, the navigation once created another connection when clicking the task of the same project.
// Struggle with reconnection to write tab, report project.workspace-identity-mismatch or leave the session unclaimed. Now navigate and wait for reconnection to complete and reuse.
// RPN-20: Clicking on the task during source recovery disconnection, the navigation immediately connected to the device and reported the same error; now wait for the recovery to complete and open the task.
// RPN-21: Project reconnection does not start until the navigation has established its own connection (narrow window). Verify that only one session remains after the two entries are arbitrated by owner.
// The navigation results (task, file tree) fall on the online owner, and the recycled party does not affect subsequent reading and writing.
// RPN-22: After the Source is restored, Main failed to deliver the replacement attachment. The window was always "Connecting" and the click task waited indefinitely;
// Now Main publishes the termination and disconnection of the old session. Click on the task and press the normal button to create a self-connection and open it.
// RPN-23: The same failure can also be triggered by ready timeout; the renderer processes the port later than the timeout when the replacement session has been registered.
// The navigation has found this expired session: click on the task report "Remote workspace session not found" and check the closed connection for file reading.
// RPN-24: Viewing files only blocks the file panel at the end. Old requests replaced by the last view will still be connected and bound to the directory: wait until the reconnection is completed.
// The current tab is switched back to the old directory; when the same device is connected for the first time, the connection will be taken over first, so that the latest view will report project.navigation-cancelled.
const CASE_MARKER = "E2E_RPN18_CONCURRENT_REMOTE_TASK_NAVIGATION";
const artifactDir = join(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/rpn-18-concurrent-remote-task-navigation",
);
const ERROR_TOAST = /Error:|renderer attachment|navigation-cancelled/u;
type Handler = (...args: unknown[]) => Promise<unknown>;
interface ConnectRemoteResult {
  success: boolean;
  sessionId?: string;
  error?: string;
}
/**
 * none does not deduct; all deducts the results of all calls; from-reconnect deducts the results of the first project and subsequent calls starting from the reconnection.
 * And the reconnection is stopped before it is initiated, and is released by the use case `start`. nav-first: The first project reconnection injection failed (let the tab remain disconnected,
 * The device is online); the unspecified directory connection after `armNav` is stopped before being initiated, and subsequent project reconnections are connected as usual but the result is held.
 */
type ConnectHoldMode = "none" | "all" | "from-reconnect" | "nav-first";
interface ConnectProbeCall {
  requestId: string | null;
  workspacePath: string | null;
  connectTrigger: string | null;
  sessionId: string | null;
  started: boolean;
  settled: boolean;
  injected: boolean;
}
declare global {
  interface Window {
    __rpn18ScopedPorts?: Map<string, MessagePort>;
    __rpn18ScopedPortListener?: (event: MessageEvent) => void;
    __rpn18ConnectHostRequests?: { count: number; restore(): void };
    /** The scoped port → logical session received by the renderer; records the registration sequence and is used to confirm the race premise. */
    __rpn21PortSessions?: WeakMap<MessagePort, string>;
    __rpn21SessionOrder?: string[];
    __rpn21Readdir?: { counts: Record<string, number>; restore(): void };
    /** The logical session corresponding to the scoped port closed by renderer (the port is closed when logging out of the session). */
    __rpn23ClosedPorts?: { sessions: string[]; restore(): void };
  }
  var __rpn20ReconnectedEvents: { held: number; release(): void } | undefined;
  var __rpn22PortDelivery: { failed: boolean; restore(): void } | undefined;
  var __rpn23ReadyAck:
    | { held: Array<{ sessionId: string; attachmentId: string }>; release(): void }
    | undefined;
  var __rpn18ConnectProbe:
    | {
        calls: number;
        held: number;
        entries: ConnectProbeCall[];
        armNav(): void;
        start(index: number): void;
        release(index?: number): void;
        restore(): void;
        duplicate(): Promise<unknown>;
      }
    | undefined;
}

/** Only cut off the SSH session of the Desktop (user dev), triggering a recoverable disconnection after the Source transmission is interrupted. */
async function severDesktopSshSessions(container: string): Promise<void> {
  const script = [
    "target_uid=$(id -u dev)",
    'for d in /proc/[0-9]*; do p=${d#/proc/}; [ "$p" = 1 ] && continue',
    "c=$(tr '\\0' ' ' < \"$d/cmdline\" 2>/dev/null) || continue; case \"$c\" in *sshd*) ;; *) continue;; esac",
    'uid=$(awk \'/^Uid:/ {print $2}\' "$d/status"); [ "$uid" = "$target_uid" ] || continue',
    'parent=$(awk \'{print $4}\' "$d/stat"); kill -9 "$p" 2>/dev/null',
    '[ "$parent" != 1 ] && kill -9 "$parent" 2>/dev/null; done; true',
  ].join("; ");
  await execInRemoteContainer(container, ["sh", "-c", script], { user: "0" });
}

/**
 * Hold Main and send RemoteSessionReconnected to the window: Source has come back online and the port of the replacement session has been pushed to
 * renderer, tab still retains the old id, and the sidebar is still "Connecting". Provisioning before upgrading on WSL is very long, and the window is lengthened here.
 */
async function holdSessionReconnectedEvents() {
  await browser.electron.execute((electron, channel) => {
    globalThis.__rpn20ReconnectedEvents?.release();
    const held: Array<() => void> = [];
    const restores = electron.BrowserWindow.getAllWindows().map(({ webContents }) => {
      const original = webContents.send;
      webContents.send = (sent: string, ...args: unknown[]) => {
        if (sent !== channel) return original.call(webContents, sent, ...args);
        held.push(() => original.call(webContents, sent, ...args));
      };
      return () => {
        webContents.send = original;
      };
    });
    globalThis.__rpn20ReconnectedEvents = {
      get held() {
        return held.length;
      },
      release() {
        for (const restore of restores) restore();
        for (const send of held.splice(0)) send();
        delete globalThis.__rpn20ReconnectedEvents;
      },
    };
  }, PlatformChannels.RemoteSessionReconnected);
}

/**
 * Let Main fail the next time it delivers the scoped port to the window, simulating the renderer attachment when Source resumes and replaces.
 * Delivery/readiness failure (e.g. renderer busy causing ready timeout). Only affects the next delivery.
 */
async function failNextScopedPortDelivery() {
  await browser.electron.execute((electron, channel) => {
    globalThis.__rpn22PortDelivery?.restore();
    const restores = electron.BrowserWindow.getAllWindows().map(({ webContents }) => {
      const original = webContents.postMessage;
      webContents.postMessage = function (sent: string, ...args: unknown[]) {
        const delivery = globalThis.__rpn22PortDelivery;
        if (sent === channel && delivery && !delivery.failed) {
          delivery.failed = true;
          throw new Error("E2E injected scoped port delivery failure");
        }
        return Reflect.apply(original, webContents, [sent, ...args]);
      } as typeof original;
      return () => {
        webContents.postMessage = original;
      };
    });
    globalThis.__rpn22PortDelivery = {
      failed: false,
      restore() {
        for (const restore of restores) restore();
        delete globalThis.__rpn22PortDelivery;
      },
    };
  }, InternalChannels.ScopedServicePort);
}

const restoreScopedPortDelivery = () =>
  browser.electron.execute(() => globalThis.__rpn22PortDelivery?.restore());

/**
 * Hold the first replacement session ready ACK received by Main, and hand it to Main when the use case is released: the port is delivered as usual, and the renderer is registered.
 * Main presses ready first to give up the replacement when timeout occurs, and ACK arrives later. Simulates a busy renderer and processes the port later than the timeout.
 */
async function holdCandidateReadyAck(previousSessionId: string) {
  await browser.electron.execute(
    (electron, channel, previous) => {
      globalThis.__rpn23ReadyAck?.release();
      const ipc = electron.ipcMain;
      const listeners = ipc.listeners(channel) as Array<(...args: unknown[]) => void>;
      const held: Array<{ sessionId: string; attachmentId: string }> = [];
      const heldArgs: unknown[][] = [];
      const wrapper = (...args: unknown[]) => {
        const payload = args[1] as { sessionId?: string; attachmentId?: string } | undefined;
        if (heldArgs.length === 0 && payload?.sessionId && payload.sessionId !== previous) {
          held.push({ sessionId: payload.sessionId, attachmentId: payload.attachmentId ?? "" });
          heldArgs.push(args);
          return;
        }
        for (const listener of listeners) listener(...args);
      };
      ipc.removeAllListeners(channel);
      ipc.on(channel, wrapper);
      globalThis.__rpn23ReadyAck = {
        held,
        release() {
          ipc.removeListener(channel, wrapper);
          for (const listener of listeners) ipc.on(channel, listener);
          for (const args of heldArgs.splice(0))
            for (const listener of listeners) listener(...args);
          delete globalThis.__rpn23ReadyAck;
        },
      };
    },
    InternalChannels.ScopedServicePortReady,
    previousSessionId,
  );
}

const heldReadyAcks = () =>
  browser.electron.execute(() => [...(globalThis.__rpn23ReadyAck?.held ?? [])]);
const releaseReadyAck = () => browser.electron.execute(() => globalThis.__rpn23ReadyAck?.release());

/** Record the scoped ports of which logical sessions the renderer has closed: logging out of the session will close its ports. */
async function watchClosedScopedPorts() {
  await browser.execute(() => {
    window.__rpn23ClosedPorts?.restore();
    const original = MessagePort.prototype.close;
    const sessions: string[] = [];
    MessagePort.prototype.close = function () {
      const sessionId = window.__rpn21PortSessions?.get(this);
      if (sessionId) sessions.push(sessionId);
      Reflect.apply(original, this, []);
    };
    window.__rpn23ClosedPorts = {
      sessions,
      restore() {
        MessagePort.prototype.close = original;
        delete window.__rpn23ClosedPorts;
      },
    };
  });
}

const closedPortSessions = () =>
  browser.execute(() => [...(window.__rpn23ClosedPorts?.sessions ?? [])]);

const heldReconnectedEvents = () =>
  browser.electron.execute(() => globalThis.__rpn20ReconnectedEvents?.held ?? 0);
const releaseReconnectedEvents = () =>
  browser.electron.execute(() => globalThis.__rpn20ReconnectedEvents?.release());

/** Record the remote scoped port received by the renderer, so that the use case can write the historical task fixture remotely (without sending a model request). */
async function captureScopedPorts() {
  await browser.execute((channel) => {
    const ports = new Map<string, MessagePort>();
    const portSessions = new WeakMap<MessagePort, string>();
    const sessionOrder: string[] = [];
    const listener = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; workspaceIdentity?: string; sessionId?: string }
        | undefined;
      if (data?.type !== channel || !event.ports[0]) return;
      if (data.workspaceIdentity) ports.set(data.workspaceIdentity, event.ports[0]);
      if (data.sessionId) {
        portSessions.set(event.ports[0], data.sessionId);
        if (!sessionOrder.includes(data.sessionId)) sessionOrder.push(data.sessionId);
      }
    };
    window.__rpn18ScopedPorts = ports;
    window.__rpn21PortSessions = portSessions;
    window.__rpn21SessionOrder = sessionOrder;
    window.__rpn18ScopedPortListener = listener;
    window.addEventListener("message", listener);
  }, InternalChannels.ScopedServicePort);
}

let fixtureRequestId = -18_000;
async function callRemoteFixture<T>(
  identity: string,
  channel: string,
  command: string,
  args: unknown[],
): Promise<T> {
  const id = fixtureRequestId--;
  const writer = new BufferWriter();
  serialize(writer, [100, id, channel, command]);
  serialize(writer, args);
  const prefixes = [201, 202, 203].map((type) => {
    const prefix = new BufferWriter();
    serialize(prefix, [type, id]);
    return Array.from(prefix.buffer.buffer);
  });
  const reply = await browser.execute(
    (workspaceIdentity, request, signatures) => {
      const port = window.__rpn18ScopedPorts?.get(workspaceIdentity);
      if (!port) throw new Error(`Scoped port unavailable: ${workspaceIdentity}`);
      return new Promise<number[]>((resolve) => {
        const receive = (event: MessageEvent) => {
          if (
            !(event.data instanceof Uint8Array) ||
            !signatures.some((prefix) => prefix.every((byte, index) => event.data[index] === byte))
          )
            return;
          port.removeEventListener("message", receive);
          resolve(Array.from(event.data));
        };
        port.addEventListener("message", receive);
        port.postMessage(Uint8Array.from(request));
      });
    },
    identity,
    Array.from(writer.buffer.buffer),
    prefixes,
  );
  const reader = new BufferReader(VSBuffer.wrap(Uint8Array.from(reply)));
  const header = deserialize(reader) as [number, number];
  const body = deserialize(reader);
  if (header[0] !== 201) throw new Error(typeof body === "string" ? body : body.message);
  return body as T;
}

/** Empty createSession is just a draft; use public history import to create a formal task remotely and do not send model requests. */
async function createRemoteHistoryTask(target: {
  workspacePath: string;
  workspaceIdentity: string;
  projectId: string;
}): Promise<string> {
  const created = await callRemoteFixture<{ session: { sessionId: string } }>(
    target.workspaceIdentity,
    ServiceChannels.PixCodeAgent,
    "createSession",
    [
      {
        ...target,
        persistence: "immediate",
        importedHistory: {
          source: "claudeCode",
          title: `${CASE_MARKER}${target.workspacePath}`,
          messages: [
            { role: "user", content: CASE_MARKER },
            { role: "assistant", content: "Fixture ready" },
          ],
        },
      },
    ],
  );
  const taskId = created.session.sessionId;
  await callRemoteFixture(target.workspaceIdentity, ServiceChannels.PixCodeTask, "resumeTask", [
    { taskId, workspacePath: target.workspacePath, workspaceIdentity: target.workspaceIdentity },
  ]);
  return taskId;
}

/**
 * ConnectRemote that wraps Main: counts the number of renderer initiations; when held, the real connection is completed as usual, and only the returned result is held.
 * Simulate the long wait of first connection provisioning. Each call has an independent barrier: `release(i)` only releases the i-th time,
 * If no parameters are passed, all will be released and will not be held later. `duplicate` replays once with the window context of the first request and the new requestId
 * Real ConnectRemote, simulates concurrent connections of another portal during the first connection (not counting renderer times).
 */
async function installConnectProbe(options: { hold: ConnectHoldMode }) {
  await browser.electron.execute(
    (electron, channel, mode) => {
      globalThis.__rpn18ConnectProbe?.restore();
      const handlers = (electron.ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })
        ._invokeHandlers;
      const original = handlers.get(channel);
      if (!original) throw new Error("Remote connection handler is unavailable");
      const starts: Array<() => void> = [];
      const releases: Array<() => void> = [];
      let releasedAll = false;
      let holding = mode === "all";
      let navArmed = false;
      let injectedReconnectFailure = false;
      let firstArgs: unknown[] | undefined;
      const probe = {
        calls: 0,
        held: 0,
        entries: [] as ConnectProbeCall[],
        armNav() {
          navArmed = true;
        },
        start(index: number) {
          starts[index]?.();
        },
        release(index?: number) {
          if (index !== undefined) return releases[index]?.();
          releasedAll = true;
          // Only the held call has start, and the array has gaps; forEach skips the gaps.
          for (const gates of [starts, releases]) gates.forEach((release) => release());
        },
        restore() {
          probe.release();
          handlers.set(channel, original);
          delete globalThis.__rpn18ConnectProbe;
        },
        duplicate() {
          if (!firstArgs) throw new Error("No ConnectRemote request to replay");
          const [event, payload] = firstArgs;
          return original(event, {
            ...(payload as Record<string, unknown>),
            requestId: crypto.randomUUID(),
          });
        },
      };
      handlers.set(channel, async (...args) => {
        probe.calls++;
        firstArgs ??= args;
        const payload = (args[1] ?? {}) as {
          requestId?: string;
          workspacePath?: string;
          connectTrigger?: string;
        };
        const reconnect = payload.connectTrigger === "reconnect";
        holding ||= mode === "from-reconnect" && reconnect;
        const hold = holding && !releasedAll;
        const entry: ConnectProbeCall = {
          requestId: payload.requestId ?? null,
          workspacePath: payload.workspacePath ?? null,
          connectTrigger: payload.connectTrigger ?? null,
          sessionId: null,
          started: false,
          settled: false,
          injected: false,
        };
        const index = probe.entries.push(entry) - 1;
        // The first project reconnection of nav-first failed directly: the tab remained disconnected, the device remained online, and the sidebar did not have "Connecting".
        if (mode === "nav-first" && reconnect && !injectedReconnectFailure) {
          injectedReconnectFailure = true;
          Object.assign(entry, { injected: true, started: true, settled: true });
          return { success: false, error: "E2E injected reconnect failure" };
        }
        const barrier = new Promise<void>((resolve) => {
          releases[index] = resolve;
        });
        const holdStart =
          mode === "nav-first"
            ? navArmed && !reconnect && !releasedAll
            : hold && reconnect && mode === "from-reconnect";
        const holdResult = mode === "nav-first" ? reconnect && !releasedAll : hold;
        // Main pushes the session to the renderer store before returning the results; when only the results are returned, the later navigation will directly reuse it.
        // The reconnection is stopped before being initiated, and the two connections will be in transit at the same time like long provisioning when the navigation also initiates the connection and then releases it.
        if (holdStart)
          await new Promise<void>((resolve) => {
            starts[index] = resolve;
          });
        entry.started = true;
        const [result] = await Promise.allSettled([original(...args)]);
        if (result.status === "fulfilled")
          entry.sessionId = (result.value as ConnectRemoteResult | undefined)?.sessionId ?? null;
        entry.settled = true;
        probe.held++;
        if (holdResult) await barrier;
        if (result.status === "rejected") throw result.reason;
        return result.value;
      });
      globalThis.__rpn18ConnectProbe = probe;
    },
    PlatformChannels.ConnectRemote,
    options.hold,
  );
}

const connectProbe = () =>
  browser.electron.execute(() => ({
    calls: globalThis.__rpn18ConnectProbe?.calls ?? 0,
    held: globalThis.__rpn18ConnectProbe?.held ?? 0,
    entries: globalThis.__rpn18ConnectProbe?.entries ?? [],
  }));

/** Wait until the first call that meets the conditions; when settled, it also requires that the real connection has been completed and returns its sessionId. */
async function waitForConnectCall(
  match: (entry: ConnectProbeCall, index: number) => boolean,
  timeoutMsg: string,
  options: { settled?: boolean } = {},
): Promise<{ index: number; sessionId: string | null }> {
  let found: { index: number; sessionId: string | null } | undefined;
  await browser.waitUntil(
    async () => {
      const { entries } = await connectProbe();
      const index = entries.findIndex(match);
      const entry = entries[index];
      if (!entry || (options.settled && !entry.settled)) return false;
      if (options.settled && !entry.sessionId)
        throw new Error(`${timeoutMsg}: connection failed ${JSON.stringify(entry)}`);
      found = { index, sessionId: entry.sessionId };
      return true;
    },
    { timeout: 120_000, interval: 100, timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}` },
  );
  return found!;
}

const startConnect = (index: number) =>
  browser.electron.execute((_electron, i) => globalThis.__rpn18ConnectProbe?.start(i), index);
const releaseConnect = (index: number) =>
  browser.electron.execute((_electron, i) => globalThis.__rpn18ConnectProbe?.release(i), index);
const armNavHold = () => browser.electron.execute(() => globalThis.__rpn18ConnectProbe?.armNav());
const readSessionOrder = () => browser.execute(() => [...(window.__rpn21SessionOrder ?? [])]);

/** Use the "reconnect workspace" request of mobile phone remote control: the desktop renderer uses the same reconnect helper to initiate project reconnection. */
async function requestWorkspaceReconnectFromMobile(workspaceKey: string) {
  await browser.electron.execute(
    (electron, channel, key) => {
      for (const win of electron.BrowserWindow.getAllWindows())
        if (!win.isDestroyed())
          win.webContents.send(channel, {
            requestId: `e2e-rpn21-${Date.now()}`,
            workspaceKey: key,
          });
    },
    PlatformChannels.WebRemoteControlReconnectWorkspace,
    workspaceKey,
  );
}

/** According to the scoped port statistics of the file tree, which logical session readdir is taking. */
async function countReaddirBySession() {
  await browser.execute((channel) => {
    window.__rpn21Readdir?.restore();
    const original = MessagePort.prototype.postMessage;
    const counts: Record<string, number> = {};
    MessagePort.prototype.postMessage = function (message: unknown, options?: unknown) {
      if (message instanceof Uint8Array) {
        const text = new TextDecoder().decode(message);
        if (text.includes(channel) && text.includes("readdir")) {
          const sessionId = window.__rpn21PortSessions?.get(this) ?? "unknown";
          counts[sessionId] = (counts[sessionId] ?? 0) + 1;
        }
      }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
    window.__rpn21Readdir = {
      counts,
      restore() {
        MessagePort.prototype.postMessage = original;
        delete window.__rpn21Readdir;
      },
    };
  }, ServiceChannels.File);
}

const readReaddirCounts = () => browser.execute(() => ({ ...window.__rpn21Readdir?.counts }));

async function waitForFileTreeRow(path: string, timeoutMsg: string, timeout = 30_000) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (rowTestId) =>
          Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
            (element) => element.dataset.testid === rowTestId,
          ),
        testId(TID_WORKSPACE_FILE_TREE_ROW, path),
      ),
    { timeout, interval: 200, timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}` },
  );
}

async function clickFileTreeRow(path: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (rowTestId) => {
          const row = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
            (element) => element.dataset.testid === rowTestId,
          );
          row?.click();
          return Boolean(row);
        },
        testId(TID_WORKSPACE_FILE_TREE_ROW, path),
      ),
    { timeout: 10_000, timeoutMsg: `${CASE_MARKER}: file tree has no clickable row ${path}` },
  );
}

/** The hover layer will intercept WebDriver clicks and view file button press DOM clicks. */
const clickProjectFilesButton = (path: string) =>
  browser.execute((selector) => {
    const button = document.querySelector<HTMLElement>(
      `${selector} [data-testid="virtual-project-files"]`,
    );
    button?.click();
    return Boolean(button);
  }, projectSectionSelector(path));

/** Count the connectHost requests issued by the sidebar navigation as a confirmation signal that "subsequent clicks have reached the connection stage". */
async function countConnectHostRequests() {
  await browser.execute((channel) => {
    const original = MessagePort.prototype.postMessage;
    const counter = {
      count: 0,
      restore() {
        MessagePort.prototype.postMessage = original;
        delete window.__rpn18ConnectHostRequests;
      },
    };
    MessagePort.prototype.postMessage = function (message: unknown, options?: unknown) {
      if (message instanceof Uint8Array) {
        const text = new TextDecoder().decode(message);
        if (text.includes(channel) && text.includes("connectHost")) counter.count++;
      }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
    window.__rpn18ConnectHostRequests = counter;
  }, ServiceChannels.RemoteProjects);
}

const connectHostRequests = () =>
  browser.execute(() => window.__rpn18ConnectHostRequests?.count ?? 0);

/** The Main log of this run (including Host forwarding log) is sorted and spliced ​​by file name. */
async function readMainLogLines(): Promise<string[]> {
  const directory = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR);
  if (!directory) throw new Error(`${CASE_MARKER}: missing the current Main log directory`);
  const files = (await readdir(directory)).filter((name) => name.endsWith(".log")).sort();
  const contents = await Promise.all(files.map((name) => readFile(join(directory, name), "utf8")));
  // Remove the empty string at the end: The number of lines is often used as the baseline for "new logs after". Counting an extra line will miss the first one that follows.
  return contents.join("").split("\n").filter(Boolean);
}

async function waitForMainLog(
  fromLine: number,
  pattern: RegExp,
  timeoutMsg: string,
  timeout = 60_000,
): Promise<void> {
  await browser.waitUntil(
    async () => (await readMainLogLines()).slice(fromLine).some((line) => pattern.test(line)),
    { timeout, interval: 50, timeoutMsg },
  );
}

/** Closing the project tab will release the logical session in the window; when the Host returns to 0 sessions, the next click will complete the first connection. */
async function closeWorkspaceTabs(identities: string[]) {
  const fromLine = (await readMainLogLines()).length;
  let releasesSession = false;
  for (const identity of identities) {
    releasesSession ||= Boolean((await readRemoteTabSnapshot(identity)).remoteSessionId);
    await browser.execute((workspaceIdentity) => {
      const store = (
        window as Window & {
          __pixcodeTabStoreE2E?: {
            getState(): {
              tabs: Array<{ id: string; workspaceIdentity?: string }>;
              closeTab(id: string, origin?: "user-close"): void;
            };
          };
        }
      ).__pixcodeTabStoreE2E;
      const tab = store
        ?.getState()
        .tabs.find((item) => item.workspaceIdentity === workspaceIdentity);
      if (!store || !tab) throw new Error(`Missing remote workspace tab: ${workspaceIdentity}`);
      store.getState().closeTab(tab.id, "user-close");
    }, identity);
    await browser.waitUntil(
      async () => (await readRemoteTabSnapshot(identity)).workspaceIdentity === null,
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: remote project tab did not close ${identity}`,
      },
    );
  }
  // When the previous use case failed, a disconnected tab without a session might be left. If you close it without releasing the session, there will be no log.
  if (!releasesSession) return;
  await waitForMainLog(
    fromLine,
    /reason=remote-session-disposed, .*logicalSessions=0/u,
    `${CASE_MARKER}: Host still has a logical session after the tab closed`,
  );
}

/** Each scenario starts independently: close the remaining project tabs, and confirm that there is no logical session in the Host's latest topology window. */
async function resetRemoteTabs(identities: string[]) {
  const open: string[] = [];
  for (const identity of identities)
    if ((await readRemoteTabSnapshot(identity)).workspaceIdentity === identity) open.push(identity);
  if (open.length > 0) await closeWorkspaceTabs(open);
  const topology = (await readMainLogLines())
    .filter((line) => /window Host topology, reason=/u.test(line))
    .at(-1);
  expect(topology).toMatch(/logicalSessions=0/u);
}

async function expectNoErrorToasts() {
  expect((await getToastMessages()).filter((text) => ERROR_TOAST.test(text))).toEqual([]);
}

/** It will be returned when the task is opened or an error message appears; the error message is reported before the "task is not opened", and the failure reason is directly readable. */
async function waitForTaskOpenedWithoutError(taskId: string, timeoutMsg: string) {
  await browser.waitUntil(
    async () =>
      (await getV4ConversationState()).taskId === taskId ||
      (await getToastMessages()).some((text) => ERROR_TOAST.test(text)),
    { timeout: 60_000, interval: 200, timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}` },
  );
  await expectNoErrorToasts();
}

async function saveArtifact(name: string) {
  await mkdir(artifactDir, { recursive: true });
  await browser.saveScreenshot(join(artifactDir, name));
}

describe(`${CASE_MARKER}: concurrently open remote tasks on the same device while a connection is in flight`, () => {
  const projectA = { path: "", identity: "", taskId: "" };
  const projectB = { path: "", identity: "", taskId: "" };

  before(async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    [projectA.path, projectB.path] = config.workspacePaths as [string, string];
    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    await captureScopedPorts();
    const connected = await connectSSHWorkspace({
      caseMarker: CASE_MARKER,
      config,
      workspacePath: projectA.path,
    });
    if (!connected.workspaceIdentity)
      throw new Error(`${CASE_MARKER}: project A is missing identity`);
    projectA.identity = connected.workspaceIdentity;
    const hostId = remoteHostIdFromWorkspaceIdentity(projectA.identity);
    if (!hostId) throw new Error(`${CASE_MARKER}: could not resolve the device from identity`);
    await installHandoffRpcProbe();
    // The Chinese alternative below matches the zh-CN locale resource.
    await selectTaskOrganizeMode(["项目", "Project"]);

    // Second project on the same device: Host reuses sessions on a per-device basis for connections in unspecified directories, sharing the same connection across project connections.
    await $('[data-testid="project-section"]').moveTo();
    await $('[data-testid="virtual-project-add"]').click();
    await $('[data-testid="virtual-project-name"]').waitForDisplayed();
    await $('[data-testid="virtual-project-device"]').click();
    await $(`[role="option"][data-device-id=${JSON.stringify(hostId)}]`).click();
    await selectRemoteProjectDirectory(projectB.path);
    await $('[data-testid="virtual-project-name"]').setValue(projectB.path.split("/").at(-1)!);
    await $('[data-testid="virtual-project-save"]').click();
    await $('[data-testid="project-folder-trust-confirm"]').waitForDisplayed();
    await $('[data-testid="project-folder-trust-confirm"]').click();
    await ensureProjectExpanded(projectB.path);
    // Remote project drafts are recorded according to the workspace identity; when only the path is passed, the helper will wait for the wrong draft key.
    projectB.identity = buildRemoteHostWorkspaceIdentity(hostId, projectB.path);
    await startDraftFromProject(projectB.path, { workspaceIdentity: projectB.identity });
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: projectB.identity,
      expectedPath: projectB.path,
    });

    const tree = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
      { hostId },
    ]);
    for (const project of [projectA, projectB]) {
      const entry = tree.projects.find((item) =>
        item.roots.some((root) => root.rootPath === project.path),
      );
      if (!entry) throw new Error(`${CASE_MARKER}: could not find remote project ${project.path}`);
      project.taskId = await createRemoteHistoryTask({
        workspacePath: project.path,
        workspaceIdentity: project.identity,
        projectId: entry.id,
      });
    }

    // Reproduce the scene: the Source remains online, only close the project tab and release the logical session in the window;
    // Do not automatically disconnect to prevent automatic recovery from mixing in additional connections when the Source comes back online.
    await closeWorkspaceTabs([projectA.identity, projectB.identity]);
    for (const project of [projectA, projectB]) {
      await ensureProjectExpanded(project.path);
      await $(`[data-testid="${testId(TID_TASK_ITEM, project.taskId)}"]`).waitForDisplayed({
        timeout: 30_000,
      });
    }
    await countConnectHostRequests();
  });

  afterEach(async function () {
    await releaseReconnectedEvents().catch(() => undefined);
    await restoreScopedPortDelivery().catch(() => undefined);
    await releaseReadyAck().catch(() => undefined);
    await browser.execute(() => window.__rpn23ClosedPorts?.restore()).catch(() => undefined);
    const probe = await connectProbe().catch((error) => String(error));
    const sessions = await browser
      .execute(() => ({
        order: [...(window.__rpn21SessionOrder ?? [])],
        readdir: { ...window.__rpn21Readdir?.counts },
      }))
      .catch((error) => String(error));
    await browser.execute(() => window.__rpn21Readdir?.restore()).catch(() => undefined);
    const caseName = (this.currentTest?.title.match(/^[\w-]+/u)?.[0] ?? "case").toLowerCase();
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      join(artifactDir, `${caseName}-sessions.json`),
      JSON.stringify({ probe, sessions }, null, 2),
    );
    await browser.electron
      .execute(() => globalThis.__rpn18ConnectProbe?.restore())
      .catch(() => undefined);
    if (this.currentTest?.state !== "failed") return;
    const name = (this.currentTest.title.match(/^[\w-]+/u)?.[0] ?? "case").toLowerCase();
    await saveArtifact(`${name}-failure.png`);
    await writeFile(join(artifactDir, `${name}-failure.txt`), await $("body").getText());
    await writeFile(
      join(artifactDir, `${name}-connect-probe.json`),
      JSON.stringify(probe, null, 2),
    );
  });

  after(async () => {
    await browser
      .execute(() => window.__rpn18ConnectHostRequests?.restore())
      .catch(() => undefined);
    await browser
      .execute(() => {
        if (window.__rpn18ScopedPortListener)
          window.removeEventListener("message", window.__rpn18ScopedPortListener);
      })
      .catch(() => undefined);
    await restoreHandoffProbes();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  /** After the first click completes the real connection, hold the result, and then click the second task; assert that the connection is only once and the latest click takes over. */
  async function clickTwiceDuringFirstConnect(first: typeof projectA, second: typeof projectA) {
    await installConnectProbe({ hold: "all" });
    const requestsBefore = await connectHostRequests();
    await clickTestIdByDom(testId(TID_TASK_ITEM, first.taskId));
    await browser.waitUntil(async () => (await connectProbe()).held === 1, {
      timeout: 120_000,
      timeoutMsg: `${CASE_MARKER}: the first click did not finish a real connection`,
    });
    await clickTestIdByDom(testId(TID_TASK_ITEM, second.taskId));
    await browser.waitUntil(async () => (await connectHostRequests()) >= requestsBefore + 2, {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: the second click did not reach the connection stage`,
    });
    // Negative observation window: The old implementation will send ConnectRemote again immediately after connectHost returns.
    await browser.pause(2_000);
    expect((await connectProbe()).calls).toBe(1);

    await browser.electron.execute(() => globalThis.__rpn18ConnectProbe?.release());
    const opened = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: second.identity,
      expectedPath: second.path,
    });
    expect(opened.remoteSessionId).toBeTruthy();
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === second.taskId,
      `${CASE_MARKER}: the last clicked task did not open`,
      60_000,
    );
    return opened;
  }

  it("RPN-18a When connecting to the same task during the first connection: only connect once, no error message, the task is opened and the connection is not released by old clicks", async function () {
    this.timeout(10 * 60_000);
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    const opened = await clickTwiceDuringFirstConnect(projectA, projectA);
    await saveArtifact("rpn-18a-task-opened.png");
    // The old implementation would release the shared session here with the replaced click; hold it for a while to make sure the session is not recycled.
    await browser.pause(3_000);
    expect((await readRemoteTabSnapshot(projectA.identity)).remoteSessionId).toBe(
      opened.remoteSessionId,
    );
    expect((await connectProbe()).calls).toBe(1);
    await expectNoErrorToasts();
  });

  it("RPN-18b During the first connection, first click on item A and then click on item B of the same device: only connect once, B is opened and the connection is not released by A.", async function () {
    this.timeout(10 * 60_000);
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    const opened = await clickTwiceDuringFirstConnect(projectA, projectB);
    await saveArtifact("rpn-18b-task-opened.png");
    await browser.pause(3_000);
    expect((await readRemoteTabSnapshot(projectB.identity)).remoteSessionId).toBe(
      opened.remoteSessionId,
    );
    // The replaced A cannot bind its own directory through a shared connection.
    expect((await readRemoteTabSnapshot(projectA.identity)).remoteSessionId).toBeNull();
    expect((await connectProbe()).calls).toBe(1);
    await expectNoErrorToasts();
  });

  it("DRS-RR-11 During the first connection provisioning, another entrance joins the same session: waiting for the same result, no attachment is reported.", async function () {
    this.timeout(10 * 60_000);
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    await installConnectProbe({ hold: "none" });
    const fromLine = (await readMainLogLines()).length;
    await clickTestIdByDom(testId(TID_TASK_ITEM, projectA.taskId));
    // Host has reported connection = Main route has been established, the first synchronization and the first attachment have not yet been completed.
    await waitForMainLog(
      fromLine,
      /window Host topology, reason=remote-connected/u,
      `${CASE_MARKER}: the first click did not establish a remote connection`,
      120_000,
    );
    const duplicate = (await browser.electron.execute(
      async () => await globalThis.__rpn18ConnectProbe?.duplicate(),
    )) as ConnectRemoteResult;
    expect(duplicate).toMatchObject({ success: true });

    const opened = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: projectA.identity,
      expectedPath: projectA.path,
    });
    expect(duplicate.sessionId).toBe(opened.remoteSessionId);
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === projectA.taskId,
      `${CASE_MARKER}: task did not open`,
      60_000,
    );
    await saveArtifact("drs-rr-11-task-opened.png");

    // Evidence boundary: The join of the repeated connect must complete earlier than the first synchronization, otherwise the "no attachment yet" window is not hit.
    const lines = (await readMainLogLines()).slice(fromLine);
    const connected = lines.flatMap((line, index) =>
      /window Host topology, reason=remote-connected/u.test(line) ? [index] : [],
    );
    const synced = lines.findIndex((line) =>
      /\[provider-provisioning\] Environment sync completed/u.test(line),
    );
    expect(connected.length).toBeGreaterThanOrEqual(2);
    if (synced < 0 || connected[1]! > synced) {
      throw new Error(
        `${CASE_MARKER}: the duplicate connect happened after the first sync completed, missing the first-connect window; conclusion invalid`,
      );
    }
    expect(lines.some((line) => /尚无可用 renderer attachment/u.test(line))).toBe(false);
    await browser.pause(3_000);
    expect((await readRemoteTabSnapshot(projectA.identity)).remoteSessionId).toBe(
      opened.remoteSessionId,
    );
    await expectNoErrorToasts();
  });

  /**
   * Reproduction site: A's tab has been disconnected, and Renderer automatically reconnects to A after the device comes back online. The probe stops reconnection before it is initiated, simulating WSL
   * Provisioning's long wait: the tab does not have an owner yet, and the sidebar displays "Connecting". Returns the index in the probe for this reconnection.
   */
  async function holdProjectReconnect(project: typeof projectA) {
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    // Tab stops in draft: Clicking on a task must actually switch focus to see whether the task is open.
    await startDraftFromProject(project.path, { workspaceIdentity: project.identity });
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: project.identity,
      expectedPath: project.path,
    });
    const sourceId = parseRemoteWorkspaceIdentity(project.identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: could not resolve Source from identity`);
    await disconnectRemoteSource(sourceId, CASE_MARKER, {
      workspaceIdentities: [project.identity],
    });
    const disconnected = await readRemoteTabSnapshot(project.identity);
    expect(disconnected.workspaceIdentity).toBe(project.identity);
    expect(disconnected.remoteSessionId).toBeNull();

    await installConnectProbe({ hold: "from-reconnect" });
    const fromLine = (await readMainLogLines()).length;
    await connectRemoteSourceFromSettings(sourceId, CASE_MARKER);
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    const pending = await waitForConnectCall(
      (entry) => entry.connectTrigger === "reconnect" && entry.workspacePath === project.path,
      `Did not reconnect automatically after the device came online: ${project.path}`,
    );
    expect((await readRemoteTabSnapshot(project.identity)).remoteSessionId).toBeNull();
    // When the settings page connects to the device, a temporary session with no specified directory will be created and released immediately; wait for it to be released before clicking again.
    // Avoid mistaking "navigation join temporary session" for "navigation join temporary session". The old session before disconnection is in closed state
    // Staying on the Host cannot be judged by returning the session number to zero.
    await browser.waitUntil(
      async () => {
        const settings = (await connectProbe()).entries.slice(0, pending.index);
        const disposed = (await readMainLogLines())
          .slice(fromLine)
          .filter((line) => /window Host topology, reason=remote-session-disposed/u.test(line));
        return settings.every((entry) => entry.settled) && disposed.length >= settings.length;
      },
      {
        timeout: 60_000,
        interval: 200,
        timeoutMsg: `${CASE_MARKER}: the temporary session from the settings-page connection was not released`,
      },
    );
    return pending.index;
  }

  /** Negative observation window after clicking on the task: Before the navigation connection is completed, the device cannot be connected or another connection cannot be established. */
  async function clickTaskAndExpectWaiting(project: typeof projectA) {
    // Expanded items may also read connections; counting only covers after click.
    await ensureProjectExpanded(project.path);
    const requestsBefore = await connectHostRequests();
    const callsBefore = (await connectProbe()).calls;
    await clickTestIdByDom(testId(TID_TASK_ITEM, project.taskId));
    // The old implementation connectHost immediately after clicking, and create another connection without specifying the directory when the session is not found.
    await browser.pause(3_000);
    expect(await connectHostRequests()).toBe(requestsBefore);
    expect((await connectProbe()).calls).toBe(callsBefore);
    await expectNoErrorToasts();
  }

  async function expectSingleSession(project: typeof projectA, owner: string) {
    await browser.pause(3_000);
    expect((await readRemoteTabSnapshot(project.identity)).remoteSessionId).toBe(owner);
    const topology = (await readMainLogLines())
      .filter((line) => /window Host topology, reason=/u.test(line))
      .at(-1);
    expect(topology).toMatch(/logicalSessions=1/u);
    await expectNoErrorToasts();
  }

  it("RPN-19 Click the task of the same project when the project is reconnected: Navigate to wait for the reconnection to be completed and reuse it, without establishing another connection, the task will be opened", async function () {
    this.timeout(10 * 60_000);
    const pendingIndex = await holdProjectReconnect(projectA);
    await clickTaskAndExpectWaiting(projectA);

    await startConnect(pendingIndex);
    const reconnect = await waitForConnectCall(
      (_entry, index) => index === pendingIndex,
      "Project A reconnect did not finish a real connection",
      { settled: true },
    );
    await releaseConnect(reconnect.index);
    await waitForTaskOpenedWithoutError(
      projectA.taskId,
      "Task did not open after the reconnect completed",
    );
    await saveArtifact("rpn-19-task-opened.png");
    // Only one connection was reconnected in the whole process: the navigation reused it after waking up and did not issue ConnectRemote.
    expect((await connectProbe()).entries.slice(pendingIndex + 1)).toEqual([]);
    await expectSingleSession(projectA, reconnect.sessionId!);
  });

  it("RPN-20 Source can recover click-on tasks during disconnection: do not connect the device during recovery, and reuse and replace the session to open the task after recovery.", async function () {
    this.timeout(10 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    await startDraftFromProject(projectB.path, { workspaceIdentity: projectB.identity });
    const before = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: projectB.identity,
      expectedPath: projectB.path,
    });
    await installConnectProbe({ hold: "none" });
    await holdSessionReconnectedEvents();
    const fromLine = (await readMainLogLines()).length;
    await severDesktopSshSessions(container);
    // The host automatically recovers and pushes the port of the generation session to the renderer. The generation event is held: the device is online and the task is visible.
    await waitForMainLog(
      fromLine,
      /renderer attachment ready, .*reason=source-server-reconnected/u,
      `${CASE_MARKER}: Host did not recover automatically after the transfer was interrupted`,
      120_000,
    );
    await browser.waitUntil(async () => (await heldReconnectedEvents()) > 0, {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: did not hold the generation-change event`,
    });
    // Recoverable disconnection retains the old ID on the tab and other generation events; being cleared means that the disconnection is terminated, and the premise is not established.
    // The session replacement has been registered, and the project row is displayed online when attached, and tasks can be clicked, but the owner of the tab has not yet been retrieved.
    expect((await readRemoteTabSnapshot(projectB.identity)).remoteSessionId).toBe(
      before.remoteSessionId,
    );

    await clickTaskAndExpectWaiting(projectB);
    await releaseReconnectedEvents();
    let recovered: string | null | undefined;
    await browser.waitUntil(
      async () => {
        recovered = (await readRemoteTabSnapshot(projectB.identity)).remoteSessionId;
        return Boolean(recovered && recovered !== before.remoteSessionId);
      },
      {
        timeout: 60_000,
        interval: 200,
        timeoutMsg: `${CASE_MARKER}: project B did not recover after the generation change`,
      },
    );
    await waitForTaskOpenedWithoutError(
      projectB.taskId,
      "Task did not open after recovery completed",
    );
    await saveArtifact("rpn-20-task-opened.png");
    // The session after navigation reuse and replacement did not issue ConnectRemote.
    expect((await connectProbe()).calls).toBe(0);
    await expectSingleSession(projectB, recovered!);
  });

  /** After the project tab is connected, actively disconnect the device on the settings page: the tab is retained but has no owner, and the device is offline. Return source id. */
  async function disconnectProjectTab(project: typeof projectA) {
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    await startDraftFromProject(project.path, { workspaceIdentity: project.identity });
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: project.identity,
      expectedPath: project.path,
    });
    const sourceId = parseRemoteWorkspaceIdentity(project.identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: could not resolve Source from identity`);
    await disconnectRemoteSource(sourceId, CASE_MARKER, {
      workspaceIdentities: [project.identity],
    });
    expect((await readRemoteTabSnapshot(project.identity)).remoteSessionId).toBeNull();
    return sourceId;
  }

  it("RPN-21b Navigation self-built connection is written first, and the project is reconnected and then given up: check that the file falls on the online owner, and the file tree is still readable after recycling", async function () {
    this.timeout(10 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const dir = `${projectA.path}/E2E_RPN21_DIR`;
    await execInRemoteContainer(container, [
      "sh",
      "-c",
      `mkdir -p '${dir}' && echo ok > '${dir}/inner.txt' && echo ok > '${projectA.path}/E2E_RPN21_ROOT.txt'`,
    ]);
    const sourceId = await disconnectProjectTab(projectA);
    await installConnectProbe({ hold: "nav-first" });
    const fromLine = (await readMainLogLines()).length;
    await connectRemoteSourceFromSettings(sourceId, CASE_MARKER);
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    // Automatic reconnection after the device comes online fails to be injected: the key leaves the collection, the tab still has no owner, and the device is online.
    // Root's renderer log is not written to the disk, and is based on the probe record; even if the navigation catches up with this failure, it just waits for it to end.
    await waitForConnectCall(
      (entry) => entry.injected,
      "Automatic reconnect did not end with the injected failure",
    );
    expect((await readRemoteTabSnapshot(projectA.identity)).remoteSessionId).toBeNull();
    // Setting up a page connection will create a temporary session in an unspecified directory and release it immediately; check the file after it is released to avoid navigating to join it.
    await browser.waitUntil(
      async () => {
        const settings = (await connectProbe()).entries.filter(
          (entry) => !entry.connectTrigger && !entry.injected,
        );
        const disposed = (await readMainLogLines())
          .slice(fromLine)
          .filter((line) => /window Host topology, reason=remote-session-disposed/u.test(line));
        return settings.every((entry) => entry.settled) && disposed.length >= settings.length;
      },
      {
        timeout: 60_000,
        interval: 200,
        timeoutMsg: `${CASE_MARKER}: the temporary session from the settings-page connection was not released`,
      },
    );

    await countReaddirBySession();
    await armNavHold();
    await ensureProjectExpanded(projectA.path);
    // The view file button of a single root project directly opens the file tree; the hover layer will intercept WebDriver clicks and press DOM clicks.
    expect(await clickProjectFilesButton(projectA.path)).toBe(true);
    // The navigation has passed two waiting gates (there was no reconnection in progress at that time) and stopped before the self-established connection was initiated.
    const nav = await waitForConnectCall(
      (entry) => !entry.connectTrigger && !entry.injected && !entry.started,
      "Viewing files did not initiate a self-built connection",
    );
    // Narrow window: The navigation self-established connection has been started, and the project reconnection in the same directory will not be started until another entry.
    await requestWorkspaceReconnectFromMobile(projectA.identity);
    const reconnect = await waitForConnectCall(
      (entry, index) => index > nav.index && entry.connectTrigger === "reconnect",
      "Project reconnect did not finish a real connection",
      { settled: true },
    );
    await browser.waitUntil(async () => (await readSessionOrder()).includes(reconnect.sessionId!), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: reconnect session was not registered with the renderer`,
    });
    await startConnect(nav.index);
    const navCall = await waitForConnectCall(
      (_entry, index) => index === nav.index,
      "Navigation self-built connection did not finish",
      { settled: true },
    );
    await browser.waitUntil(
      async () =>
        (await readRemoteTabSnapshot(projectA.identity)).remoteSessionId === navCall.sessionId,
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: navigation did not write the tab owner first`,
      },
    );
    // Race premise: the reconnected session is registered to the renderer first, and the navigation session is registered later but written to the tab first.
    const order = await readSessionOrder();
    expect(order.indexOf(reconnect.sessionId!)).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(reconnect.sessionId!)).toBeLessThan(order.indexOf(navCall.sessionId!));
    const panel = $(`[data-testid="${TID_WORKSPACE_FILE_TREE_PANEL}"]`);
    await panel.waitForDisplayed({ timeout: 60_000 });
    await waitForFileTreeRow(
      `${projectA.path}/E2E_RPN21_ROOT.txt`,
      "File tree did not show the remote file",
    );
    const beforeYield = await readReaddirCounts();
    await saveArtifact("rpn-21b-files-before-yield.png");

    const yieldLine = (await readMainLogLines()).length;
    await releaseConnect(reconnect.index);
    await waitForMainLog(
      yieldLine,
      /window Host topology, reason=remote-session-disposed, .*logicalSessions=1/u,
      `${CASE_MARKER}: reconnect did not yield and reclaim its own session`,
      60_000,
    );
    expect((await readRemoteTabSnapshot(projectA.identity)).remoteSessionId).toBe(
      navCall.sessionId,
    );
    // The recycled reconnection session cannot affect the file tree: subdirectories are expanded and new files after refresh are read.
    await clickFileTreeRow(dir);
    await waitForFileTreeRow(
      `${dir}/inner.txt`,
      "Expanding the subdirectory after yielding read no content",
    );
    await execInRemoteContainer(container, [
      "sh",
      "-c",
      `echo ok > '${projectA.path}/E2E_RPN21_AFTER.txt'`,
    ]);
    await clickTestIdByDom(TID_WORKSPACE_FILE_TREE_REFRESH_BUTTON);
    await waitForFileTreeRow(
      `${projectA.path}/E2E_RPN21_AFTER.txt`,
      "Refreshing after yielding did not read the new file",
    );
    const afterYield = await readReaddirCounts();
    await saveArtifact("rpn-21b-files-after-yield.png");
    await writeFile(
      join(artifactDir, "rpn-21b-readdir.json"),
      JSON.stringify(
        { reconnect: reconnect.sessionId, nav: navCall.sessionId, order, beforeYield, afterYield },
        null,
        2,
      ),
    );
    await expectSingleSession(projectA, navCall.sessionId!);
    // After giving up, the file tree is only read by the online owner, and the recycled reconnection session is no longer used.
    expect(afterYield[reconnect.sessionId!] ?? 0).toBe(beforeYield[reconnect.sessionId!] ?? 0);
  });

  it("RPN-22 Source Click on the task after the recovery fails: the recovery failure is handled as a normal click, and the task is opened", async function () {
    this.timeout(10 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    await startDraftFromProject(projectB.path, { workspaceIdentity: projectB.identity });
    const before = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: projectB.identity,
      expectedPath: projectB.path,
    });
    await installConnectProbe({ hold: "none" });
    const fromLine = (await readMainLogLines()).length;
    await failNextScopedPortDelivery();
    await severDesktopSshSessions(container);
    // The Host has automatically restored the Source, but Main failed to hand over the replacement session to the window and can only recycle this replacement session.
    await waitForMainLog(
      fromLine,
      /Source reconnect attachment failed/u,
      `${CASE_MARKER}: recovery generation change did not end with the injected failure`,
      120_000,
    );
    await restoreScopedPortDelivery();
    await saveArtifact("rpn-22-recovery-failed.png");

    // spec §7: After the recovery fails, it will be processed as a normal click - the click task should establish a self-connection and open it, and cannot wait for recovery in transit.
    await ensureProjectExpanded(projectB.path);
    await clickTestIdByDom(testId(TID_TASK_ITEM, projectB.taskId));
    await waitForTaskOpenedWithoutError(
      projectB.taskId,
      "The clicked task did not open after the recovery generation change failed",
    );
    await saveArtifact("rpn-22-task-opened.png");
    const owner = (await readRemoteTabSnapshot(projectB.identity)).remoteSessionId;
    expect(owner).toBeTruthy();
    expect(owner).not.toBe(before.remoteSessionId);
    await expectSingleSession(projectB, owner!);
  });

  /**
   * Cut off SSH, let the replacement session be recycled by Main due to ready timeout after the renderer is registered, and then give the ACK to Main.
   * Not asserting release results here: Fixed pre-fix failures reported by subsequent navigation assertions as user-visible symptoms.
   */
  async function failReconnectWithLateReadyAck(project: typeof projectA) {
    const container = readRemoteDockerContainer(CASE_MARKER);
    await execInRemoteContainer(container, [
      "sh",
      "-c",
      `echo ok > '${project.path}/E2E_RPN23_ROOT.txt'`,
    ]);
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    await startDraftFromProject(project.path, { workspaceIdentity: project.identity });
    const before = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: project.identity,
      expectedPath: project.path,
    });
    const fromLine = (await readMainLogLines()).length;
    await watchClosedScopedPorts();
    await holdCandidateReadyAck(before.remoteSessionId!);
    await severDesktopSshSessions(container);
    await waitForMainLog(
      fromLine,
      /renderer attachment ready timeout/u,
      `${CASE_MARKER}: generation-change session did not end with the ready timeout`,
      120_000,
    );
    await waitForMainLog(
      fromLine,
      /Source reconnect attachment failed/u,
      `${CASE_MARKER}: recovery generation change did not end with the timeout failure`,
    );
    const [ack] = await heldReadyAcks();
    if (!ack)
      throw new Error(
        `${CASE_MARKER}: renderer did not register the generation-change session; race precondition not met`,
      );
    expect(await readSessionOrder()).toContain(ack.sessionId);
    const lateAckLine = (await readMainLogLines()).length;
    await releaseReadyAck();
    await waitForMainLog(
      lateAckLine,
      /ignore stale renderer attachment ready/u,
      `${CASE_MARKER}: Main did not handle the late ready`,
    );
    // The renderer closes its port when logging out of the session, which is a signal that the window is released; if it is not released, it continues to the navigation assertion.
    await browser
      .waitUntil(async () => (await closedPortSessions()).includes(ack.sessionId), {
        timeout: 5_000,
        interval: 50,
      })
      .catch(() => undefined);
    return { previous: before.remoteSessionId!, candidate: ack.sessionId };
  }

  it("RPN-23a generation session has been registered but ready is later than timeout: the first time you click on the task, the connection will be created and opened.", async function () {
    this.timeout(10 * 60_000);
    const { previous, candidate } = await failReconnectWithLateReadyAck(projectB);
    await saveArtifact("rpn-23-recovery-failed.png");

    await ensureProjectExpanded(projectB.path);
    await clickTestIdByDom(testId(TID_TASK_ITEM, projectB.taskId));
    await waitForTaskOpenedWithoutError(
      projectB.taskId,
      "The first clicked task did not open after the late ready",
    );
    await saveArtifact("rpn-23-task-opened.png");
    const owner = (await readRemoteTabSnapshot(projectB.identity)).remoteSessionId;
    expect(owner).toBeTruthy();
    expect([previous, candidate]).not.toContain(owner);
    expect(await closedPortSessions()).toContain(candidate);
    await expectSingleSession(projectB, owner!);
  });

  it("RPN-23b The replacement session has been registered but ready is later than the timeout: View the file to create a self-connection, and the invalid session is not read.", async function () {
    this.timeout(10 * 60_000);
    const { previous, candidate } = await failReconnectWithLateReadyAck(projectB);

    await countReaddirBySession();
    await ensureProjectExpanded(projectB.path);
    expect(await clickProjectFilesButton(projectB.path)).toBe(true);
    await waitForFileTreeRow(
      `${projectB.path}/E2E_RPN23_ROOT.txt`,
      "Viewing files after the late ready did not read the remote file",
      60_000,
    );
    await saveArtifact("rpn-23-files-opened.png");
    expect((await readReaddirCounts())[candidate] ?? 0).toBe(0);
    const owner = (await readRemoteTabSnapshot(projectB.identity)).remoteSessionId;
    expect(owner).toBeTruthy();
    expect([previous, candidate]).not.toContain(owner);
    expect(await closedPortSessions()).toContain(candidate);
    await expectSingleSession(projectB, owner!);
  });

  /** Negative observation after the old view expires: no device is connected, no tab switching, no error is prompted, and the file tree is still the last item. */
  async function expectStaleFilesIgnored(latest: typeof projectA, file: string, requests: number) {
    await browser.pause(3_000);
    expect(await connectHostRequests()).toBe(requests);
    expect((await readRemoteTabSnapshot(latest.identity)).activeWorkspaceIdentity).toBe(
      latest.identity,
    );
    await waitForFileTreeRow(
      `${latest.path}/${file}`,
      "File tree is still not the later project after the old view was invalidated",
    );
    await expectNoErrorToasts();
  }

  it("RPN-24a View its files while the project is reconnecting, and then view another project: After the reconnection is completed, the old view is not connected and tabs are not switched.", async function () {
    this.timeout(10 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const file = "E2E_RPN24A_ROOT.txt";
    await execInRemoteContainer(container, ["sh", "-c", `echo ok > '${projectB.path}/${file}'`]);
    const pendingIndex = await holdProjectReconnect(projectA);

    await ensureProjectExpanded(projectA.path);
    const requestsBefore = await connectHostRequests();
    const callsBefore = (await connectProbe()).calls;
    expect(await clickProjectFilesButton(projectA.path)).toBe(true);
    // Premise: A's view stops waiting for reconnection and no device is connected.
    await browser.pause(3_000);
    expect(await connectHostRequests()).toBe(requestsBefore);
    expect((await connectProbe()).calls).toBe(callsBefore);

    // B No tab: View the file and build a self-connection; the from-reconnect mode holds the result and releases it separately after it is completed.
    await ensureProjectExpanded(projectB.path);
    expect(await clickProjectFilesButton(projectB.path)).toBe(true);
    const nav = await waitForConnectCall(
      (entry, index) => index > pendingIndex && !entry.connectTrigger,
      "Viewing B files did not initiate a connection",
      { settled: true },
    );
    await releaseConnect(nav.index);
    await waitForFileTreeRow(`${projectB.path}/${file}`, "B file tree did not open", 60_000);
    const requestsAfterB = await connectHostRequests();

    await startConnect(pendingIndex);
    const reconnect = await waitForConnectCall(
      (_entry, index) => index === pendingIndex,
      "Project A reconnect did not finish a real connection",
      { settled: true },
    );
    await releaseConnect(reconnect.index);
    await browser.waitUntil(
      async () =>
        (await readRemoteTabSnapshot(projectA.identity)).remoteSessionId === reconnect.sessionId,
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: project A reconnect did not write back to the tab`,
      },
    );
    // Old implementation: After A's view wakes up, connectHost and bind, switch the current tab back to A and create a new draft.
    await expectStaleFilesIgnored(projectB, file, requestsAfterB);
    await saveArtifact("rpn-24a-latest-files-kept.png");
  });

  it("RPN-24b During the first connection, first check the files of A and then the files of the same device B: only connect once, the file tree of B is opened, and there is no error prompt.", async function () {
    this.timeout(10 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const file = "E2E_RPN24B_ROOT.txt";
    await execInRemoteContainer(container, ["sh", "-c", `echo ok > '${projectB.path}/${file}'`]);
    await resetRemoteTabs([projectA.identity, projectB.identity]);
    await installConnectProbe({ hold: "all" });

    const requestsBefore = await connectHostRequests();
    await ensureProjectExpanded(projectA.path);
    expect(await clickProjectFilesButton(projectA.path)).toBe(true);
    await browser.waitUntil(async () => (await connectProbe()).held === 1, {
      timeout: 120_000,
      timeoutMsg: `${CASE_MARKER}: viewing A files did not finish a real connection`,
    });
    await ensureProjectExpanded(projectB.path);
    expect(await clickProjectFilesButton(projectB.path)).toBe(true);
    await browser.waitUntil(async () => (await connectHostRequests()) >= requestsBefore + 2, {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: viewing B files did not reach the connection stage`,
    });
    await browser.pause(2_000);
    // Prerequisite: B joins A's in-transit connection without sending another ConnectRemote.
    expect((await connectProbe()).calls).toBe(1);

    await browser.electron.execute(() => globalThis.__rpn18ConnectProbe?.release());
    // Old implementation: A takes over the connection first and binds A. B reports project.navigation-cancelled and the file tree is not opened.
    await waitForFileTreeRow(
      `${projectB.path}/${file}`,
      "The latest viewed file tree did not open",
      60_000,
    );
    await expectStaleFilesIgnored(projectB, file, await connectHostRequests());
    expect((await readRemoteTabSnapshot(projectA.identity)).workspaceIdentity).toBeNull();
    expect((await connectProbe()).calls).toBe(1);
    await saveArtifact("rpn-24b-latest-files-opened.png");
  });
});
