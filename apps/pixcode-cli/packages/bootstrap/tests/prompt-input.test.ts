import { describe, expect, it } from "vitest";
import { projectInputHistoryAttachments } from "../src/app/prompt-input.js";

describe("projectInputHistoryAttachments", () => {
  it("Only project attachments supported by legacy input history to the storage contract", () => {
    expect(
      projectInputHistoryAttachments([
        {
          content: "pixcode-artifact://session/image",
          path: "[image #1]",
          type: "image",
        },
        {
          content: "data:video/mp4;base64,dmlkZW8=",
          path: "[video #1]",
          type: "video",
        },
        {
          path: "/tmp/notes.txt",
          sourceKind: "clipboard-text",
          type: "file",
        },
        {
          content: "https://example.com",
          type: "url",
        },
      ]),
    ).toEqual([
      {
        content: "pixcode-artifact://session/image",
        path: "[image #1]",
        type: "image",
      },
      {
        path: "/tmp/notes.txt",
        type: "file",
      },
      {
        content: "https://example.com",
        type: "url",
      },
    ]);
  });

  it("Returns undefined if there are no persistable attachments", () => {
    expect(
      projectInputHistoryAttachments([
        {
          content: "data:video/mp4;base64,dmlkZW8=",
          type: "video",
        },
      ]),
    ).toBeUndefined();
  });
});
