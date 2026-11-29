import { describe, expect, it } from "vitest";
import { hasAssistantReplyForUserTurn } from "./e2e/helpers/conversation-turn-evidence.js";

describe("The renewal must have a new reply for this round", () => {
  it("Old replies and new user lines cannot pretend to be new replies", () => {
    expect(
      hasAssistantReplyForUserTurn(
        [
          { role: "user", text: "FIRST" },
          { role: "assistant", text: "SAME_REPLY" },
          { role: "user", text: "FOLLOW:turn-1:" },
        ],
        "FOLLOW:turn-1:",
        "SAME_REPLY",
      ),
    ).toBe(false);
  });
  it("Only replies corresponding to the new user will pass.", () => {
    expect(
      hasAssistantReplyForUserTurn(
        [
          { role: "assistant", text: "SAME_REPLY" },
          { role: "user", text: "FOLLOW:turn-1:" },
          { role: "assistant", text: "SAME_REPLY" },
        ],
        "FOLLOW:turn-1:",
        "SAME_REPLY",
      ),
    ).toBe(true);
  });
  it("Replies after repeated user or another input cannot be counted as successful for the current round.", () => {
    expect(
      hasAssistantReplyForUserTurn(
        [
          { role: "user", text: "FOLLOW:turn-1:" },
          { role: "user", text: "FOLLOW:turn-1:" },
          { role: "assistant", text: "SAME_REPLY" },
        ],
        "FOLLOW:turn-1:",
        "SAME_REPLY",
      ),
    ).toBe(false);
    expect(
      hasAssistantReplyForUserTurn(
        [
          { role: "user", text: "FOLLOW:turn-1:" },
          { role: "user", text: "ANOTHER_TURN" },
          { role: "assistant", text: "SAME_REPLY" },
        ],
        "FOLLOW:turn-1:",
        "SAME_REPLY",
      ),
    ).toBe(false);
  });
});
