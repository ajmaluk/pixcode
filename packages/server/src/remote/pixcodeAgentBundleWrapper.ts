// Remote PixCode Agent runs as "standalone node + compiled pixcode.cjs" rather than a per-platform native binary with embedded node.
// Remote deploy already provides a standalone node (used to run pixcode-server.cjs), so the agent reuses it to execute pixcode.cjs.
//
// Deploy layout: place pixcode.cjs at agents/<provider>/pixcode.cjs and write a wrapper — the executable entry
// expected by the resolver (e.g. agents/glm/pixcode-agent) — which invokes pixcode.cjs via the remote node.
// That way the provider runtime resolver does not distinguish native vs JS and still looks for pixcode-agent.
// Development and production share the same wrapper semantics.

export const REMOTE_AGENT_BUNDLE_NAME = "pixcode.cjs";

export function buildRemoteAgentBundleWrapper(runtimeResourceDir: string): string {
  return [
    "#!/bin/sh",
    "set -eu",
    'runtime_root="${PIXCODE_SERVER_RUNTIME_ROOT:-$HOME/.pixcode/server}"',
    `exec "$runtime_root/node" "$HOME/.pixcode/server/agents/${runtimeResourceDir}/${REMOTE_AGENT_BUNDLE_NAME}" "$@"`,
    "",
  ].join("\n");
}

export function isRemoteAgentBundleWrapperCurrent(
  content: string,
  runtimeResourceDir: string,
): boolean {
  return content.replace(/\r\n/g, "\n") === buildRemoteAgentBundleWrapper(runtimeResourceDir);
}
