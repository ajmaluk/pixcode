import { describe, expect, it } from "vitest";
import type { SessionId, SessionStorePort } from "@pixcode/contracts";
import { readFirstMessageAttribution } from "../src/runtime/methods/input-intent-persistence.js";

describe("Permanent acceptance of the first identity", () => {
  const store = {
    getSessionInputById: async (id: string) =>
      [
        { id: "later", sessionID: "s", admittedSequence: 4, status: "admitted" },
        { id: "first", sessionID: "s", admittedSequence: 0, status: "cancelled" },
      ].find((input) => input.id === id) ?? null,
  } as unknown as SessionStorePort;
  it("In persistent admission order rather than execution order, canceling the first entry does not promote subsequent inputs", async () => {
    expect(await readFirstMessageAttribution(store, "s" as SessionId, "first", 0)).toBe(true);
    expect(await readFirstMessageAttribution(store, "s" as SessionId, "later", 0)).toBe(false);
  });
  it("Read the same ledger after reopening; old history lacks admission records and cannot guess the first entry", async () => {
    expect(await readFirstMessageAttribution(store, "s" as SessionId, "later", 12)).toBe(false);
    expect(await readFirstMessageAttribution(store, "s" as SessionId, "first", 12)).toBeUndefined();
    expect(await readFirstMessageAttribution(store, "s" as SessionId, "legacy", 0)).toBeUndefined();
    expect(
      await readFirstMessageAttribution(undefined, "s" as SessionId, "first", 0),
    ).toBeUndefined();
  });
});
