import { describe, expect, it } from "vitest";
import tsupConfig, {
  resolvePreinstalledToolsTestBuild,
  resolveBuildPackagedAgentTelemetryEnv,
  resolveBuildRemoteCdnReleaseRoots,
  resolveDesktopTsupBundleSecurityOptions,
} from "../tsup.config";

type EsbuildLikeOptions = {
  chunkNames?: string;
  legalComments?: string;
};

function getChunkNames(configName: string): string | undefined {
  const configs = Array.isArray(tsupConfig) ? tsupConfig : [tsupConfig];
  const target = configs.find((config) => config.name === configName);
  expect(target).toBeDefined();

  const esbuildOptions: EsbuildLikeOptions = {};
  target?.esbuildOptions?.(esbuildOptions);
  return esbuildOptions.chunkNames;
}

function getExternal(configName: string): string[] {
  const configs = Array.isArray(tsupConfig) ? tsupConfig : [tsupConfig];
  const target = configs.find((config) => config.name === configName);
  expect(target).toBeDefined();
  expect(Array.isArray(target?.external)).toBe(true);
  return target?.external as string[];
}

function getNoExternal(configName: string): string[] {
  const configs = Array.isArray(tsupConfig) ? tsupConfig : [tsupConfig];
  const target = configs.find((config) => config.name === configName);
  expect(target).toBeDefined();
  expect(Array.isArray(target?.noExternal)).toBe(true);
  return target?.noExternal as string[];
}

function getDefines(configName: string): Record<string, string> {
  const configs = Array.isArray(tsupConfig) ? tsupConfig : [tsupConfig];
  const target = configs.find((config) => config.name === configName);
  expect(target).toBeDefined();
  return target?.define ?? {};
}

