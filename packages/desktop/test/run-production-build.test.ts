import { describe, expect, it } from "vitest";
import {
  createDesktopProductionBuildPlan,
  resolveDesktopBuildCwd,
  resolveDesktopProductionCleanPaths,
} from "../scripts/run-production-build.mjs";

// On Windows, normalize will convert the /repo/ prefix to E:\repo\, causing path matching to fail.
const isWindows = process.platform === "win32";

describe("createDesktopProductionBuildPlan", () => {
  it("Production builds should be enabled uniformly on all platforms through explicit environment variables", () => {
    const plan = createDesktopProductionBuildPlan({
      cwd: "/repo/packages/desktop",
      baseEnv: { PATH: "/usr/bin" },
    });

    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({
      label: "desktop production bundles",
      parallel: [
        {
          command: "pnpm",
          args: ["exec", "tsup"],
          env: {
            PATH: "/usr/bin",
            NODE_ENV: "production",
          },
        },
        {
          command: "pnpm",
          args: ["exec", "vite", "build"],
          env: {
            PATH: "/usr/bin",
            NODE_ENV: "production",
          },
        },
      ],
    });
  });

  it("The default build cwd should be in the desktop package root directory, not the scripts subdirectory", () => {
    expect(resolveDesktopBuildCwd()).toMatch(/packages[\\/]desktop$/);
  });

  (isWindows ? it.skip : it)(
    "Production build cleans old out artifacts that would enter app.asar while preserving metadata",
    () => {
      expect(resolveDesktopProductionCleanPaths("/repo/packages/desktop")).toEqual([
        "/repo/packages/desktop/out/main",
        "/repo/packages/desktop/out/host",
        "/repo/packages/desktop/out/preinstalled-tools",
        "/repo/packages/desktop/out/preload",
        "/repo/packages/desktop/out/renderer",
        "/repo/packages/desktop/out/plugin-sandbox",
        "/repo/packages/desktop/out/extension-host",
        "/repo/packages/desktop/out/.main-build-ready",
        "/repo/packages/desktop/out/.host-build-ready",
        "/repo/packages/desktop/out/.preload-build-ready",
        "/repo/packages/desktop/out/.extension-host-build-ready",
      ]);
    },
  );
});
