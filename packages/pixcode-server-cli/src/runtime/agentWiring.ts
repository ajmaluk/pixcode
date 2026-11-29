import { access } from "node:fs/promises";
import { join } from "node:path";

export interface BundledAgentWiring {
  PIXCODE_AGENT_SERVER_COMMAND: string;
  PIXCODE_AGENT_SERVER_ARGS_JSON: string;
}

export function createReleaseAgentWiring(
  runtimeRoot: string,
  runtimeNode: string,
  env: Record<string, string | undefined>,
): BundledAgentWiring | null {
  if (env.PIXCODE_AGENT_SERVER_COMMAND?.trim()) return null;
  return {
    PIXCODE_AGENT_SERVER_COMMAND: runtimeNode,
    PIXCODE_AGENT_SERVER_ARGS_JSON: JSON.stringify([
      join(runtimeRoot, "pixcode.cjs"),
      "app-server",
      "--stdio",
    ]),
  };
}

/**
 * Core inside a release package is neither in a monorepo nor has an Electron runtime, so `pixcodeAgentProcessManager`'s
 * default resolution chain (monorepo dev -> Electron -> remote deployed binary) all miss. Inject the bundled `pixcode.cjs`
 * as the agent launch command here; env overrides remain highest priority in that chain, so an explicit
 * `PIXCODE_AGENT_SERVER_COMMAND` always wins and dev mode (no pixcode.cjs next to the entry) is unaffected.
 */
export async function resolveBundledAgentWiring(
  entryDir: string,
  env: Record<string, string | undefined>,
): Promise<BundledAgentWiring | null> {
  if (env.PIXCODE_AGENT_SERVER_COMMAND?.trim()) {
    return null;
  }
  const bundlePath = join(entryDir, "pixcode.cjs");
  try {
    await access(bundlePath);
  } catch {
    return null;
  }
  return {
    PIXCODE_AGENT_SERVER_COMMAND: process.execPath,
    PIXCODE_AGENT_SERVER_ARGS_JSON: JSON.stringify([bundlePath, "app-server", "--stdio"]),
  };
}
