import { describe, expect, it, vi } from "vitest";
import { supportsResidentRowsRange } from "./contract.js";

describe("Read-only hot session rowsRange execution side capabilities", () => {
  it("The same CLI is only queried once and is only enabled if explicit true", async () => {
    const client = { request: vi.fn().mockResolvedValue({ residentRowsRange: true }) };
    expect(
      await Promise.all([
        supportsResidentRowsRange(client as never),
        supportsResidentRowsRange(client as never),
      ]),
    ).toEqual([true, true]);
    expect(client.request).toHaveBeenCalledTimes(1);
    const old = { request: vi.fn().mockResolvedValue({}) };
    expect(await supportsResidentRowsRange(old as never)).toBe(false);
  });
  it("If the query fails, it will be processed as not supported and not cached. Please reconfirm next time.", async () => {
    const client = {
      request: vi
        .fn()
        .mockRejectedValueOnce(new Error("Method not found"))
        .mockResolvedValueOnce({ residentRowsRange: true }),
    };
    expect(await supportsResidentRowsRange(client as never)).toBe(false);
    expect(await supportsResidentRowsRange(client as never)).toBe(true);
    expect(client.request).toHaveBeenCalledTimes(2);
  });
});
