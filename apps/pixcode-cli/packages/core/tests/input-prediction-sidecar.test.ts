// Input prediction sidecar pure function and orchestration shell (docs/web-remote-control/mobile-input-prediction.md).
import { describe, expect, it, vi } from "vitest";
import { v4ConversationInputPredictionResultSchema } from "@pixcode/shared/pixcode-protocol-v4";
import {
  INPUT_PREDICTION_QUERY_SOURCE,
  buildInputPredictionContext,
  buildInputPredictionMessages,
  decideInputPrediction,
  generateInputPredictionCandidates,
  inputPredictionMinTurns,
  normalizeInputPredictionDraft,
  parseInputPredictionResponse,
  toInputPredictionSuffix,
  type InputPredictionModelCall,
  type InputPredictionTurnContext,
} from "../src/runtime/methods/input-prediction-sidecar.js";

const turns: InputPredictionTurnContext[] = [
  { userText: "help me look at the lint error", assistantText: "fixed 3 places" },
  { userText: "run the unit tests again", assistantText: "all passed" },
];

describe("parseInputPredictionResponse", () => {
  it("Parse plain JSON", () => {
    expect(
      parseInputPredictionResponse('{"candidates":[{"text":"commit it","confidence":0.9}]}'),
    ).toEqual([{ text: "commit it", confidence: 0.9 }]);
  });

  it("Tolerate think segments, code fences, trailing commas, and preceding and following comments", () => {
    const raw =
      '<think>think</think>\n```json\n{"candidates":[{"text":"commit it","confidence":0.9},]}\n```';
    expect(parseInputPredictionResponse(raw)).toEqual([{ text: "commit it", confidence: 0.9 }]);
    expect(
      parseInputPredictionResponse('result below: {"candidates":[{"text":"okay","confidence":0.5}]} done'),
    ).toEqual([{ text: "okay", confidence: 0.5 }]);
  });

  it("Returns null if the structure is incorrect or there are no valid candidates.", () => {
    expect(parseInputPredictionResponse("not JSON")).toBeNull();
    expect(parseInputPredictionResponse('{"candidates":[]}')).toBeNull();
    expect(parseInputPredictionResponse('{"candidates":[{"text":1,"confidence":0.9}]}')).toBeNull();
    expect(parseInputPredictionResponse("[]")).toBeNull();
  });
});

describe("toInputPredictionSuffix", () => {
  it("Single line and trim at both ends when there is no draft", () => {
    expect(toInputPredictionSuffix("  commit\ncode  ", "")).toBe("commit code");
  });

  it("When there is a draft, strip off the repeated draft prefix of the model and keep the space at the beginning of the continuation.", () => {
    expect(toInputPredictionSuffix("run the tests", "run the")).toBe(" tests");
    expect(toInputPredictionSuffix(" tests  ", "run the")).toBe(" tests");
  });

  it("When the draft ends with a blank, the continuation no longer starts with a blank", () => {
    expect(toInputPredictionSuffix("run the tests", "run the ")).toBe("tests");
    expect(toInputPredictionSuffix("  tests", "run the ")).toBe("tests");
  });

  it("Truncate length to 40 by UTF-16, do not split proxy pairs", () => {
    const long = "o".repeat(50);
    expect(toInputPredictionSuffix(long, "")).toHaveLength(40);
    const emoji = "😀".repeat(30);
    const bounded = toInputPredictionSuffix(emoji, "");
    expect(bounded.length).toBeLessThanOrEqual(40);
    expect(bounded).toBe("😀".repeat(20));
  });
});

