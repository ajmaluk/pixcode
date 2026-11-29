import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  isRealComputerUseProducerInstalled,
  readComputerUseProducer,
} from "../scripts/computer-use-producer.mjs";
import { stageDevCuaPluginRuntime } from "../../../scripts/stage-dev-cua-plugin-runtime.mjs";

const roots: string[] = [];

function createWorkspace(cuaManifest: Record<string, unknown> | null) {
  const root = mkdtempSync(join(tmpdir(), "pixcode-cua-producer-"));
  roots.push(root);
  const desktopRoot = join(root, "packages", "desktop");
  mkdirSync(desktopRoot, { recursive: true });
  if (cuaManifest) {
    const cuaDir = join(root, "node_modules", "@pixcode", "pixcode-cua");
    mkdirSync(cuaDir, { recursive: true });
    writeFileSync(join(cuaDir, "package.json"), JSON.stringify(cuaManifest));
  }
  return desktopRoot;
}

afterEach(() => {
  while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("Computer Use producer detection", () => {
  it("Real producer: installed and no placeholder declared", () => {
    const desktopRoot = createWorkspace({ name: "@pixcode/pixcode-cua", version: "0.6.4" });
    expect(readComputerUseProducer({ desktopPackageRoot: desktopRoot })).toMatchObject({
      installed: true,
      placeholder: false,
    });
    expect(isRealComputerUseProducerInstalled({ desktopPackageRoot: desktopRoot })).toBe(true);
  });

  it("Open source placeholder package: declaring pixcodeCuaPlaceholder is not considered a real producer", () => {
    const desktopRoot = createWorkspace({
      name: "@pixcode/pixcode-cua",
      pixcodeCuaPlaceholder: true,
    });
    expect(readComputerUseProducer({ desktopPackageRoot: desktopRoot })).toMatchObject({
      installed: true,
      placeholder: true,
    });
    expect(isRealComputerUseProducerInstalled({ desktopPackageRoot: desktopRoot })).toBe(false);
  });

  it("If no producer is installed, it is not considered a real producer.", () => {
    const desktopRoot = createWorkspace(null);
    expect(readComputerUseProducer({ desktopPackageRoot: desktopRoot }).installed).toBe(false);
    expect(isRealComputerUseProducerInstalled({ desktopPackageRoot: desktopRoot })).toBe(false);
  });

  it("The dev plug-in under the placeholder package is directly skipped when running, and sharp and plug-in lists are not required.", () => {
    const desktopRoot = createWorkspace({
      name: "@pixcode/pixcode-cua",
      pixcodeCuaPlaceholder: true,
    });
    expect(
      stageDevCuaPluginRuntime({
        env: { PIXCODE_CUA_DEV_MODE: "1" },
        desktopPackageRoot: desktopRoot,
        pluginRoot: join(desktopRoot, "missing-plugin"),
      }),
    ).toEqual([]);
  });
});
