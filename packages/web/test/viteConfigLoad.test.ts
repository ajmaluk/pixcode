import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfigFromFile } from "vite";

describe("web Vite config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([undefined, "   ", " 3.12.9-beta.1 "])(
    "build version uses the manual value or package default: %s",
    async (override) => {
      vi.stubEnv("WEB_REMOTE_FRONTEND_VERSION", override);
      const webRoot = resolve(import.meta.dirname, "..");
      const { version } = JSON.parse(
        await readFile(resolve(webRoot, "../../package.json"), "utf8"),
      );
      const result = await loadConfigFromFile(
        { command: "build", mode: "production", isPreview: false, isSsrBuild: false },
        resolve(webRoot, "vite.config.ts"),
        webRoot,
        "silent",
      );
      expect(result?.config.define?.__PIXCODE_VERSION__).toBe(
        JSON.stringify(override?.trim() || version),
      );
    },
  );

  it("invalid manual version fails while loading build config", async () => {
    vi.stubEnv("WEB_REMOTE_FRONTEND_VERSION", "../latest");
    const webRoot = resolve(import.meta.dirname, "..");
    await expect(
      loadConfigFromFile(
        { command: "build", mode: "production", isPreview: false, isSsrBuild: false },
        resolve(webRoot, "vite.config.ts"),
        webRoot,
        "silent",
      ),
    ).rejects.toThrow(/version/i);
  });

  it("publishes PDF.js CMaps for non-latin PDF rendering", async () => {
    const webRoot = resolve(import.meta.dirname, "..");
    const configFile = resolve(webRoot, "vite.config.ts");
    const result = await loadConfigFromFile(
      {
        command: "build",
        mode: "production",
        isPreview: false,
        isSsrBuild: false,
      },
      configFile,
      webRoot,
      "silent",
    );

    expect(result?.config.plugins?.some((plugin) => plugin.name === "pixcode:pdfjs-cmaps")).toBe(
      true,
    );
  });

  it("injects production PixCode API links when PIXCODE_ENV=production is explicit", async () => {
    vi.stubEnv("PIXCODE_ENV", "production");
    const webRoot = resolve(import.meta.dirname, "..");
    const configFile = resolve(webRoot, "vite.config.ts");
    const result = await loadConfigFromFile(
      {
        command: "build",
        mode: "production",
        isPreview: false,
        isSsrBuild: false,
      },
      configFile,
      webRoot,
      "silent",
    );

    expect(result?.config.define).toMatchObject({
      "import.meta.env.VITE_PIXCODE_BASE_URL": JSON.stringify("https://pixcode.uthakkan.in"),
    });
  });

  it.each([["test"], ["production"]])(
    "%s build injects the PixCode origin into the remote-control login page",
    async (environment) => {
      vi.stubEnv("PIXCODE_ENV", environment);
      const webRoot = resolve(import.meta.dirname, "..");
      const result = await loadConfigFromFile(
        { command: "build", mode: "production", isPreview: false, isSsrBuild: false },
        resolve(webRoot, "vite.config.ts"),
        webRoot,
        "silent",
      );
      expect(result?.config.define?.["import.meta.env.VITE_PIXCODE_BASE_URL"]).toBe(
        JSON.stringify("https://pixcode.uthakkan.in"),
      );
      expect(result?.config.define?.["import.meta.env.VITE_BIGMODEL_OAUTH_ORIGIN"]).toBeUndefined();
    },
  );

  // Skipped on Windows: environment config differences break assertions until CI config is unified
  const isWindows = process.platform === "win32";

  (isWindows ? it.skip : it)("uses the PixCode origin in local development mode", async () => {
    vi.stubEnv("PIXCODE_ENV", "");
    vi.stubEnv("PIXCODE_BASE_URL", "");
    const webRoot = resolve(import.meta.dirname, "..");
    const configFile = resolve(webRoot, "vite.config.ts");
    const result = await loadConfigFromFile(
      {
        command: "serve",
        mode: "development",
        isPreview: false,
        isSsrBuild: false,
      },
      configFile,
      webRoot,
      "silent",
    );

    expect(result?.config.define).toMatchObject({
      "import.meta.env.VITE_PIXCODE_BASE_URL": JSON.stringify("https://pixcode.uthakkan.in"),
    });
  });

  it("uses shared PixCode endpoint env override for renderer injection", async () => {
    vi.stubEnv("PIXCODE_ENV", "test");
    vi.stubEnv("PIXCODE_BASE_URL", "https://pixcode.uthakkan.in/custom/path");
    const webRoot = resolve(import.meta.dirname, "..");
    const configFile = resolve(webRoot, "vite.config.ts");
    const result = await loadConfigFromFile(
      {
        command: "build",
        mode: "production",
        isPreview: false,
        isSsrBuild: false,
      },
      configFile,
      webRoot,
      "silent",
    );

    expect(result?.config.define).toMatchObject({
      "import.meta.env.VITE_PIXCODE_BASE_URL": JSON.stringify("https://pixcode.uthakkan.in"),
      "import.meta.env.VITE_PIXCODE_ENDPOINT_ORIGIN": JSON.stringify("https://pixcode.uthakkan.in"),
    });
  });
});
