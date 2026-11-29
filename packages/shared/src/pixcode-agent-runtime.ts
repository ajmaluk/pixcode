export type PixCodeAgentBinaryKind = "native-binary";

export interface PixCodeAgentRuntimeDescriptor {
  binaryKind: PixCodeAgentBinaryKind;
  binaryEnvVar: string;
  bundledResourceDir: string;
  version: string;
  spawnArgs: string[];
  nativeConfigDir: string;
  nativeConfigFileName: string;
  missingBinaryMessage: string;
  resolveEntrySegments(platform: string): string[];
  /**
   * Desktop bundles the agent's JS bundle (pixcode.cjs) into resources/glm and runs it directly
   * via the app's built-in Electron Node runtime (ELECTRON_RUN_AS_NODE), avoiding an extra standalone Node binary.
   * Only the pure JS entry filename is stored here, platform-agnostic (parallel to resolveEntrySegments for native binaries).
   */
  nodeBundleEntryFile: string;
  resolveNodeBundleSegments(): string[];
}

export function resolvePlatformBinaryName(binaryName: string, platform: string): string {
  return platform === "win32" ? `${binaryName}.exe` : binaryName;
}

export const PIXCODE_AGENT_RUNTIME: PixCodeAgentRuntimeDescriptor = {
  binaryKind: "native-binary",
  binaryEnvVar: "GLM_BINARY_PATH",
  bundledResourceDir: "glm",
  version: "0.13.3",
  spawnArgs: ["app-server", "--stdio"],
  nativeConfigDir: ".pixcode/cli",
  nativeConfigFileName: "config.json",
  missingBinaryMessage:
    "[PixCode Agent] glm binary not found. Set PIXCODE_AGENT_WORKDIR or GLM_BINARY_PATH, or prepare the GLM runtime assets first.",
  resolveEntrySegments: (platform) => [resolvePlatformBinaryName("pixcode-agent", platform)],
  nodeBundleEntryFile: "pixcode.cjs",
  resolveNodeBundleSegments() {
    return [this.nodeBundleEntryFile];
  },
};

export function getPixCodeAgentRuntime(): PixCodeAgentRuntimeDescriptor {
  return PIXCODE_AGENT_RUNTIME;
}
