import { expect, it } from "vitest";
import { createLocalRecorder } from "./contract.example.js";

it("Commands without observation context do not establish phase facts", () => {
  const facts: unknown[] = [];
  const recorder = createLocalRecorder((fact) => facts.push(fact));
  try {
    recorder.receive(
      {
        commandId: "command",
        clientId: "client",
        sessionId: "session",
        type: "sendText",
        payload: {},
        issuedAt: 1,
      },
      false,
    );
    expect(facts).toEqual([]);
    expect(recorder.forSession("session")).toBeUndefined();
  } finally {
    recorder.clear();
  }
});
