import { describe, expect, it } from "vitest";
import { decideNodePtyRebuild } from "../scripts/node-pty-rebuild.mjs";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

describe("node-pty rebuild decision", () => {
  it("rebuild's ABI registry identifies the currently installed Electron", async () => {
    const require = createRequire(import.meta.url);
    const rebuildRequire = createRequire(require.resolve("@electron/rebuild"));
    const { getAbi } = await import(pathToFileURL(rebuildRequire.resolve("node-abi")).href);
    const electronRoot = dirname(require.resolve("electron/package.json"));
    const electron = JSON.parse(await readFile(join(electronRoot, "package.json"), "utf8"));
    const expectedAbi = (await readFile(join(electronRoot, "abi_version"), "utf8")).trim();
    expect(getAbi(electron.version, "electron")).toBe(expectedAbi);
  });
  it("Skip electron-rebuild when Windows and corresponding prebuild exists", () => {
    expect(
      decideNodePtyRebuild({
        platform: "win32",
        arch: "x64",
        nodePtyRoot: "/repo/node_modules/node-pty",
        existingPaths: new Set(["/repo/node_modules/node-pty/prebuilds/win32-x64/pty.node"]),
      }),
    ).toEqual({
      shouldRebuild: false,
      prebuildPath: "/repo/node_modules/node-pty/prebuilds/win32-x64/pty.node",
      reason: "windows-prebuild-available",
    });
  });

  it("Continue electron-rebuild when Windows lacks corresponding prebuild", () => {
    expect(
      decideNodePtyRebuild({
        platform: "win32",
        arch: "x64",
        nodePtyRoot: "/repo/node_modules/node-pty",
        existingPaths: new Set(),
      }),
    ).toEqual({
      shouldRebuild: true,
      prebuildPath: "/repo/node_modules/node-pty/prebuilds/win32-x64/pty.node",
      reason: "windows-prebuild-missing",
    });
  });

  it("Non-Windows platforms keep electron-rebuild", () => {
    expect(
      decideNodePtyRebuild({
        platform: "darwin",
        arch: "arm64",
        nodePtyRoot: "/repo/node_modules/node-pty",
        existingPaths: new Set(["/repo/node_modules/node-pty/prebuilds/darwin-arm64/pty.node"]),
      }),
    ).toEqual({
      shouldRebuild: true,
      prebuildPath: "/repo/node_modules/node-pty/prebuilds/darwin-arm64/pty.node",
      reason: "non-windows-platform",
    });
  });
});
