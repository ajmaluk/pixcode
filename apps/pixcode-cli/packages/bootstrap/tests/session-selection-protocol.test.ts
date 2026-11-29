import { describe, expect, it, vi } from "vitest";
import { pixcodeProtocolMethods, type PixCodeProtocolMessage } from "@pixcode/shared";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";
import type { PixCodeApp } from "../src/app/types.js";

async function request(server: PixCodeProtocolAgentServer, method: string, params: unknown) {
  const response = await server.handleMessage({ id: 1, method, params } as PixCodeProtocolMessage);
  if (!response || !("result" in response)) throw new Error(JSON.stringify(response));
  return response.result;
}

describe("Session original selection and input protocol", () => {
  it("The complete configuration command retains the stall, and Session read does not need to filter the original selection by the candidate list.", async () => {
    let app!: ReturnType<typeof createFakeApp>;
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => (app = createFakeApp(options)),
    });
    await request(server, pixcodeProtocolMethods.sessionCreate, {
      workspace: { workspacePath: "/fixture", workspaceKey: "/fixture" },
    });
    const setModel = vi.spyOn(app, "setModel");
    const selection = {
      providerId: "glm",
      modelId: "glm-4-air",
      options: { reasoningLevel: "deep" },
    };
    const result = await request(server, pixcodeProtocolMethods.sessionSetModel, {
      sessionId: app.sessionId,
      model: selection,
    });
    expect(setModel).toHaveBeenCalledWith(selection);
    expect(result).toMatchObject({ settings: { model: { current: selection } } });
    vi.spyOn(app.runtime, "getSessionModelSelection").mockReturnValue({
      ...selection,
      options: { reasoningLevel: "removed-level" },
    });
    expect(
      await request(server, pixcodeProtocolMethods.sessionRead, { sessionId: app.sessionId }),
    ).toMatchObject({
      settings: {
        model: { current: { ...selection, options: { reasoningLevel: "removed-level" } } },
      },
    });
    await request(server, pixcodeProtocolMethods.sessionClose, { sessionId: app.sessionId });
  });

  it("When the Selection of the old protocol session/send is not in the Registry, it will be rejected before acceptance and will not enter Core modeling.", async () => {
    // Bug root cause: Mobile phone remote control/Bot input with accessories still uses the old protocol session/send, which does not have V4 preflight;
    // After the trial package expires, the Provider is removed from the shelves, and the internal copywriting in the Registry fails in Core only after the input is accepted.
    // Now shared with V4 model-admission: -32031 + PIXCODE_RUNTIME_MODEL_UNAVAILABLE + modelUnavailable.
    let app!: ReturnType<typeof createFakeApp>;
    const sendInput = vi.fn();
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => (app = createFakeApp(options, { sendInput })),
    });
    await request(server, pixcodeProtocolMethods.sessionCreate, {
      workspace: { workspacePath: "/fixture", workspaceKey: "/fixture" },
    });
    const explicit = await server.handleMessage({
      id: 2,
      method: pixcodeProtocolMethods.sessionSend,
      params: {
        sessionId: app.sessionId,
        inputId: "stale-explicit",
        content: "hi",
        modelSelection: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
      },
    } as PixCodeProtocolMessage);
    expect(explicit).toMatchObject({
      error: {
        code: -32031,
        data: { code: "PIXCODE_RUNTIME_MODEL_UNAVAILABLE", reasonCode: "modelUnavailable" },
      },
    });
    // Without Selection, the judgment is based on session resident selection; if the resident model has been removed from the shelves, it will also be rejected.
    vi.spyOn(app, "listModels").mockReturnValue([]);
    const resident = await server.handleMessage({
      id: 3,
      method: pixcodeProtocolMethods.sessionSend,
      params: { sessionId: app.sessionId, inputId: "stale-resident", content: "hi" },
    } as PixCodeProtocolMessage);
    expect(resident).toMatchObject({
      error: { code: -32031, data: { reasonCode: "modelUnavailable" } },
    });
    expect(sendInput).not.toHaveBeenCalled();
    await request(server, pixcodeProtocolMethods.sessionClose, { sessionId: app.sessionId });
  });

  it("The set / replace / resume of the old protocol session/goal will be rejected first when the session model is invalid, and the target will not be written and the run will not continue.", async () => {
    // Root cause of the bug: Model access was placed in the continuation stage, and the target failed with modelUnavailable after it was written/changed to active.
    // The caller treats it as a failure and the target state has changed, and no more broadcasts are made. Admission now precedes any target writes.
    let app!: ReturnType<typeof createFakeApp>;
    let target: Awaited<ReturnType<PixCodeApp["readTarget"]>> = null;
    const continueActiveTarget = vi.fn(async () => null);
    const setTarget = vi.fn(async (input: { objective: string; status?: string }) => {
      target = {
        objective: input.objective,
        sessionID: app.sessionId,
        status: (input.status ?? "active") as never,
        summaryTitle: null,
        targetID: "goal_1" as never,
        time: { created: 1, updated: 2 },
        tokenBudget: undefined,
        tokensUsed: 0,
      } as never;
      return target!;
    });
    const updateTargetStatus = vi.fn(async (status: string) => {
      if (!target) return null;
      target = { ...target, status } as never;
      return target;
    });
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) =>
        (app = createFakeApp(options, {
          continueActiveTarget,
          readTarget: async () => target,
          setTarget: setTarget as never,
          updateTargetStatus: updateTargetStatus as never,
        })),
    });
    await request(server, pixcodeProtocolMethods.sessionCreate, {
      workspace: { workspacePath: "/fixture", workspaceKey: "/fixture" },
    });
    const listModels = vi.spyOn(app, "listModels").mockReturnValue([]);
    const rejected = { error: { code: -32031, data: { reasonCode: "modelUnavailable" } } };

    // set: The target must not be written to.
    expect(
      await server.handleMessage({
        id: 2,
        method: pixcodeProtocolMethods.sessionGoal,
        params: { sessionId: app.sessionId, action: "set", objective: "ship it" },
      } as PixCodeProtocolMessage),
    ).toMatchObject(rejected);
    expect(setTarget).not.toHaveBeenCalled();
    expect(target).toBeNull();

    // resume: Paused targets must not be changed to active.
    target = {
      objective: "paused goal",
      sessionID: app.sessionId,
      status: "paused",
      summaryTitle: null,
      targetID: "goal_0",
      time: { created: 1, updated: 1 },
      tokenBudget: undefined,
      tokensUsed: 0,
    } as never;
    expect(
      await server.handleMessage({
        id: 3,
        method: pixcodeProtocolMethods.sessionGoal,
        params: { sessionId: app.sessionId, action: "resume" },
      } as PixCodeProtocolMessage),
    ).toMatchObject(rejected);
    expect(updateTargetStatus).not.toHaveBeenCalled();
    expect(target).toMatchObject({ status: "paused" });

    // replace: Also must not overwrite existing targets.
    expect(
      await server.handleMessage({
        id: 4,
        method: pixcodeProtocolMethods.sessionGoal,
        params: { sessionId: app.sessionId, action: "replace", objective: "new goal" },
      } as PixCodeProtocolMessage),
    ).toMatchObject(rejected);
    expect(setTarget).not.toHaveBeenCalled();
    expect(target).toMatchObject({ objective: "paused goal", status: "paused" });
    expect(continueActiveTarget).not.toHaveBeenCalled();

    // The same command succeeds after the model becomes available again: change resume to active and continue running.
    listModels.mockRestore();
    const resumed = await request(server, pixcodeProtocolMethods.sessionGoal, {
      sessionId: app.sessionId,
      action: "resume",
      inputId: "goal_resume_ok",
    });
    expect(resumed).toMatchObject({ startedTurn: true });
    expect(updateTargetStatus).toHaveBeenCalledWith("active");
    await vi.waitFor(() =>
      expect(continueActiveTarget).toHaveBeenCalledWith(
        expect.objectContaining({ inputId: "goal_resume_ok" }),
      ),
    );
    await request(server, pixcodeProtocolMethods.sessionClose, { sessionId: app.sessionId });
  });

  it("Attachment Selection enters the same input intent, and execution credentials only enter non-persistent execution dependencies", async () => {
    let app!: ReturnType<typeof createFakeApp>;
    let finish!: (value: never) => void;
    const completion = new Promise<never>((resolve) => {
      finish = resolve;
    });
    const sendInput = vi.fn(async () => ({
      kind: "started_turn" as const,
      turnId: "turn" as never,
      completion,
    }));
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => (app = createFakeApp(options, { sendInput })),
    });
    await request(server, pixcodeProtocolMethods.sessionCreate, {
      workspace: { workspacePath: "/fixture", workspaceKey: "/fixture" },
    });
    const selection = {
      providerId: "account:offpeak",
      modelId: "fixture-model",
      options: { reasoningLevel: "high" },
    };
    // The old protocol session/send now shares model admissions with V4; the execution model must be in the Worker Registry to be admitted.
    vi.spyOn(app, "listModels").mockReturnValue([
      ...app.listModels(),
      { ref: { providerId: selection.providerId, modelId: selection.modelId } } as never,
    ]);
    await request(server, pixcodeProtocolMethods.sessionSend, {
      sessionId: app.sessionId,
      inputId: "attachment-input",
      content: "hi",
      attachments: [
        { kind: "image", filename: "a.png", mimeType: "image/png", dataBase64: "aGk=" },
      ],
      modelSelection: selection,
      modelExecution: {
        selectionScope: "execution",
        memoryExtraction: "skip",
        requestAuth: { headers: { "x-ticket": "fixture" } },
      },
    });
    await vi.waitFor(() => expect(sendInput).toHaveBeenCalled());
    const [input, options] = sendInput.mock.calls[0]! as unknown as Parameters<
      typeof app.sendInput
    >;
    expect(input).toMatchObject({
      text: "hi",
      attachments: [expect.objectContaining({ type: "image" })],
    });
    expect(options).toMatchObject({
      inputId: "attachment-input",
      intent: { modelSelection: selection },
      modelExecution: { selectionScope: "execution", memoryExtraction: "skip" },
    });
    expect(JSON.stringify(options?.intent)).not.toContain("x-ticket");
    expect(
      await options?.modelExecution?.requestDependencies?.requestAuth?.source.resolve({} as never),
    ).toEqual({ headers: { "x-ticket": "fixture" } });
    expect(app.runtime.getSessionModelSelection()?.providerId).toBe("glm");
    try {
      const next = await server.handleMessage({
        id: 2,
        method: pixcodeProtocolMethods.sessionSend,
        params: { sessionId: app.sessionId, content: "next" },
      });
      expect(next).toMatchObject({ error: { code: -32010 } });
      expect(sendInput).toHaveBeenCalledTimes(1);
    } finally {
      finish({} as never);
    }
    await request(server, pixcodeProtocolMethods.sessionClose, { sessionId: app.sessionId });
  });
});
