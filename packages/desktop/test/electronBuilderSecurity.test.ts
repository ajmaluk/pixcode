import { afterEach, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { NsisUpdater } from "electron-updater";
import { writeWindowsUpdatePublisher } from "../scripts/windows-update-publisher.mjs";

const require = createRequire(import.meta.url);

it("Windows update publishers come from signed apps and retain the original update configuration", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-update-publisher-"));
  const configPath = join(root, "resources/app-update.yml");
  try {
    await mkdir(join(root, "resources"));
    await writeFile(
      configPath,
      "provider: generic\nurl: https://updates.example.com\nupdaterCacheDirName: example-updater\n",
    );
    const readSignature = vi.fn(async () => ({
      status: 0,
      subject: "CN=Example Publisher, O=Example Company, C=US",
    }));
    vi.stubEnv("PIXCODE_WINDOWS_UPDATE_TRUSTED_PUBLISHER_DNS", "invalid retired setting");
    await writeWindowsUpdatePublisher({
      appOutDir: root,
      executableName: "Example",
      readSignature,
    });
    expect(readSignature).toHaveBeenCalledWith(join(root, "Example.exe"));
    expect(parseYaml(await readFile(configPath, "utf8"))).toEqual({
      provider: "generic",
      url: "https://updates.example.com",
      updaterCacheDirName: "example-updater",
      publisherName: ["CN=Example Publisher, O=Example Company, C=US"],
    });
    // Consume the build configuration with the real updater of the locked version and confirm that it no longer falls into the check-free branch with missing publisherName.
    const updater = new NsisUpdater(null, {
      version: "1.0.0",
      name: "Example",
      isPackaged: true,
      appUpdateConfigPath: configPath,
      userDataPath: root,
      baseCachePath: root,
      whenReady: async () => {},
      relaunch: () => {},
      quit: () => {},
      onQuit: () => {},
    });
    const verifier = vi.fn(async () => null as string | null);
    updater.verifyUpdateCodeSignature = verifier;
    const verify = updater as unknown as { verifySignature(path: string): Promise<string | null> };
    const installer = join(root, "update.exe");
    expect(await verify.verifySignature(installer)).toBeNull();
    expect(verifier).toHaveBeenCalledWith(
      ["CN=Example Publisher, O=Example Company, C=US"],
      installer,
    );
    verifier.mockResolvedValueOnce("invalid signature");
    expect(await verify.verifySignature(installer)).toBe("invalid signature");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it.each([
  { status: 1, subject: "CN=Example" },
  { status: 0, subject: "" },
  { status: 0, subject: null },
])(
  "Publishable update configuration not generated with invalid signature or missing publisher %j",
  async (signature) => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-update-publisher-"));
    const configPath = join(root, "resources/app-update.yml");
    const original = "provider: generic\nurl: https://updates.example.com\n";
    try {
      await mkdir(join(root, "resources"));
      await writeFile(configPath, original);
      await expect(
        writeWindowsUpdatePublisher({
          appOutDir: root,
          executableName: "Example",
          readSignature: async () => signature,
        }),
      ).rejects.toThrow();
      expect(await readFile(configPath, "utf8")).toBe(original);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

it("Build fails with signature read error or missing update configuration", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-update-publisher-"));
  try {
    await expect(
      writeWindowsUpdatePublisher({
        appOutDir: root,
        executableName: "Example",
        readSignature: async () => {
          throw new Error("signature unavailable");
        },
      }),
    ).rejects.toThrow("signature unavailable");
    await expect(
      writeWindowsUpdatePublisher({
        appOutDir: root,
        executableName: "Example",
        readSignature: async () => ({ status: 0, subject: "CN=Example" }),
      }),
    ).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("Accurately locking Electron 44 and supporting packaged update toolchain", async () => {
  const desktopPackage = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );

  expect(desktopPackage.devDependencies.electron).toBe("44.7.0");
  expect(desktopPackage.devDependencies["electron-builder"]).toBe("26.17.0");
  expect(desktopPackage.dependencies["electron-updater"]).toBe("6.8.10");
  expect(require("electron-builder/package.json").version).toBe("26.17.0");
  expect(require("electron-updater/package.json").version).toBe("6.8.10");
});

it("The installation package uses the only Electron version in the desktop dependency and declares a macOS 13 minimum limit", async () => {
  const desktopPackage = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  const { default: config } = await import("../electron-builder.config.js");

  expect(config.electronVersion).toBe(desktopPackage.devDependencies.electron);
  expect(config.mac?.minimumSystemVersion).toBe("13.0.0");
});

it("macOS afterExtract retains the original Electron license from app Resources", async () => {
  vi.stubEnv("PIXCODE_TARGET_OS", "darwin");
  const { default: config } = await import("../electron-builder.config.js");
  const root = await mkdtemp(join(tmpdir(), "pixcode-electron-license-mac-"));
  const appName = "Electron.app";
  const resources = join(root, appName, "Contents", "Resources");
  try {
    await mkdir(resources, { recursive: true });
    await writeFile(join(resources, "LICENSE.electron.txt"), "electron-license");
    await writeFile(join(resources, "LICENSES.chromium.html"), "chromium-license");

    await config.afterExtract?.({
      appOutDir: root,
      electronPlatformName: "darwin",
      packager: { info: { framework: { distMacOsAppName: appName, version: "44.7.0" } } },
    } as never);

    expect(await readFile(join(resources, "licenses/electron/LICENSE"), "utf8")).toBe(
      "electron-license",
    );
    expect(
      await readFile(join(resources, "licenses/electron/LICENSES.chromium.html"), "utf8"),
    ).toBe("chromium-license");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("Windows afterExtract continues to preserve the original Electron license from the appOutDir root directory", async () => {
  vi.stubEnv("PIXCODE_TARGET_OS", "win32");
  const { default: config } = await import("../electron-builder.config.js");
  const root = await mkdtemp(join(tmpdir(), "pixcode-electron-license-win-"));
  const resources = join(root, "resources");
  try {
    await mkdir(resources, { recursive: true });
    await writeFile(join(root, "LICENSE.electron.txt"), "electron-license");
    await writeFile(join(root, "LICENSES.chromium.html"), "chromium-license");

    await config.afterExtract?.({
      appOutDir: root,
      electronPlatformName: "win32",
      packager: { info: { framework: { distMacOsAppName: "Electron.app", version: "44.7.0" } } },
    } as never);

    expect(await readFile(join(resources, "licenses/electron/LICENSE"), "utf8")).toBe(
      "electron-license",
    );
    expect(
      await readFile(join(resources, "licenses/electron/LICENSES.chromium.html"), "utf8"),
    ).toBe("chromium-license");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("Packaging must fail when production dependencies are missing", async () => {
  const { default: config } = await import("../electron-builder.config.js");

  expect(config.allowMissingDependencies).toBe(false);
});

it("Windows package closes Node Inspector, retaining RunAsNode required by Agent", async () => {
  vi.stubEnv("PIXCODE_TARGET_OS", "win32");
  const { default: config } = await import("../electron-builder.config.js");

  expect(config.electronFuses?.enableNodeCliInspectArguments).toBe(false);
  expect(config.electronFuses?.runAsNode).toBeUndefined();
  expect(config.win?.verifyUpdateCodeSignature).toBe(true);
});

it.each(["darwin", "linux"])("%s preserves the existing fuse configuration", async (platform) => {
  vi.stubEnv("PIXCODE_TARGET_OS", platform);
  const { default: config } = await import("../electron-builder.config.js");

  expect(config.electronFuses).toBeUndefined();
});

it("DMG contents must not reference hidden files generated within the image", async () => {
  const { default: config } = await import("../electron-builder.config.js");

  // dmgbuild of dmg-builder@1.2.5 will treat each type:"file" entry as a real source file ditto;
  // Hidden files such as .background/.VolumeIcon are generated within the image by dmgbuild and are included in contents
  // Will hard fail with "Cannot get the real path" during the DMG phase.
  const fileEntries = (config.dmg?.contents ?? []).filter((item) => item.type === "file");
  const generatedHiddenFiles = fileEntries.filter(
    (item) =>
      typeof item.path === "string" &&
      (item.path.startsWith(".") ||
        item.path.includes("/.background") ||
        item.path.includes("/.VolumeIcon")),
  );
  expect(generatedHiddenFiles).toEqual([]);
});

it("files rule pruning has been verified as a build-time dependency and retained @babel/runtime", async () => {
  const { default: config } = await import("../electron-builder.config.js");
  const files = config.files as string[];

  // 26.17 The collector collects packets according to the lockfile full platform map. The following depends on the full warehouse runtime code grep
  // Confirmed zero reference, belonging to the part of the build chain that was mistakenly included in app.asar (2026-10-26 asar package-by-package reconciliation).
  for (const pattern of [
    "!node_modules/shadcn/**",
    "!node_modules/@ts-morph/**",
    "!node_modules/ts-morph/**",
    "!node_modules/@babel/**",
    "!node_modules/caniuse-lite/**",
    "!node_modules/browserslist/**",
    "!node_modules/baseline-browser-mapping/**",
    "!node_modules/node-gyp/**",
    "!node_modules/node-addon-api/**",
    "!node_modules/cpu-features/**",
    "!node_modules/nan/**",
  ]) {
    expect(files).toContain(pattern);
  }
  // @babel/runtime is required by some libraries when running, and the re-inclusion must be later than the entire directory is excluded (post-order mode takes precedence).
  expect(files.indexOf("node_modules/@babel/runtime/**")).toBeGreaterThan(
    files.indexOf("!node_modules/@babel/**"),
  );
});
