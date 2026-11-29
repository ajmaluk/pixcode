import { PIXCODE_AGENT_PROVIDER_NOT_READY_CODE } from "@pixcode/shared";

type RpcLogLevel = "debug" | "info" | "warn";

/**
 * The host previously unified the RPC logs into errors. In the main log, it looks like all RPCs failed.
 * Here, the minimum classification is done according to the message content: FAIL is marked as warn, high-frequency output polling success is marked as debug, and the rest are marked as info.
 */
export function resolveRpcLogLevel(message: string, ...args: unknown[]): RpcLogLevel {
  // The background details are read once per second, and the success log will continue to be written to the disk; only the success level of the query will be reduced, and the failure diagnosis will be retained.
  if (message.startsWith("[rpc:call] pixcode-agent.backgroundBashOutputV4 OK (")) return "debug";
  // Voice input sends an audio block every 100ms, and the success log is of the same order of magnitude as the audio stream; failure and start/finish/cancel are still retained.
  if (message.startsWith("[rpc:call] voice-input.sendAudio OK (")) return "debug";

  // When the workspace is bound for the first time, the provider registry will be synchronized after the runtime identity query;
  // This failure with a clear error code is the startup handshake state, not a service downgrade, to avoid leaving a warn in each workspace.
  if (
    message.includes("pixcode-session.getWorkspaceRuntimeIdentity FAIL") &&
    args.some(
      (arg) =>
        typeof arg === "object" &&
        arg !== null &&
        "code" in arg &&
        (arg as { code?: unknown }).code === PIXCODE_AGENT_PROVIDER_NOT_READY_CODE,
    )
  ) {
    return "info";
  }

  return message.includes(" FAIL ") ? "warn" : "info";
}
