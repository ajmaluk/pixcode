import { describe, expect, it, vi } from "vitest";
import { AutomationCreateLimitError, isAutomationCreateLimitError } from "@pixcode/contracts";
import { AUTOMATION_CREATE_LIMIT_ERROR_CODE, pixcodeProtocolMethods } from "@pixcode/shared";
import {
  AUTOMATION_CREATE_BOUND_SESSION_CHECK_ERROR,
  AUTOMATION_CREATE_FROM_AUTOMATION_RUN_ERROR,
  AUTOMATION_CREATE_IN_BOUND_SESSION_ERROR,
  createProtocolAutomationPort,
} from "../src/pixcode-protocol/automation-port.js";
import {
  ProtocolRequestError,
  type PixCodeProtocolAgentServerContext,
} from "../src/pixcode-protocol/server-types.js";

describe("createProtocolAutomationPort", () => {
  it("Reject CronCreate again in automation execution turn and do not call automation/create", async () => {
    const requestClient = vi.fn();
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map([
        [
          "session-1",
          {
            activeAutomationId: "automation-parent",
            app: {
              runtime: {
                getSessionModelSelection: () => ({ providerId: "zai-api", modelId: "GLM-5" }),
              },
              getModel: () => "zai-api/GLM-5",
              getMode: () => "yolo",
              getThoughtLevel: () => "nothink",
              setCustomSessionTitle: vi.fn(async () => undefined),
            },
            traceContext: { traceId: "trace-session-1" },
          },
        ],
      ]),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(
      port.create(
        {
          cron: "*/5 * * * *",
          delayMinutes: null,
          prompt: "nested",
          title: "nested",
        },
        { sessionId: "session-1" },
      ),
    ).rejects.toThrow(AUTOMATION_CREATE_FROM_AUTOMATION_RUN_ERROR);
    expect(requestClient).not.toHaveBeenCalled();
  });

  it("Refuse to CronCreate again in a session that has been assigned to a scheduled task (according to targetTaskId), and do not call automation/create", async () => {
    // Bugfix regression: Desktop interactive input is directly connected to the CLI, bypassing the toolDenylist injection of the host adapter; the user is in an already owned
    // When input continues in the scheduled task session, CronCreate will still be registered. Here, when creating the entry, press targetTaskId to completely reject it.
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCheckTaskBinding) {
        return { bound: true };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map([
        [
          "session-1",
          {
            app: {
              runtime: { getSessionModelSelection: () => undefined },
              getModel: () => undefined,
              getMode: () => undefined,
              getThoughtLevel: () => undefined,
              setCustomSessionTitle: vi.fn(async () => undefined),
            },
            traceContext: { traceId: "trace-session-1" },
          },
        ],
      ]),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(
      port.create(
        {
          cron: "*/5 * * * *",
          delayMinutes: null,
          prompt: "create another one for me",
          title: "create another one for me",
        },
        { sessionId: "session-1" },
      ),
    ).rejects.toThrow(AUTOMATION_CREATE_IN_BOUND_SESSION_ERROR);
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCheckTaskBinding,
      { targetTaskId: "session-1" },
      expect.anything(),
    );
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationList,
      expect.anything(),
      expect.anything(),
    );
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.anything(),
      expect.anything(),
    );
  });

  it.each([undefined, "yolo", "guarded"] as const)(
    "ordinary session creating an automation keeps the explicit mode %s and does not migrate unset values",
    async (mode) => {
      const requestClient = vi.fn(async (method: string) => {
        if (method === pixcodeProtocolMethods.automationCheckTaskBinding) return { bound: false };
        if (method === pixcodeProtocolMethods.automationCreate) {
          return {
            automation: {
              automationId: "automation-new",
              title: "remind me every 5 minutes",
              cronExpr: "*/5 * * * *",
              prompt: "remind me",
              enabled: true,
              lifecycleStatus: "active" as const,
              runCount: 0,
              recurring: true,
              mode,
            },
          };
        }
        throw new Error(`unexpected method ${method}`);
      });
      const port = createProtocolAutomationPort({
        requestClient,
        sessions: new Map([
          [
            "session-1",
            {
              app: {
                runtime: { getSessionModelSelection: () => undefined },
                getModel: () => undefined,
                getMode: () => mode,
                getThoughtLevel: () => undefined,
                setCustomSessionTitle: vi.fn(async () => undefined),
              },
              traceContext: { traceId: "trace-session-1" },
            },
          ],
        ]),
      } as unknown as PixCodeProtocolAgentServerContext);

      await expect(
        port.create(
          {
            cron: "*/5 * * * *",
            delayMinutes: null,
            prompt: "remind me",
            title: "remind me every 5 minutes",
          },
          { sessionId: "session-1" },
        ),
      ).resolves.toEqual(expect.objectContaining({ automationId: "automation-new", mode }));
      expect(requestClient).toHaveBeenCalledWith(
        pixcodeProtocolMethods.automationCreate,
        expect.objectContaining({ targetTaskId: "session-1", ...(mode ? { mode } : {}) }),
        expect.anything(),
      );
      expect(requestClient).not.toHaveBeenCalledWith(
        pixcodeProtocolMethods.automationList,
        expect.anything(),
        expect.anything(),
      );
    },
  );

  it("CronCreate, CronUpdate and CronList transparently transmit interval carrier and retain authoritative scheduleRule", async () => {
    const minuteRule = {
      unit: "minute" as const,
      interval: 200,
      hour: 10,
      minute: 30,
      anchorAt: 1_700_000_000_000,
    };
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCheckTaskBinding) return { bound: false };
      if (method === pixcodeProtocolMethods.automationCreate) {
        return {
          automation: {
            automationId: "automation-interval",
            title: "remind me every 200 minutes",
            cronExpr: "* * * * *",
            prompt: "remind me",
            enabled: true,
            lifecycleStatus: "active" as const,
            runCount: 0,
            recurring: true,
            scheduleRule: minuteRule,
          },
        };
      }
      if (method === pixcodeProtocolMethods.automationUpdate) {
        return {
          automation: {
            automationId: "automation-interval",
            title: "remind me at minute 49 of every 200 hours",
            cronExpr: "49 * * * *",
            prompt: "remind me",
            enabled: true,
            lifecycleStatus: "active" as const,
            runCount: 0,
            recurring: true,
            scheduleRule: {
              unit: "hourly" as const,
              interval: 200,
              hour: 0,
              minute: 49,
              anchorAt: 1_700_000_060_000,
            },
          },
        };
      }
      if (method === pixcodeProtocolMethods.automationList) {
        return {
          automations: [
            {
              automationId: "automation-interval",
              title: "remind me at minute 49 of every 200 hours",
              cronExpr: "49 * * * *",
              prompt: "remind me",
              enabled: true,
              lifecycleStatus: "active" as const,
              runCount: 0,
              recurring: true,
              scheduleRule: {
                unit: "hourly" as const,
                interval: 200,
                hour: 0,
                minute: 49,
                anchorAt: 1_700_000_060_000,
              },
            },
          ],
        };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map([
        [
          "session-1",
          {
            app: {
              runtime: { getSessionModelSelection: () => undefined },
              getModel: () => undefined,
              getMode: () => undefined,
              getThoughtLevel: () => undefined,
              setCustomSessionTitle: vi.fn(async () => undefined),
            },
            traceContext: { traceId: "trace-session-1" },
          },
        ],
      ]),
    } as unknown as PixCodeProtocolAgentServerContext);

    const created = await port.create(
      {
        cron: "* * * * *",
        delayMinutes: null,
        prompt: "remind me",
        title: "remind me every 200 minutes",
        intervalUnit: "minute",
        interval: 200,
      },
      { sessionId: "session-1" },
    );
    const updated = await port.update({
      id: "automation-interval",
      cron: "49 * * * *",
      intervalUnit: "hourly",
      interval: 200,
    });
    const listed = await port.list();

    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.objectContaining({
        intervalUnit: "minute",
        interval: 200,
        recurring: true,
      }),
      expect.anything(),
    );
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationUpdate,
      expect.objectContaining({
        intervalUnit: "hourly",
        interval: 200,
        recurring: true,
        maxRuns: null,
      }),
      expect.anything(),
    );
    expect(created.scheduleRule).toEqual(minuteRule);
    expect(updated.scheduleRule).toMatchObject({ unit: "hourly", interval: 200, minute: 49 });
    expect(listed[0]?.scheduleRule).toMatchObject({ unit: "hourly", interval: 200, minute: 49 });
  });

  it("Inject the pushback target of the current Bot turn into automation/create. Ordinary model input cannot be specified by yourself.", async () => {
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCheckTaskBinding) return { bound: false };
      if (method === pixcodeProtocolMethods.automationCreate) {
        return {
          automation: {
            automationId: "automation-bot",
            title: "Bot daily report",
            cronExpr: "0 9 * * *",
            prompt: "generate the daily report",
            enabled: true,
            lifecycleStatus: "active" as const,
            runCount: 0,
            recurring: true,
          },
        };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const botDeliveryTarget = {
      provider: "feishu" as const,
      botId: "bot-feishu",
      providerUserId: "chat-1",
      chatType: "group" as const,
    };
    const port = createProtocolAutomationPort(
      { requestClient, sessions: new Map() } as unknown as PixCodeProtocolAgentServerContext,
      () =>
        ({
          activeBotDeliveryTarget: botDeliveryTarget,
          app: {
            runtime: { getSessionModelSelection: () => undefined },
            sessionId: "session-1",
            getModel: () => undefined,
            getMode: () => undefined,
            getThoughtLevel: () => undefined,
            setCustomSessionTitle: vi.fn(async () => undefined),
          },
          traceContext: { traceId: "trace-session-1" },
        }) as never,
    );

    await port.create(
      { cron: "0 9 * * *", delayMinutes: null, prompt: "generate the daily report", title: "Bot daily report" },
      { sessionId: "session-1" },
    );

    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.objectContaining({ botDeliveryTarget }),
      expect.anything(),
    );
  });

  it("Fallback to automation/list when old Host lacks ownership query method, and allow unbound sessions CronCreate", async () => {
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCheckTaskBinding) {
        throw new ProtocolRequestError(-32601, "Method not found");
      }
      if (method === pixcodeProtocolMethods.automationList) {
        return {
          automations: [
            {
              automationId: "automation-other",
              title: "task in another session",
              cronExpr: "0 8 * * *",
              prompt: "remind the other session",
              targetTaskId: "session-other",
              enabled: true,
              lifecycleStatus: "active" as const,
              runCount: 0,
              recurring: true,
            },
          ],
        };
      }
      if (method === pixcodeProtocolMethods.automationCreate) {
        return {
          automation: {
            automationId: "automation-new",
            title: "remind me every 5 minutes",
            cronExpr: "*/5 * * * *",
            prompt: "remind me",
            targetTaskId: "session-1",
            enabled: true,
            lifecycleStatus: "active" as const,
            runCount: 0,
            recurring: true,
          },
        };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(
      port.create(
        {
          cron: "*/5 * * * *",
          delayMinutes: null,
          prompt: "remind me",
          title: "remind me every 5 minutes",
        },
        { sessionId: "session-1" },
      ),
    ).resolves.toEqual(expect.objectContaining({ automationId: "automation-new" }));
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationList,
      {},
      expect.anything(),
    );
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.objectContaining({ targetTaskId: "session-1" }),
      expect.anything(),
    );
  });

  it("CronCreate still rejected when old Host fallback list hits current session binding", async () => {
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCheckTaskBinding) {
        throw new ProtocolRequestError(-32601, "Method not found");
      }
      if (method === pixcodeProtocolMethods.automationList) {
        return {
          automations: [
            {
              automationId: "automation-owner",
              title: "task in the current session",
              cronExpr: "*/10 * * * *",
              prompt: "remind the current session",
              targetTaskId: "session-1",
              enabled: true,
              lifecycleStatus: "active" as const,
              runCount: 0,
              recurring: true,
            },
          ],
        };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(
      port.create(
        {
          cron: "*/5 * * * *",
          delayMinutes: null,
          prompt: "create another task",
          title: "create another task",
        },
        { sessionId: "session-1" },
      ),
    ).rejects.toThrow(AUTOMATION_CREATE_IN_BOUND_SESSION_ERROR);
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.anything(),
      expect.anything(),
    );
  });

  it("The relative time is handed over to the Host through relativeDelayMinutes, and the model no longer calculates absolute cron.", async () => {
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCreate) {
        return {
          automation: {
            automationId: "automation-relative",
            title: "water reminder in 3 minutes",
            cronExpr: "47 14 28 7 *",
            prompt: "remind me to drink water",
            enabled: true,
            lifecycleStatus: "active" as const,
            nextRunAt: 1_785_221_068_000,
            runCount: 0,
            recurring: false,
          },
        };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    await port.create({
      delayMinutes: 3,
      prompt: "remind me to drink water",
      title: "water reminder in 3 minutes",
      recurring: false,
    });

    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.objectContaining({
        cronExpr: "* * * * *",
        relativeDelayMinutes: 3,
        recurring: false,
      }),
      expect.anything(),
    );
  });

  it("Ordinary cron creation that omits delayMinutes keeps recurring defaults and does not accidentally take relative branches.", async () => {
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCreate) {
        return {
          automation: {
            automationId: "automation-plain",
            title: "daily water reminder at 9",
            cronExpr: "0 9 * * *",
            prompt: "remind me to drink water",
            enabled: true,
            lifecycleStatus: "active" as const,
            runCount: 0,
            recurring: true,
          },
        };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    // Bug reason: `delayMinutes !== null` determines that fields are omitted (many providers are unstable and retained
    // null field) will be mistaken for a relative task, and ordinary recurring schedules will be mistakenly created as one-time.
    await port.create({
      cron: "0 9 * * *",
      prompt: "remind me to drink water",
      title: "daily water reminder at 9",
    });

    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.objectContaining({ cronExpr: "0 9 * * *", recurring: true }),
      expect.anything(),
    );
    const createPayload = requestClient.mock.calls.find(
      ([method]) => method === pixcodeProtocolMethods.automationCreate,
    )?.[1] as Record<string, unknown>;
    expect(createPayload).not.toHaveProperty("relativeDelayMinutes");
  });

  it("Normalize the complete task mode to a Cron tool-compatible permission mode", async () => {
    const modeCases = [
      ["default", "build"],
      ["auto", "build"],
      ["acceptEdits", "build"],
      ["autoEdit", "build"],
      ["dontAsk", "yolo"],
      ["bypassPermissions", "yolo"],
      ["build", "build"],
      ["edit", "edit"],
      ["plan", "plan"],
      ["yolo", "yolo"],
    ] as const;
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationList) {
        return {
          automations: modeCases.map(([mode], index) => ({
            automationId: `automation-${index}`,
            title: `automation ${index}`,
            cronExpr: "0 9 * * *",
            prompt: "generate the morning report",
            mode,
            enabled: true,
            lifecycleStatus: "active" as const,
            runCount: 0,
            recurring: true,
          })),
        };
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    const automations = await port.list();

    expect(automations.map(({ mode }) => mode)).toEqual(
      modeCases.map(([, expectedMode]) => expectedMode),
    );
  });

  it("Map automation/create cap errors to CLI stable realm errors", async () => {
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCheckTaskBinding) return { bound: false };
      if (method === pixcodeProtocolMethods.automationCreate) {
        throw new Error(
          `[${AUTOMATION_CREATE_LIMIT_ERROR_CODE}] At most 20 automations may be retained.`,
        );
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    const error = await port
      .create(
        { cron: "0 9 * * *", prompt: "generate the morning report", title: "daily morning report at 9" },
        { sessionId: "session-1" },
      )
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AutomationCreateLimitError);
    expect(isAutomationCreateLimitError(error)).toBe(true);
  });

  it("When the automation attribution query fails, it is fail-closed and automation/create is not called.", async () => {
    const logger = { warn: vi.fn() };
    const requestClient = vi.fn(async (method: string) => {
      if (method === pixcodeProtocolMethods.automationCheckTaskBinding) {
        throw new Error("automation storage unavailable");
      }
      throw new Error(`unexpected method ${method}`);
    });
    const port = createProtocolAutomationPort({
      logger,
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(
      port.create(
        {
          cron: "*/5 * * * *",
          delayMinutes: null,
          prompt: "remind me",
          title: "remind me every 5 minutes",
        },
        { sessionId: "session-unknown" },
      ),
    ).rejects.toThrow(AUTOMATION_CREATE_BOUND_SESSION_CHECK_ERROR);
    expect(logger.warn).toHaveBeenCalledWith(
      "Failed to check bound automations before CronCreate",
      expect.objectContaining({
        event: "automation.create.bound_session_check.failed",
        sessionId: "session-unknown",
      }),
    );
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationList,
      expect.anything(),
      expect.anything(),
    );
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.anything(),
      expect.anything(),
    );
  });

  it("The CronCreate protocol requests inheritance of the model, permissions, and think level of the active session.", async () => {
    const setCustomSessionTitle = vi.fn(async () => undefined);
    const requestClient = vi.fn(async () => ({
      automation: {
        automationId: "automation-1",
        title: "daily report",
        cronExpr: "0 9 * * *",
        prompt: "write daily report",
        model: "zai-api/GLM-5",
        provider: "glm",
        mode: "yolo" as const,
        thoughtLevel: "nothink",
        enabled: true,
        lifecycleStatus: "active" as const,
        runCount: 0,
        recurring: true,
      },
    }));
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map([
        [
          "session-1",
          {
            app: {
              runtime: {
                getSessionModelSelection: () => ({
                  providerId: "zai-api",
                  modelId: "GLM-5",
                  options: { reasoningLevel: "nothink" },
                }),
              },
              getModel: () => "zai-api/GLM-5",
              getMode: () => "yolo",
              getThoughtLevel: () => "nothink",
              setCustomSessionTitle,
            },
            traceContext: { traceId: "trace-session-1" },
          },
        ],
      ]),
    } as unknown as PixCodeProtocolAgentServerContext);

    await port.create(
      {
        cron: "0 9 * * *",
        delayMinutes: null,
        prompt: "write daily report",
        title: "daily report",
      },
      { model: "stale-provider/stale-model", sessionId: "session-1" },
    );

    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      {
        cronExpr: "0 9 * * *",
        prompt: "write daily report",
        title: "daily report",
        recurring: true,
        modelSelection: {
          providerId: "zai-api",
          modelId: "GLM-5",
          options: { reasoningLevel: "nothink" },
        },
        mode: "yolo",
        targetTaskId: "session-1",
      },
      expect.anything(),
    );
    expect(setCustomSessionTitle).toHaveBeenCalledWith({
      title: "daily report",
      traceContext: { traceId: "trace-session-1" },
    });
  });

  it("CronUpdate maps strictly patch to automation/update, leaving maxRuns=null", async () => {
    const requestClient = vi.fn(async () => ({
      automation: {
        automationId: "automation-1",
        title: "updated report",
        cronExpr: "0 10 * * *",
        prompt: "write updated report",
        enabled: true,
        lifecycleStatus: "active" as const,
        runCount: 3,
        recurring: true,
      },
    }));
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(
      port.update({
        id: "automation-1",
        title: "updated report",
        cron: "0 10 * * *",
        recurring: true,
        maxRuns: null,
      }),
    ).resolves.toMatchObject({
      automationId: "automation-1",
      title: "updated report",
      runCount: 3,
    });
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationUpdate,
      {
        automationId: "automation-1",
        title: "updated report",
        cronExpr: "0 10 * * *",
        recurring: true,
        maxRuns: null,
      },
      expect.anything(),
    );
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationDelete,
      expect.anything(),
      expect.anything(),
    );
    expect(requestClient).not.toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      expect.anything(),
      expect.anything(),
    );
  });

  it("CronDelete returns the actual deletion result of protocol", async () => {
    const requestClient = vi.fn(async () => ({ deleted: false }));
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(port.delete({ id: "stale-id" })).resolves.toBe(false);
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationDelete,
      { automationId: "stale-id" },
      expect.anything(),
    );
  });

  it("CronPauseSelf transparently transmits the current automationId injected by the executor through automation/pause and returns the real pause result.", async () => {
    const requestClient = vi.fn(async () => ({ paused: true }));
    const port = createProtocolAutomationPort({
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext);

    await expect(port.pause({ id: "automation-1" })).resolves.toBe(true);
    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationPause,
      { automationId: "automation-1" },
      expect.anything(),
    );
  });

  it("When the session is not registered in context.sessions, permissions/thought levels are still read from the owning session resolver", async () => {
    // Bugfix regression: V4/desktop session may not be in legacy context.sessions map, activeSession hit fails
    // Will cause mode/thoughtLevel to be lost (model survives by relying on createContext). Bind the owned session resolver instead.
    const setCustomSessionTitle = vi.fn(async () => undefined);
    const requestClient = vi.fn(async () => ({
      automation: {
        automationId: "automation-2",
        title: "daily report",
        cronExpr: "0 9 * * *",
        prompt: "write daily report",
        model: "zai-api/GLM-5",
        provider: "glm",
        mode: "plan" as const,
        thoughtLevel: "think-hard",
        enabled: true,
        lifecycleStatus: "active" as const,
        runCount: 0,
        recurring: true,
      },
    }));
    const ownSession = {
      app: {
        runtime: {
          getSessionModelSelection: () => ({
            providerId: "zai-api",
            modelId: "GLM-5",
            options: { reasoningLevel: "think-hard" },
          }),
        },
        getModel: () => "zai-api/GLM-5",
        getMode: () => "plan",
        getThoughtLevel: () => "think-hard",
        setCustomSessionTitle,
      },
      traceContext: { traceId: "trace-session-1" },
    };
    const port = createProtocolAutomationPort(
      {
        requestClient,
        // Owned sessions are intentionally not in the sessions map, simulating a V4/desktop scenario.
        sessions: new Map(),
      } as unknown as PixCodeProtocolAgentServerContext,
      () => ownSession as unknown as never,
    );

    await port.create(
      {
        cron: "0 9 * * *",
        delayMinutes: null,
        prompt: "write daily report",
        title: "daily report",
      },
      { model: "stale-provider/stale-model", sessionId: "session-1" },
    );

    expect(requestClient).toHaveBeenCalledWith(
      pixcodeProtocolMethods.automationCreate,
      {
        cronExpr: "0 9 * * *",
        prompt: "write daily report",
        title: "daily report",
        recurring: true,
        modelSelection: {
          providerId: "zai-api",
          modelId: "GLM-5",
          options: { reasoningLevel: "think-hard" },
        },
        mode: "plan",
        targetTaskId: "session-1",
      },
      expect.anything(),
    );
  });
});

it.each([false, true])("scheduled task list carries its own workspace according to the negotiated capability: %s", async (enabled) => {
  const workspace = { workspaceKey: "/tasks/b", workspacePath: "/tasks/b" };
  const requestClient = vi.fn(async () => ({ automations: [] }));
  const port = createProtocolAutomationPort(
    {
      requestClient,
      sessionWorkspaceRoutingEnabled: enabled,
    } as unknown as PixCodeProtocolAgentServerContext,
    () =>
      ({ workspace }) as import("../src/pixcode-protocol/server-types.js").PixCodeProtocolSessionRecord,
  );
  await port.list({ sessionId: "session-b" });
  expect(requestClient).toHaveBeenCalledWith(
    pixcodeProtocolMethods.automationList,
    enabled ? { workspace } : {},
    expect.anything(),
  );
});
