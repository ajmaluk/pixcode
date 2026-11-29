import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("The language pack whitelist is written according to the file name of each platform. macOS will not delete all lproj", async () => {
  vi.stubEnv("PIXCODE_TARGET_OS", "darwin");
  const { default: config } = await import("../electron-builder.config.js");

  // Windows/Linux: locales/<name>.pak
  expect(config.electronLanguages).toEqual(["en-US", "zh-CN"]);
  // macOS: Electron Framework.framework/Resources/<name>.lproj
  expect(config.mac?.electronLanguages).toEqual(["en", "zh_CN"]);
});
