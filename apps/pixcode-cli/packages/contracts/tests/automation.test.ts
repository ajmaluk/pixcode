import { describe, expect, it } from "vitest";
import {
  CronCreateInputJsonSchema,
  CronCreateInputSchema,
  CronUpdateInputJsonSchema,
  CronUpdateInputSchema,
} from "../src/tools/automation.js";

describe("automation tool contracts", () => {
  it("CronCreate requires title to remain user's time rule", () => {
    expect(
      CronCreateInputSchema.safeParse({
        cron: "*/20 * * * *",
        delayMinutes: null,
        prompt: "remind me to drink water",
      }).success,
    ).toBe(false);

    expect(CronCreateInputJsonSchema.required).toContain("title");
    // Backward compatibility: delayMinutes is a new relative time capability and must not become required for old callers
    // (Model or client passing only cron/prompt/title) was rejected by schema.
    expect(CronCreateInputJsonSchema.required).not.toContain("delayMinutes");
    expect(CronCreateInputJsonSchema).toHaveProperty(
      "properties.title.description",
      expect.stringContaining("preserves the user's natural-language schedule phrase"),
    );
  });

  it("CronCreate schema explains local five-segment cron and limited-time semantics", () => {
    expect(CronCreateInputJsonSchema).toHaveProperty(
      "properties.cron.description",
      expect.stringContaining("minute hour day-of-month month day-of-week"),
    );
    expect(CronCreateInputJsonSchema).toHaveProperty(
      "properties.cron.description",
      expect.stringContaining("*/20 * * * *"),
    );
    expect(CronCreateInputJsonSchema).toHaveProperty(
      "properties.delayMinutes.description",
      expect.stringContaining("host calculates the future local schedule"),
    );
    expect(CronCreateInputJsonSchema).toHaveProperty(
      "properties.recurring.description",
      expect.stringContaining("true (default)"),
    );
    expect(CronCreateInputJsonSchema).toHaveProperty(
      "properties.maxRuns.description",
      expect.stringContaining("recurring=false"),
    );
    expect(CronCreateInputJsonSchema).toHaveProperty(
      "properties.prompt.description",
      expect.stringContaining("do not ask it to create or schedule another automation"),
    );
  });

  it("CronCreate relative time using structured delayMinutes", () => {
    expect(
      CronCreateInputSchema.parse({
        delayMinutes: 3,
        prompt: "remind me to get water",
        title: "get-water reminder in 3 minutes",
        recurring: false,
      }),
    ).toMatchObject({ delayMinutes: 3, recurring: false });
    // Backward compatibility: when old callers omit delayMinutes (and providers discard null fields),
    // Normal cron creation must be available as is and must not be misinterpreted as a relative task.
    expect(
      CronCreateInputSchema.parse({
        cron: "0 9 * * *",
        prompt: "remind me to drink water at 9 every day",
        title: "daily water reminder at 9",
      }),
    ).toMatchObject({ cron: "0 9 * * *" });
    expect(
      CronCreateInputSchema.parse({
        cron: "*/20 * * * *",
        delayMinutes: null,
        prompt: "remind me to drink water",
        title: "water reminder every 20 minutes",
      }),
    ).toMatchObject({ cron: "*/20 * * * *", delayMinutes: null });
    // cron is still required when delayMinutes is omitted, missing cron must be rejected rather than treated as a relative task.
    expect(
      CronCreateInputSchema.safeParse({
        prompt: "remind me to get water",
        title: "get-water reminder",
      }).success,
    ).toBe(false);
    expect(
      CronCreateInputSchema.safeParse({
        delayMinutes: null,
        prompt: "remind me to get water",
        title: "get-water reminder",
      }).success,
    ).toBe(false);
    // The relative latency is scaled by the host using the real clock, and the model must no longer be submitted to cron at the same time.
    expect(
      CronCreateInputSchema.safeParse({
        cron: "*/5 * * * *",
        delayMinutes: 3,
        prompt: "remind me to get water",
        title: "get-water reminder in 3 minutes",
        recurring: false,
      }).success,
    ).toBe(false);
  });

  it("CronUpdate accepts strictly non-null patches and maintains recurring/maxRuns combined invariants", () => {
    expect(
      CronUpdateInputSchema.parse({
        id: "automation-1",
        title: "new title",
        recurring: true,
        maxRuns: null,
      }),
    ).toEqual({
      id: "automation-1",
      title: "new title",
      recurring: true,
      maxRuns: null,
    });
    expect(
      CronUpdateInputSchema.parse({
        id: "automation-1",
        title: "infinitely looping new title",
        recurring: true,
      }),
    ).toEqual({
      id: "automation-1",
      title: "infinitely looping new title",
      recurring: true,
    });

    expect(CronUpdateInputSchema.safeParse({ id: "automation-1" }).success).toBe(false);
    expect(
      CronUpdateInputSchema.safeParse({
        id: "automation-1",
        cron: "*/6 * * * *",
      }).success,
    ).toBe(false);
    expect(
      CronUpdateInputSchema.safeParse({
        id: "automation-1",
        title: "new title",
        maxRuns: null,
      }).success,
    ).toBe(false);
    expect(
      CronUpdateInputSchema.safeParse({
        id: "automation-1",
        title: "new title",
        recurring: false,
        maxRuns: null,
      }).success,
    ).toBe(false);
    expect(
      CronUpdateInputSchema.safeParse({
        id: "automation-1",
        title: "new title",
        recurring: true,
        maxRuns: 3,
      }).success,
    ).toBe(false);
    expect(
      CronUpdateInputSchema.safeParse({
        id: "automation-1",
        title: "new title",
        prompt: "new prompt",
        enabled: false,
      }).success,
    ).toBe(false);
  });

  it("CronUpdate provider schema forces title synchronization and does not use the provider-internal combination keyword", () => {
    expect(CronUpdateInputJsonSchema.required).toContain("id");
    expect(CronUpdateInputJsonSchema.required).toContain("title");
    expect(CronUpdateInputJsonSchema).toHaveProperty(
      "properties.title.description",
      expect.stringContaining("every 5 minutes to every 6 minutes"),
    );
    // Guard the same specification as core across providers: provider-visible schema prohibits anyOf, etc.
    // provider-internal key. recurring/maxRuns combined invariants are enforced by runtime refine,
    // Model side field description hint.
    expect(CronUpdateInputJsonSchema).not.toHaveProperty("anyOf");
    expect(CronUpdateInputJsonSchema).toHaveProperty(
      "properties.maxRuns.description",
      expect.stringContaining("recurring=true"),
    );
    expect(CronUpdateInputJsonSchema).toHaveProperty(
      "properties.recurring.description",
      expect.stringContaining("Do not combine true with a numeric maxRuns"),
    );
  });

  it("CronCreate long interval period uses intervalUnit + interval to unify carrier", () => {
    // In scenarios where the cron field step size exceeds the limit (including hourly N>24, daily N>31, etc.), uniformly use intervalUnit+interval.
    expect(
      CronCreateInputSchema.parse({
        cron: "0 * * * *",
        intervalUnit: "hourly",
        interval: 50,
        prompt: "send hello every 50 hours",
        title: "send hello every 50 hours",
      }),
    ).toMatchObject({ intervalUnit: "hourly", interval: 50 });
    expect(
      CronCreateInputSchema.parse({
        cron: "0 9 * * *",
        intervalUnit: "daily",
        interval: 40,
        prompt: "send 1+1 every 40 days",
        title: "send 1+1 every 40 days",
      }),
    ).toMatchObject({ intervalUnit: "daily", interval: 40 });

    // interval must be uniformly limited to the 1-200 integer range for UI custom repetitions.
    expect(
      CronCreateInputSchema.parse({
        cron: "* * * * *",
        intervalUnit: "minute",
        interval: 200,
        prompt: "x",
        title: "remind me every 200 minutes",
      }),
    ).toMatchObject({ intervalUnit: "minute", interval: 200 });
    for (const interval of [0, 201, 1.5]) {
      expect(
        CronCreateInputSchema.safeParse({
          cron: "0 9 * * *",
          intervalUnit: "daily",
          interval,
          prompt: "x",
          title: "t",
        }).success,
      ).toBe(false);
    }

    // intervalUnit and interval must be paired: only one passed will be rejected.
    expect(
      CronCreateInputSchema.safeParse({
        cron: "0 9 * * *",
        intervalUnit: "daily",
        prompt: "x",
        title: "t",
      }).success,
    ).toBe(false);
    expect(
      CronCreateInputSchema.safeParse({
        cron: "0 9 * * *",
        interval: 40,
        prompt: "x",
        title: "t",
      }).success,
    ).toBe(false);

    // Mutually exclusive with delayMinutes (one-shot).
    expect(
      CronCreateInputSchema.safeParse({
        cron: "0 9 * * *",
        intervalUnit: "daily",
        interval: 40,
        delayMinutes: 5,
        prompt: "x",
        title: "t",
        recurring: false,
      }).success,
    ).toBe(false);

    // The domain semantics of interval carrier are infinite loops and cannot be disguised as one-time or limited-time tasks.
    for (const invalidMode of [{ recurring: false }, { maxRuns: 2 }]) {
      expect(
        CronCreateInputSchema.safeParse({
          cron: "0 9 * * *",
          intervalUnit: "daily",
          interval: 40,
          prompt: "x",
          title: "remind me every 40 days",
          ...invalidMode,
        }).success,
      ).toBe(false);
    }

    // intervalUnit must be a known enumeration.
    expect(
      CronCreateInputSchema.safeParse({
        cron: "0 9 * * *",
        intervalUnit: "decade",
        interval: 10,
        prompt: "x",
        title: "t",
      }).success,
    ).toBe(false);
  });

  it("CronUpdate supports changing tasks to long interval periods", () => {
    expect(
      CronUpdateInputSchema.parse({
        id: "automation-1",
        title: "send 1+1 every 40 days",
        cron: "0 9 * * *",
        intervalUnit: "daily",
        interval: 40,
      }),
    ).toEqual({
      id: "automation-1",
      title: "send 1+1 every 40 days",
      cron: "0 9 * * *",
      intervalUnit: "daily",
      interval: 40,
    });
    // Bounds are consistent with the UI: 200 is legal, 0 / 201 / decimals must be rejected.
    expect(
      CronUpdateInputSchema.parse({
        id: "automation-1",
        title: "send 1+1 every 200 months",
        cron: "0 9 15 * *",
        intervalUnit: "monthly",
        interval: 200,
      }),
    ).toMatchObject({ intervalUnit: "monthly", interval: 200 });
    for (const interval of [0, 201, 1.5]) {
      expect(
        CronUpdateInputSchema.safeParse({
          id: "automation-1",
          title: "t",
          intervalUnit: "monthly",
          interval,
        }).success,
      ).toBe(false);
    }
    // The interval carrier will switch to an infinite loop and cannot be combined with one-time/limited-time semantics.
    for (const invalidMode of [{ recurring: false }, { maxRuns: 2 }]) {
      expect(
        CronUpdateInputSchema.safeParse({
          id: "automation-1",
          title: "send 1+1 every 40 days",
          intervalUnit: "daily",
          interval: 40,
          ...invalidMode,
        }).success,
      ).toBe(false);
    }

    // Passing only intervalUnit but not interval was rejected.
    expect(
      CronUpdateInputSchema.safeParse({
        id: "automation-1",
        title: "t",
        intervalUnit: "monthly",
      }).success,
    ).toBe(false);
  });
});
