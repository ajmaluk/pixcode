import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Bug root cause: Agent CLI on Windows can only be started through pixcode-runtime-host.exe, while E2E only runs
// build:no-runtime-assets, there is no such exe on CI, and all cases report that the runtime host missing / slash directory is empty.
describe("E2E Windows runtime host preflight", () => {
  it("prepareDesktopAppBuild ensures that the runtime host is ready before reusing or rebuilding the desktop product", () => {
    const source = readFileSync(new URL("../wdio.conf.ts", import.meta.url), "utf8").replace(
      /\r\n/g,
      "\n",
    );
    const start = source.indexOf("\nfunction prepareDesktopAppBuild() {");
    const end = source.indexOf("\n}\n", start);
    expect(start).toBeGreaterThan(-1);
    const body = source.slice(start, end);

    const packagedIndex = body.indexOf("E2E_PACKAGED_APP_BINARY_PATH");
    const ensureIndex = body.indexOf("ensureWindowsRuntimeHost();");
    const skipBuildIndex = body.indexOf("shouldReuseDesktopE2EBuild(");
    expect(packagedIndex).toBeGreaterThan(-1);
    expect(ensureIndex).toBeGreaterThan(packagedIndex);
    expect(skipBuildIndex).toBeGreaterThan(ensureIndex);

    expect(source).toMatch(
      /function ensureWindowsRuntimeHost\(\) \{[\s\S]*?scripts\/build-windows-runtime-host\.mjs[\s\S]*?"--if-windows"[\s\S]*?"--ensure"/,
    );
  });

  it("The pre-installed entry shim is also prepared before the reuse build. If the build fails, the case cannot be entered.", () => {
    const source = readFileSync(new URL("../wdio.conf.ts", import.meta.url), "utf8");
    const start = source.indexOf("\nfunction prepareDesktopAppBuild() {");
    const body = source.slice(start, source.indexOf("\n}\n", start));
    const ensureIndex = body.indexOf("ensureWindowsPreinstalledEntryShim();");
    expect(ensureIndex).toBeGreaterThan(body.indexOf("E2E_PACKAGED_APP_BINARY_PATH"));
    expect(body.indexOf("shouldReuseDesktopE2EBuild(")).toBeGreaterThan(ensureIndex);
    const helperStart = source.indexOf("function ensureWindowsPreinstalledEntryShim() {");
    const helper = source.slice(helperStart, source.indexOf("\n}\n", helperStart));
    expect(helper).toContain('"--ensure"');
    expect(helper).toContain('"--check"');
    expect(helper).toContain('"--stage-dir"');
    expect(helper).toContain("timeout:");
    expect(helper).toContain('killSignal: "SIGKILL"');
    expect(helper).toContain("E2E_RUN_CACHE_DIR");
  });

  it("Main preferentially reads the shim isolated with the running directory, rather than the shared cache of cwd", () => {
    const source = readFileSync(
      new URL("../src/main/desktopRuntimeEnv.ts", import.meta.url),
      "utf8",
    );
    const start = source.indexOf("export function resolvePreinstalledEntryShimPath()");
    const body = source.slice(
      source.indexOf("const candidates = [", start),
      source.indexOf("\n}\n", start),
    );
    expect(body.indexOf("process.resourcesPath")).toBeLessThan(body.indexOf("import.meta.dirname"));
    expect(body.indexOf("import.meta.dirname")).toBeLessThan(body.indexOf("process.cwd()"));
  });
});
