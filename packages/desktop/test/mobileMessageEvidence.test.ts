import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { readV4UserMessagesInBrowser } from "./e2e/helpers/mobile-message-evidence.js";

function readRows(rows: Array<{ id: string; role: string; text: string; visible?: boolean }>) {
  const nodes = rows.map((row) => ({
    innerText: row.text,
    classList: { contains: (value: string) => value === `group/${row.role}-row` },
    getAttribute: () => row.id,
    getClientRects: () => (row.visible === false ? [] : [1]),
  }));
  return runInNewContext(`(${readV4UserMessagesInBrowser.toString()})("pane")`, {
    __name: (value: unknown) => value,
    document: {
      body: { innerText: "MOBILE MOBILE DESKTOP sidebar title" },
      querySelector: () => ({ querySelectorAll: () => nodes }),
    },
  });
}

describe("Input attribution evidence for mobile transcripts", () => {
  it("Ignore page titles, helper quotes, and hide old rows, retaining only user row order", () => {
    expect(
      readRows([
        { id: "old", role: "user", text: "MOBILE", visible: false },
        { id: "a", role: "user", text: "MOBILE" },
        { id: "reply", role: "assistant", text: "MOBILE DESKTOP" },
        { id: "b", role: "user", text: "DESKTOP" },
      ]),
    ).toEqual([
      { id: "a", text: "MOBILE" },
      { id: "b", text: "DESKTOP" },
    ]);
  });
  it("Two lines of the same input must be duplicated, and duplicates cannot be removed by text or ID to cover up playback errors.", () => {
    expect(
      readRows([
        { id: "same", role: "user", text: "MOBILE" },
        { id: "same", role: "user", text: "MOBILE" },
      ]),
    ).toHaveLength(2);
  });
});
