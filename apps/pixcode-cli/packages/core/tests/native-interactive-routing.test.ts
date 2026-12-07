import { describe, expect, it } from "vitest";
import {
  buildSkillTurnPrompt,
  isNativeInteractiveIntent,
  isVisualExplanationIntent,
} from "../src/skills/native-interactive.js";

describe("native interactive intent routing", () => {
  it("matches the spec acceptance prompt", () => {
    expect(isNativeInteractiveIntent("prepare a quiz me on ai")).toBe(true);
  });

  it("matches quizzes, practice tests, mock exams, and flash cards", () => {
    for (const prompt of [
      "make a quiz",
      "create two quizzes for me",
      "generate a practice test",
      "build a mock exam",
      "give me flashcards",
      "use flash cards for revision",
    ]) {
      expect(isNativeInteractiveIntent(prompt)).toBe(true);
    }
  });

  it("does not match ordinary coding requests", () => {
    for (const prompt of [
      "fix the failing test",
      "explain this function",
      "prepare a release",
      "quizConfig is broken",
    ]) {
      expect(isNativeInteractiveIntent(prompt)).toBe(false);
    }
  });

  it("routes desktop concept explanations and explicit visual requests", () => {
    for (const prompt of [
      "explain array in detail",
      "how does a linked list work",
      "what is dynamic programming",
      "teach me binary search",
      "visualize a binary tree",
      "show me a diagram of quicksort",
      "simulate a hash table",
      "interactive explanation of recursion",
    ]) {
      expect(isVisualExplanationIntent(prompt)).toBe(true);
    }
  });

  it("does not route ordinary coding explanations or fixes", () => {
    for (const prompt of [
      "explain this function",
      "fix the failing test",
      "explain the error in this stack trace",
      "fix the array bug",
      "prepare a release",
      "quizConfig is broken",
    ]) {
      expect(isVisualExplanationIntent(prompt)).toBe(false);
    }
  });

  it("builds the manual Skill turn prompt with the user request preserved", () => {
    const prompt = buildSkillTurnPrompt("visualize", "prepare a quiz me on ai");
    expect(prompt).toContain("Use the skill named `visualize` for this turn.");
    expect(prompt).toContain("First call the `Skill` tool with name `visualize`");
    expect(prompt).toContain("User request:\nprepare a quiz me on ai");
    expect(prompt).not.toContain("::visualize");
  });

  it("requires the visual reference for desktop concept explanations", () => {
    const prompt = buildSkillTurnPrompt("visualize", "explain array in detail", {
      requireVisualizationReference: true,
    });
    expect(prompt).toContain('End the final response with one literal line: ::visualize{"path"');
    expect(prompt).toContain("Do not answer with prose only");
    expect(prompt).toContain("User request:\nexplain array in detail");
  });
});
