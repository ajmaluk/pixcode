import { describe, expect, it, vi } from "vitest";

const { oraMock } = vi.hoisted(() => ({
  oraMock: vi.fn(),
}));

vi.mock("ora", () => ({
  default: oraMock,
}));

import { createStatusPrinter } from "../../../scripts/release-it/task-status-printer.mjs";

describe("createStatusPrinter", () => {
  it("Only output task name and status", () => {
    const api = {
      start: vi.fn(),
      succeed: vi.fn(),
      fail: vi.fn(),
    };
    oraMock.mockReturnValue(api);

    const printer = createStatusPrinter("Rewrite changelog");
    printer.start("start");
    printer.succeed("done");
    printer.fail("failed");

    expect(oraMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isEnabled: true,
        stream: process.stderr,
      }),
    );
    expect(api.start).toHaveBeenCalledWith("Rewrite changelog start");
    expect(api.succeed).toHaveBeenCalledWith("Rewrite changelog done");
    expect(api.fail).toHaveBeenCalledWith("Rewrite changelog failed");
  });
});