describe("decideInputPrediction", () => {
  it("suppress_no_context when the number of rounds is not enough", () => {
    expect(
      decideInputPrediction({
        rawCandidates: [{ text: "okay", confidence: 1 }],
        draft: "",
        recentUserInputs: ["a"],
        turnCount: 1,
      }),
    ).toEqual({ decision: "suppress_no_context", candidates: [], topConfidence: 0 });
    // Draft mode only takes 1 round.
    expect(inputPredictionMinTurns("draft")).toBe(1);
    expect(inputPredictionMinTurns("")).toBe(2);
  });

  it("Remove duplicates from recent user inputs and duplicates between candidates, and select the top 3 in descending order of confidence.", () => {
    const outcome = decideInputPrediction({
      rawCandidates: [
        { text: "run the unit tests again", confidence: 0.99 },
        { text: "commit code", confidence: 0.7 },
        { text: "commit code", confidence: 0.85 },
        { text: "push", confidence: 0.6 },
        { text: "check coverage", confidence: 0.5 },
        { text: "merge", confidence: 0.4 },
        { text: "   ", confidence: 0.95 },
      ],
      draft: "",
      recentUserInputs: turns.map((turn) => turn.userText),
      turnCount: 2,
    });
    expect(outcome).toEqual({
      decision: "show",
      candidates: [
        { text: "commit code", confidence: 0.85 },
        { text: "push", confidence: 0.6 },
        { text: "check coverage", confidence: 0.5 },
      ],
      topConfidence: 0.85,
    });
    expect(
      v4ConversationInputPredictionResultSchema.safeParse({ ...outcome, requestId: "r" }).success,
    ).toBe(true);
  });

  it("top suppress_below_threshold when the confidence level is less than the threshold; the confidence level is clamped to 0..1", () => {
    expect(
      decideInputPrediction({
        rawCandidates: [{ text: "commit", confidence: 0.79 }],
        draft: "",
        recentUserInputs: [],
        turnCount: 3,
      }).decision,
    ).toBe("suppress_below_threshold");
    expect(
      decideInputPrediction({
        rawCandidates: [{ text: "commit", confidence: 3 }],
        draft: "",
        recentUserInputs: [],
        turnCount: 3,
      }),
    ).toMatchObject({ decision: "show", topConfidence: 1 });
  });

  it("In draft mode, press \"Draft + Continue\" to remove duplicates from recent entries.", () => {
    expect(
      decideInputPrediction({
        rawCandidates: [{ text: "unit tests again", confidence: 0.9 }],
        draft: "run the",
        recentUserInputs: ["run the unit tests again"],
        turnCount: 1,
      }).candidates,
    ).toEqual([]);
  });
});

describe("Context and cue words", () => {
  it("Only the last 6 rounds are taken, the assistant reply is truncated, and the total budget is truncated from the oldest point.", () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      userText: `question${index}`,
      assistantText: index === 7 ? "L".repeat(900) : null,
    }));
    const context = buildInputPredictionContext(many);
    expect(context).not.toContain("question1");
    expect(context).toContain("question2");
    expect(context).toContain("(no reply)");
    expect(context).toContain(`${"L".repeat(800)}…`);
    expect(buildInputPredictionContext(many, { totalMaxChars: 20 })).toHaveLength(20);
  });

  it("In draft mode, the prompt word is changed and a draft is attached; a pure blank draft is regarded as no draft.", () => {
    expect(normalizeInputPredictionDraft("   ")).toBe("");
    expect(normalizeInputPredictionDraft(undefined)).toBe("");
    const [system, user] = buildInputPredictionMessages(turns, "help me");
    expect(system!.content).toContain("input completer");
    expect(user!.content).toContain("[The draft the user is typing]\nhelp me");
    expect(buildInputPredictionMessages(turns, "")[0]!.content).toContain("input predictor");
  });
});

describe("generateInputPredictionCandidates", () => {
  it("Use input_prediction querySource to adjust the model and parse it", async () => {
    const callModel = vi.fn<InputPredictionModelCall>(async () => ({
      text: '{"candidates":[{"text":"commit","confidence":0.9}]}',
    }));
    await expect(generateInputPredictionCandidates({ turns, draft: "", callModel })).resolves.toEqual(
      [{ text: "commit", confidence: 0.9 }],
    );
    expect(callModel.mock.calls[0]![1].querySource).toBe(INPUT_PREDICTION_QUERY_SOURCE);
  });

  it("Immediately give up waiting when external cancellation occurs, even if the model execution surface does not respond to the signal", async () => {
    const controller = new AbortController();
    const pending = generateInputPredictionCandidates({
      turns,
      draft: "",
      callModel: () => new Promise(() => undefined),
      abortSignal: controller.signal,
    });
    controller.abort(new Error("superseded"));
    await expect(pending).rejects.toThrow("superseded");
  });

  it("Reject after timeout and pass the merged signal to the model execution surface", async () => {
    let seen: AbortSignal | undefined;
    const pending = generateInputPredictionCandidates({
      turns,
      draft: "",
      timeoutMs: 10,
      callModel: (_messages, options) => {
        seen = options.abortSignal;
        return new Promise(() => undefined);
      },
    });
    await expect(pending).rejects.toBeDefined();
    expect(seen?.aborted).toBe(true);
  });
});
