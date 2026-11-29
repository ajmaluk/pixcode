import { describe, expect, it } from "vitest";
import { resolveSpawnRuntimeOptions } from "../../../scripts/spawn-command.mjs";

describe("spawn command runtime options", () => {
  it("When executing pnpm alias under Windows, you should also explicitly enter the shell and let cmd parse the shim by itself.", () => {
    expect(resolveSpawnRuntimeOptions("pnpm", "win32")).toEqual({ shell: true });
  });

  it("When executing the cmd packaging script under Windows, you should explicitly enter the shell", () => {
    expect(resolveSpawnRuntimeOptions("pnpm.cmd", "win32")).toEqual({ shell: true });
  });

  it("Non-Windows platforms should not force shell opening for cmd wrapper scripts", () => {
    expect(resolveSpawnRuntimeOptions("pnpm.cmd", "darwin")).toEqual({});
  });
});