describe("desktop tsup chunk isolation", () => {
  it("Preinstalled manifest overrides can only be enabled by explicit E2E builds, runtime variables and the test backend do not constitute permissions", () => {
    expect(
      resolvePreinstalledToolsTestBuild({
        PIXCODE_ENV: "test",
        PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG: "/tmp/fixture.json",
      }),
    ).toBe(false);
    expect(resolvePreinstalledToolsTestBuild({ NODE_ENV: "production" })).toBe(false);
    expect(
      resolvePreinstalledToolsTestBuild({
        NODE_ENV: "production",
        VITE_PIXCODE_E2E_STORE_BRIDGE: "1",
      }),
    ).toBe(true);
  });

  it("The ZIP unpacker should be external to avoid dynamic require fs crash when Electron ESM starts", () => {
    for (const name of ["main", "host", "scheduler"]) expect(getExternal(name)).toContain("yauzl");
  });
  it("The main build should output chunks to the main subdirectory to avoid overwriting the host build product", () => {
    expect(getChunkNames("main")).toBe("main/chunk-[hash]");
  });

  it("The host build should output chunks to the host subdirectory to avoid overwriting the main build product", () => {
    expect(getChunkNames("host")).toBe("host/chunk-[hash]");
  });

  it("The main/host build should use Feishu SDK externally to avoid Electron ESM dynamic require crashes", () => {
    expect(getExternal("main")).toContain("@larksuiteoapi/node-sdk");
    expect(getExternal("host")).toContain("@larksuiteoapi/node-sdk");
  });

  it("The main/host build should use external yaml to avoid Electron ESM dynamic require crashes", () => {
    expect(getExternal("main")).toContain("yaml");
    expect(getExternal("host")).toContain("yaml");
  });

  it("main/host/scheduler should be inlined with CUA producer, and the installation package cannot rely on the excluded @pixcode node_modules", () => {
    for (const configName of ["main", "host", "scheduler"]) {
      expect(getNoExternal(configName)).toContain("@pixcode/pixcode-cua");
    }
  });

  it("main/host/scheduler should inline the Provider workspace package, Electron cannot directly load TypeScript source code", () => {
    for (const configName of ["main", "host", "scheduler"]) {
      expect(getNoExternal(configName)).toContain("@pixcode/provider");
      expect(getNoExternal(configName)).toContain("@pixcode/provider-node");
    }
  });

  it("Production builds should minify main/host/preload and not generate sourcemaps", () => {
    expect(resolveDesktopTsupBundleSecurityOptions({ NODE_ENV: "production" })).toEqual({
      keepNames: true,
      minify: true,
      sourcemap: false,
    });
  });

  it("Development builds should retain the sourcemap to facilitate local debugging", () => {
    expect(resolveDesktopTsupBundleSecurityOptions({ NODE_ENV: "development" })).toEqual({
      keepNames: false,
      minify: false,
      sourcemap: true,
    });
  });

  it("E2E coverage builds should turn off compression and preserve sourcemaps", () => {
    expect(
      resolveDesktopTsupBundleSecurityOptions({
        NODE_ENV: "production",
        PIXCODE_E2E_COVERAGE: "1",
      }),
    ).toEqual({
      keepNames: false,
      minify: false,
      sourcemap: true,
    });
  });

  it("The remote runtime CDN root should be injectable by CI's CDN_DOMAIN/OSS_PATH_PREFIX multi-value", () => {
    expect(
      resolveBuildRemoteCdnReleaseRoots({
        CDN_DOMAIN: "pixcode.uthakkan.in,cdn.pixcode-ai.com",
        OSS_PATH_PREFIX: "pixcode/releases",
      }),
    ).toEqual([
      "https://pixcode.uthakkan.in/pixcode/releases",
      "https://cdn.pixcode-ai.com/pixcode/releases",
    ]);
  });

  it("The remote runtime CDN root should fail when the number of path prefixes does not match", () => {
    expect(() =>
      resolveBuildRemoteCdnReleaseRoots({
        CDN_DOMAIN: "pixcode.uthakkan.in,cdn.pixcode-ai.com",
        OSS_PATH_PREFIX: "new-prefix,old-prefix,extra-prefix",
      }),
    ).toThrow("OSS_PATH_PREFIX must contain one value or match CDN_DOMAIN count");
  });

  it("The official installation package Agent OTLP configuration should be mapped to the standard environment fields used by Main", () => {
    expect(
      resolveBuildPackagedAgentTelemetryEnv({
        PIXCODE_ENV: "production",
        PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT: "https://arms.example.com/otlp",
        PIXCODE_PACKAGED_AGENT_OTEL_HEADERS: "x-arms-license-key=write-only",
        PIXCODE_PACKAGED_AGENT_OTEL_SERVICE_NAME: "pixcode-cli-agent",
      }),
    ).toEqual({
      OTEL_EXPORTER_OTLP_ENDPOINT: "https://arms.example.com/otlp",
      OTEL_EXPORTER_OTLP_HEADERS: "x-arms-license-key=write-only",
      OTEL_SERVICE_NAME: "pixcode-cli-agent",
      PIXCODE_TELEMETRY_RUNTIME_DISTRIBUTION: "packaged",
    });
  });

  it("The official installation package Agent OTLP configuration should be blocked when the configuration is incomplete or the production environment uses HTTP.", () => {
    expect(() =>
      resolveBuildPackagedAgentTelemetryEnv({
        PIXCODE_ENV: "production",
        PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT: "https://arms.example.com/otlp",
      }),
    ).toThrow("must be configured together");
    expect(() =>
      resolveBuildPackagedAgentTelemetryEnv({
        PIXCODE_ENV: "production",
        PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT: "http://arms.example.com/otlp",
        PIXCODE_PACKAGED_AGENT_OTEL_HEADERS: "x-arms-license-key=write-only",
      }),
    ).toThrow("must use HTTPS in production");
  });

  it("release/current and Tag builds should fail when missing Agent OTLP configuration, normal development builds remain Noop", () => {
    expect(resolveBuildPackagedAgentTelemetryEnv({})).toEqual({});
    expect(() =>
      resolveBuildPackagedAgentTelemetryEnv({
        CI: "true",
        CI_COMMIT_BRANCH: "release/current",
      }),
    ).toThrow("required for release builds");
    expect(() =>
      resolveBuildPackagedAgentTelemetryEnv({
        CI: "true",
        CI_COMMIT_TAG: "v3.6.0",
      }),
    ).toThrow("required for release builds");
  });

  it("The installation package identity and backend environment are injected into each bundle as two compile-time constants.", () => {
    // Packaged applications cannot rely on machine environment variables: PIXCODE_PREVIEW_IDENTITY is collapsed into __PIXCODE_PRODUCT_FLAVOR__ at build time.
    for (const entry of ["main", "host", "preload"] as const) {
      const defines = getDefines(entry);
      expect(defines).toHaveProperty("__PIXCODE_ENV__");
      expect(defines).toHaveProperty("__PIXCODE_PRODUCT_FLAVOR__");
      expect(['"production"', '"preview"']).toContain(defines.__PIXCODE_PRODUCT_FLAVOR__);
    }
  });

  it("Agent OTLP deployment defaults should only be compiled into the Main bundle", () => {
    expect(getDefines("main")).toHaveProperty("__PIXCODE_PACKAGED_AGENT_TELEMETRY_ENV__");
    expect(getDefines("host")).not.toHaveProperty("__PIXCODE_PACKAGED_AGENT_TELEMETRY_ENV__");
    expect(getDefines("preload")).not.toHaveProperty("__PIXCODE_PACKAGED_AGENT_TELEMETRY_ENV__");
  });

  it("All tsup subbuilds should turn off esbuild legal comments output", () => {
    for (const configName of ["main", "host", "preload"]) {
      const configs = Array.isArray(tsupConfig) ? tsupConfig : [tsupConfig];
      const target = configs.find((config) => config.name === configName);
      expect(target).toBeDefined();

      const esbuildOptions: EsbuildLikeOptions = {};
      target?.esbuildOptions?.(esbuildOptions);
      expect(esbuildOptions.legalComments).toBe("none");
    }
  });
});
