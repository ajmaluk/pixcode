import { describe, expect, it } from "vitest";
import { createHookExecutionDescriptor } from "../src/hooks/display-metadata.js";

describe("workspace hook project provenance", () => {
  it("project source explicit clientVisible, does not fall back to internal", () => {
    expect(
      createHookExecutionDescriptor(
        {
          type: "command",
          command: "./scripts/session-start.sh",
          source: { kind: "project", path: "/workspace/.pixcode/config.json" },
        },
        60_000,
      ),
    ).toMatchObject({
      clientVisible: true,
      sourceKind: "project",
      sourcePath: "/workspace/.pixcode/config.json",
    });
  });
});
