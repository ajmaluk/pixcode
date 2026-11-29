import { describe, expect, it } from "vitest";
import {
  OffPeakCreateInputJsonSchema,
  OffPeakCreateInputSchema,
  OffPeakCreateOutputSchema,
  OffPeakListInputSchema,
  OffPeakTaskSummarySchema,
} from "../src/tools/off-peak.js";

describe("OffPeakCreateInputSchema (D49-4 parameter surface)", () => {
  it("title/prompt is required, the rest are optional", () => {
    expect(
      OffPeakCreateInputSchema.safeParse({ title: "t", prompt: "p" }).success,
    ).toBe(true);
    expect(OffPeakCreateInputSchema.safeParse({ title: "t" }).success).toBe(false);
    expect(OffPeakCreateInputSchema.safeParse({ prompt: "p" }).success).toBe(false);
    expect(OffPeakCreateInputSchema.safeParse({ title: "  ", prompt: "p" }).success).toBe(false);
  });

  it("The prompt parameter description enters the visible schema of the model, which must be D50 binding session semantics (computer review CR-01)", () => {
    const properties = (OffPeakCreateInputJsonSchema as { properties: Record<string, { description?: string }> })
      .properties;
    const description = properties.prompt?.description ?? "";
    expect(description).toContain("continues THIS conversation");
    expect(description).not.toMatch(/fresh|without relying|self-contained|NEW session/);
  });

  it("permissionMode only accepts product four-level vocabulary", () => {
    for (const mode of ["build", "edit", "plan", "yolo"]) {
      expect(
        OffPeakCreateInputSchema.safeParse({ title: "t", prompt: "p", permissionMode: mode })
          .success,
      ).toBe(true);
    }
    expect(
      OffPeakCreateInputSchema.safeParse({
        title: "t",
        prompt: "p",
        permissionMode: "bypassPermissions",
      }).success,
    ).toBe(false);
  });

  it("strict: Reject unknown keys (workspace/credentials are not model input parameters)", () => {
    expect(
      OffPeakCreateInputSchema.safeParse({
        title: "t",
        prompt: "p",
        workspacePath: "/tmp",
      }).success,
    ).toBe(false);
  });
});

describe("OffPeak output and list schema", () => {
  it("Minimum surface of task snapshot: does not include cross-border fields such as serverTicketId", () => {
    const parsed = OffPeakTaskSummarySchema.safeParse({
      offPeakTaskId: "offpeak-1",
      title: "t",
      status: "queued",
      queuePosition: 3,
      createdAt: 1,
      serverTicketId: "ticket-1",
    });
    expect(parsed.success).toBe(false);
  });

  it("create output = task + message", () => {
    expect(
      OffPeakCreateOutputSchema.safeParse({
        task: { offPeakTaskId: "offpeak-1", title: "t", status: "queued", createdAt: 1 },
        message: "Created idle-time task offpeak-1.",
      }).success,
    ).toBe(true);
  });

  it("list no parameters", () => {
    expect(OffPeakListInputSchema.safeParse({}).success).toBe(true);
    expect(OffPeakListInputSchema.safeParse({ status: "queued" }).success).toBe(false);
  });
});
