import { describe, expect, it, vi } from "vitest";
import { pixcodeProtocolMethods } from "@pixcode/shared";
import {
  createProtocolOffPeakPort,
  OFF_PEAK_CREATE_BOUND_SESSION_CHECK_ERROR,
  OFF_PEAK_CREATE_FROM_OFF_PEAK_RUN_ERROR,
  OFF_PEAK_CREATE_IN_BOUND_SESSION_ERROR,
} from "../src/pixcode-protocol/offpeak-port.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { createSessionRecordForV4, closeSession } from "../src/pixcode-protocol/server-operations.js";
import type { PixCodeAppOptions } from "../src/app/types.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";

it.each([
  { enabled: true, preference: false, expected: true },
  { enabled: false, preference: true, expected: true },
  { enabled: false, preference: false, expected: false },
])("The agreement factory reserves the ability to assemble access control during idle time: %j", async ({ enabled, preference, expected }) => {
  let appOptions: PixCodeAppOptions | undefined;
  const server = new PixCodeProtocolAgentServer({
    createPixCodeApp: (options) => {
      appOptions = options;
      return createFakeApp(options);
    },
  });
  const context = (server as unknown as { context: PixCodeProtocolAgentServerContext }).context;
  context.appRuntimePreferences.offPeakToolEnabled = preference;
  const result = await createSessionRecordForV4(context, {
    workspace: { workspacePath: "/fixture", workspaceKey: "/fixture" },
    offPeakToolEnabled: enabled,
  });
  try {
    expect(Boolean(appOptions?.offPeakPort)).toBe(expected);
    if (expected) {
      const requestClient = vi.spyOn(context, "requestClient").mockResolvedValue({ tasks: [] });
      await expect(appOptions!.offPeakPort!.list({ sessionId: result.sessionId })).resolves.toEqual(
        [],
      );
      expect(requestClient).toHaveBeenCalledWith(
        pixcodeProtocolMethods.offPeakList,
        {},
        expect.anything(),
      );
    }
  } finally {
    await closeSession(context, { sessionId: result.sessionId });
  }
});

const protocolTask = {
  offPeakTaskId: "offpeak-1",
  title: "Refactor utils",
  status: "queued" as const,
  queuePosition: 3,
  createdAt: 1_700_000_000_000,
};

function contextOf(params: {
  requestClient: ReturnType<typeof vi.fn>;
  session?: Record<string, unknown>;
}): PixCodeProtocolAgentServerContext {
  return {
    requestClient: params.requestClient,
    sessions: new Map(params.session ? [["session-1", params.session]] : []),
  } as unknown as PixCodeProtocolAgentServerContext;
}

/** Binding guards go to offPeak/list first; by default, an empty list is returned, allowing the create path to pass through. */
function requestClientWith(
  handlers: Partial<Record<string, (params: unknown) => unknown>>,
  listed: Array<Record<string, unknown>> = [],
) {
  return vi.fn(async (method: string, params?: unknown) => {
    if (method === pixcodeProtocolMethods.offPeakList) return { tasks: listed };
    const handler = handlers[method];
    if (!handler) throw new Error(`unexpected method ${method}`);
    return handler(params);
  });
}

