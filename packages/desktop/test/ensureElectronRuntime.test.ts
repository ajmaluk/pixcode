import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureElectronRuntime } from "../scripts/ensure-electron-runtime.mjs";

const roots: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const packageRoot = await mkdtemp(join(tmpdir(), "pixcode-electron-runtime-"));
  roots.push(packageRoot);
  await writeFile(join(packageRoot, "install.js"), "");
  const binary = join(packageRoot, "dist", "electron");
  const install = async () => {
    await mkdir(join(packageRoot, "dist"), { recursive: true });
    await writeFile(join(packageRoot, "path.txt"), "electron\n");
    await writeFile(binary, "fixture binary");
  };
  return { packageRoot, binary, install };
}

describe("Electron runtime readiness", () => {
  it.each([
    [undefined, "https://npmmirror.com/mirrors/electron/"],
    ["", "https://npmmirror.com/mirrors/electron/"],
    ["   ", "https://npmmirror.com/mirrors/electron/"],
    ["https://electron.example.com/", "https://electron.example.com/"],
  ])(
    "Use %s when installing the child process image as %s, and do not overwrite the parent process environment",
    async (mirror, expected) => {
      vi.stubEnv("ELECTRON_MIRROR", mirror);
      const { packageRoot, binary } = await fixture();
      await writeFile(
        join(packageRoot, "install.js"),
        `
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
(async () => {
  await mkdir(join(__dirname, 'dist'), { recursive: true });
  await writeFile(join(__dirname, 'dist', 'electron'), process.env.ELECTRON_MIRROR || 'missing');
  await writeFile(join(__dirname, 'path.txt'), 'electron');
})();
`,
      );
      expect(await ensureElectronRuntime({ packageRoot })).toBe(binary);
      expect(await readFile(binary, "utf8")).toBe(expected);
      expect(process.env.ELECTRON_MIRROR).toBe(mirror);
    },
  );

  it("Preserve npm explicit image configuration and other installation environment variables", async () => {
    vi.stubEnv("npm_config_electron_mirror", "https://electron.example.com/");
    const { packageRoot, binary } = await fixture();
    await writeFile(
      join(packageRoot, "install.js"),
      `
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
(async () => {
  await mkdir(join(__dirname, 'dist'), { recursive: true });
  await writeFile(join(__dirname, 'dist', 'electron'), process.env.npm_config_electron_mirror);
  await writeFile(join(__dirname, 'path.txt'), 'electron');
})();
`,
    );
    expect(await ensureElectronRuntime({ packageRoot })).toBe(binary);
    expect(await readFile(binary, "utf8")).toBe("https://electron.example.com/");
  });

  it("Reuse the binary that already exists in the official path.txt without repeated installation", async () => {
    const { packageRoot, binary, install } = await fixture();
    await install();
    const installRuntime = vi.fn();
    expect(await ensureElectronRuntime({ packageRoot, installRuntime })).toBe(binary);
    expect(installRuntime).not.toHaveBeenCalled();
  });

  it("Clean installation without postinstall waits for the official installation script to complete before returning to the path", async () => {
    const { packageRoot, binary, install } = await fixture();
    const installation = Promise.withResolvers<void>();
    const installRuntime = vi.fn(async () => {
      await installation.promise;
      await install();
    });
    const completed = vi.fn();
    const pending = ensureElectronRuntime({ packageRoot, installRuntime }).then(completed);
    await vi.waitFor(() => expect(installRuntime).toHaveBeenCalledOnce());
    expect(completed).not.toHaveBeenCalled();
    installation.resolve();
    await pending;
    expect(completed).toHaveBeenCalledWith(binary);
  });

  it("path.txt remains but is re-prepared when the binary is missing", async () => {
    const { packageRoot, binary, install } = await fixture();
    await writeFile(join(packageRoot, "path.txt"), "electron");
    const installRuntime = vi.fn(install);
    expect(await ensureElectronRuntime({ packageRoot, installRuntime })).toBe(binary);
    expect(installRuntime).toHaveBeenCalledOnce();
  });

  it("If the installation fails, it will propagate directly; if it exits successfully but the binary is missing, the old path will not be returned.", async () => {
    const { packageRoot } = await fixture();
    const failure = new Error("installer failed");
    await expect(
      ensureElectronRuntime({
        packageRoot,
        installRuntime: async () => {
          throw failure;
        },
      }),
    ).rejects.toBe(failure);
    await expect(
      ensureElectronRuntime({ packageRoot, installRuntime: async () => {} }),
    ).rejects.toThrow("Electron binary unavailable");
  });

  it("The actual asynchronous subprocess installation script outputs the executable path", async () => {
    const { packageRoot, binary } = await fixture();
    await writeFile(
      join(packageRoot, "install.js"),
      `
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
(async () => {
  await mkdir(join(__dirname, 'dist'), { recursive: true });
  await writeFile(join(__dirname, 'dist', 'electron'), 'binary');
  await writeFile(join(__dirname, 'path.txt'), 'electron');
})();
`,
    );
    expect(await ensureElectronRuntime({ packageRoot })).toBe(binary);
  });
});
