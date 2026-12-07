import { describe, expect, it, vi } from "vitest";
import type { AgentRuntime } from "@pixcode/core";
import { createInputFacade } from "../src/app/input-facade.js";
import type { SendInputOptions } from "../src/app/types.js";

const TRACE_CONTEXT = {
  traceId: "trace-native-interactive",
  spanId: "span-native-interactive",
} as never;

function createFacade(resolveNativeInteractivePrompt: (text: string) => Promise<string | undefined>) {
  const admitPrompt = vi.fn().mockResolvedValue({
    completion: Promise.resolve({}),
    kind: "started",
    turnId: "turn-native-interactive",
  });
  const runtime = {
    admitPrompt,
    getProjectId: () => "project-native-interactive",
  } as unknown as AgentRuntime;
  const facade = createInputFacade({
    logger: {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    } as never,
    prepareUserExecutionBoundary: vi.fn().mockResolvedValue(undefined),
    resolveNativeInteractivePrompt,
    runtime,
    sessionId: "session-native-interactive" as never,
    traceContext: TRACE_CONTEXT,
  });
  return { admitPrompt, facade };
}

function options(overrides: Partial<SendInputOptions> = {}): SendInputOptions {
  return { delivery: "start_turn", traceContext: TRACE_CONTEXT, ...overrides };
}

describe("native interactive routing", () => {
  it("routes quiz input through the skill prompt only when the desktop surface opts in", async () => {
    const resolver = vi.fn().mockResolvedValue("ROUTED PROMPT");
    const routed = createFacade(resolver);
    await routed.facade.sendInput(
      { text: "prepare a quiz me on ai" },
      options({ nativeInteractiveRouting: true }),
    );
    expect(resolver).toHaveBeenCalledWith("prepare a quiz me on ai");
    expect(routed.admitPrompt).toHaveBeenCalledWith(
      "ROUTED PROMPT",
      undefined,
      expect.objectContaining({
        delivery: "start_turn",
        displayInput: "prepare a quiz me on ai",
        nativeInteractiveRouting: true,
      }),
    );

    const plain = createFacade(resolver);
    await plain.facade.sendInput({ text: "prepare a quiz me on ai" }, options());
    const [, , admittedOptions] = plain.admitPrompt.mock.calls[0] as unknown as [
      string,
      unknown,
      Record<string, unknown>,
    ];
    expect(admittedOptions.displayInput).toBeUndefined();
  });

  it("keeps ordinary input unchanged even when routing is enabled", async () => {
    const resolver = vi.fn().mockResolvedValue(undefined);
    const { admitPrompt, facade } = createFacade(resolver);
    await facade.sendInput(
      { text: "explain this function" },
      options({ nativeInteractiveRouting: true }),
    );
    expect(admitPrompt).toHaveBeenCalledWith(
      "explain this function",
      undefined,
      expect.anything(),
    );
    const [, , admittedOptions] = admitPrompt.mock.calls[0] as unknown as [
      string,
      unknown,
      Record<string, unknown>,
    ];
    expect(admittedOptions.displayInput).toBeUndefined();
  });
});