describe("createProtocolOffPeakPort", () => {
  it("Refuse to dispatch OffPeakCreate (D49-2) again in turn during idle time, and do not call offPeak/create", async () => {
    const requestClient = vi.fn();
    const port = createProtocolOffPeakPort(
      contextOf({
        requestClient,
        session: { activeOffPeakTaskId: "offpeak-parent", app: {} },
      }),
    );

    await expect(
      port.create({ title: "nested", prompt: "nested" }, { sessionId: "session-1" }),
    ).rejects.toThrow(OFF_PEAK_CREATE_FROM_OFF_PEAK_RUN_ERROR);
    expect(requestClient).not.toHaveBeenCalled();
  });

  it("Automation executes turn and releases OffPeakCreate (D49-3: does not check activeAutomationId, does not check cron binding)", async () => {
    const requestClient = requestClientWith({
      [pixcodeProtocolMethods.offPeakCreate]: () => ({ ok: true, task: protocolTask }),
    });
    const port = createProtocolOffPeakPort(
      contextOf({
        requestClient,
        session: { activeAutomationId: "automation-parent", app: {} },
      }),
    );

    await expect(
      port.create({ title: "scheduled derivation", prompt: "nightly digest" }, { sessionId: "session-1" }),
    ).resolves.toEqual({ ok: true, task: protocolTask });
    // Contrary to automation-port: do not check cron binding (cron wheel spawns idle tasks as D49-3 combination gameplay),
    // The only authority for amplification protection is the server-side account quota.
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCheckTaskBinding,
      expect.anything(),
      expect.anything(),
    );
  });

  it("create transparently transmits explicit input parameters + binds the current session (D50), does not inject the session running state, and does not freeze the session title (D49-4/5)", async () => {
    const setCustomSessionTitle = vi.fn(async () => undefined);
    const requestClient = requestClientWith({
      [pixcodeProtocolMethods.offPeakCreate]: () => ({ ok: true, task: protocolTask }),
    });
    const port = createProtocolOffPeakPort(
      contextOf({
        requestClient,
        session: {
          app: {
            getModel: () => "builtin:pixcode/GLM-5",
            getMode: () => "yolo",
            getThoughtLevel: () => "nothink",
            setCustomSessionTitle,
          },
          traceContext: { traceId: "trace-1" },
        },
      }),
    );

    await port.create({ title: "Refactor utils", prompt: "do it" }, { sessionId: "session-1" });
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.offPeakCreate,
      { title: "Refactor utils", prompt: "do it", boundSessionId: "session-1" },
      expect.anything(),
    );
    expect(setCustomSessionTitle).not.toHaveBeenCalled();
  });

  it("When this session is bound to an unfinished idle task, it refuses to be re-established, and offPeak/create (D50) is not called.", async () => {
    const requestClient = requestClientWith(
      { [pixcodeProtocolMethods.offPeakCreate]: () => ({ ok: true, task: protocolTask }) },
      [{ ...protocolTask, status: "running", sessionId: "session-1" }],
    );
    const port = createProtocolOffPeakPort(contextOf({ requestClient, session: { app: {} } }));

    await expect(
      port.create({ title: "again", prompt: "again" }, { sessionId: "session-1" }),
    ).rejects.toThrow(OFF_PEAK_CREATE_IN_BOUND_SESSION_ERROR);
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.offPeakCreate,
      expect.anything(),
      expect.anything(),
    );
  });

  it("Release when the bound task is finalized or belongs to another session (D50: one-time task, can be rebuilt after running)", async () => {
    const requestClient = requestClientWith(
      { [pixcodeProtocolMethods.offPeakCreate]: () => ({ ok: true, task: protocolTask }) },
      [
        {
          ...protocolTask,
          offPeakTaskId: "offpeak-done",
          status: "completed",
          sessionId: "session-1",
        },
        {
          ...protocolTask,
          offPeakTaskId: "offpeak-other",
          status: "queued",
          sessionId: "session-2",
        },
      ],
    );
    const port = createProtocolOffPeakPort(contextOf({ requestClient, session: { app: {} } }));

    await expect(
      port.create({ title: "again", prompt: "again" }, { sessionId: "session-1" }),
    ).resolves.toEqual({ ok: true, task: protocolTask });
  });

  it("The binding query failed fail-closed and the creation was not released.", async () => {
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.offPeakList) throw new Error("db locked");
      return { ok: true, task: protocolTask };
    });
    const port = createProtocolOffPeakPort(contextOf({ requestClient, session: { app: {} } }));

    await expect(
      port.create({ title: "t", prompt: "p" }, { sessionId: "session-1" }),
    ).rejects.toThrow(OFF_PEAK_CREATE_BOUND_SESSION_CHECK_ERROR);
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.offPeakCreate,
      expect.anything(),
      expect.anything(),
    );
  });

  it("ok:false determines the joint transparent transmission classification as it is, and does not downgrade it to an exception.", async () => {
    const failure = {
      ok: false,
      failureStage: "ticket_request",
      errorCategory: "quota_3103",
      errorCode: "3103",
    };
    const requestClient = requestClientWith({
      [pixcodeProtocolMethods.offPeakCreate]: () => failure,
    });
    const port = createProtocolOffPeakPort(contextOf({ requestClient }));

    await expect(port.create({ title: "t", prompt: "p" })).resolves.toEqual(failure);
  });

  it("list passes through offPeak/list and maps the minimum snapshot", async () => {
    const requestClient = vi.fn(async () => ({ tasks: [protocolTask] }));
    const port = createProtocolOffPeakPort(contextOf({ requestClient }));

    await expect(port.list()).resolves.toEqual([
      {
        offPeakTaskId: "offpeak-1",
        title: "Refactor utils",
        status: "queued",
        queuePosition: 3,
        sessionId: undefined,
        createdAt: 1_700_000_000_000,
      },
    ]);
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.offPeakList,
      {},
      expect.anything(),
    );
  });
});

it.each([false, true])("idle task list carries its own workspace according to the negotiated capability: %s", async (enabled) => {
  const workspace = { workspaceKey: "/tasks/b", workspacePath: "/tasks/b" };
  const requestClient = vi.fn(async () => ({ tasks: [] }));
  const port = createProtocolOffPeakPort(
    {
      requestClient,
      sessionWorkspaceRoutingEnabled: enabled,
    } as unknown as PixCodeProtocolAgentServerContext,
    () =>
      ({ workspace }) as import("../src/pixcode-protocol/server-types.js").PixCodeProtocolSessionRecord,
  );
  await port.list({ sessionId: "session-b" });
  expect(requestClient).toHaveBeenCalledWith(
    pixcodeProtocolMethods.offPeakList,
    enabled ? { workspace } : {},
    expect.anything(),
  );
});
