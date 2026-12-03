import { describe, expect, it } from "vitest";
import { cleanGeneratedTitle } from "../src/runtime/methods/title-generation-sidecar.js";

describe("title generation cleaning", () => {
  it("uses a JSON title", () => {
    expect(cleanGeneratedTitle('{"title":"AI Quiz"}')).toBe("AI Quiz");
  });

  it("uses a fenced JSON title", () => {
    expect(cleanGeneratedTitle('```json\n{"title":"Binary Search Lesson"}\n```')).toBe(
      "Binary Search Lesson",
    );
  });

  it("keeps a short plain title", () => {
    expect(cleanGeneratedTitle("AI Quiz")).toBe("AI Quiz");
  });

  it("rejects a conversational answer and falls back to the user input", () => {
    const response = [
      "Great, I'd be happy to quiz you about AI! Let's start with some basic questions.",
      "1. What does AI stand for?",
      "A) Artificial Intelligence",
    ].join("\n");
    expect(cleanGeneratedTitle(response, "prepare a quiz me on ai")).toBe(
      "prepare a quiz me on ai",
    );
  });

  it("falls back to the user input when the candidate is empty", () => {
    expect(cleanGeneratedTitle("```json\n{}\n```", "prepare a quiz me on ai")).toBe(
      "prepare a quiz me on ai",
    );
  });
});
