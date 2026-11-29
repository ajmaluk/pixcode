import { describe, expect, it, vi } from "vitest";
import { V4InteractionRegistry } from "../src/pixcode-protocol-v4/interaction-registry.js";

describe("full access unique answer", () => {
  it("No response will be given before the update is completed. Shared submission will be called repeatedly and verified with the session.", async () => {
    const registry = new V4InteractionRegistry();
    let complete!: () => void;
    const operation = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const fullAccess = vi.fn(() => operation);
    const reply = vi.fn();
    registry.register("p", reply, { sessionId: "s", kind: "other", fullAccess });
    await expect(registry.resolvePermissionMode("p", "other", "yolo")).rejects.toThrow(
      "not supported",
    );
    const first = registry.resolvePermissionMode("p", "s", "yolo");
    const duplicate = registry.resolvePermissionMode("p", "s", "guarded");
    expect(registry.resolve("p", { optionId: "deny" })).toBe(false);
    expect(reply).not.toHaveBeenCalled();
    complete();
    expect(await Promise.all([first, duplicate])).toEqual([true, false]);
    expect(fullAccess).toHaveBeenCalledExactlyOnceWith("yolo");
    expect(reply).toHaveBeenCalledExactlyOnceWith({ optionId: "allowOnce" });
    expect(await registry.resolvePermissionMode("p", "s", "yolo")).toBe(false);
  });
  it("If the save fails, the approval will be retained and you can try again; ordinary Q&A does not allow forgery capabilities", async () => {
    const registry = new V4InteractionRegistry();
    const fullAccess = vi
      .fn()
      .mockRejectedValueOnce(new Error("disk full"))
      .mockResolvedValue(undefined);
    const reply = vi.fn();
    registry.register("p", reply, { sessionId: "s", kind: "other", fullAccess });
    await expect(registry.resolvePermissionMode("p", "s", "yolo")).rejects.toThrow("disk full");
    expect(reply).not.toHaveBeenCalled();
    expect(registry.has("p")).toBe(true);
    await registry.resolvePermissionMode("p", "s", "yolo");
    registry.register("question", vi.fn(), { sessionId: "s", kind: "other" });
    await expect(registry.resolvePermissionMode("question", "s", "yolo")).rejects.toThrow(
      "not supported",
    );
  });
});
