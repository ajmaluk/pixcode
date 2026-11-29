import { migrateApplicationStorage, createSettingService } from "@pixcode/services/node";
import {
  disposeServiceResourcesAndWait,
  getAppConfigDir,
  getCredentialsFilePath,
} from "@pixcode/services/node";
import type { IChannel } from "@pixcode/rpc";
import {
  PIXCODE_VERSION,
  TOPIC_RESOURCE_RELAY_CHANNEL,
  SERVICE_AUTHORITY_MODE_ENV,
  formatLogPrefix,
  formatZodError,
  helloAckMessageSchema,
} from "@pixcode/shared";
import type { HelloMessage, HelloAckMessage } from "@pixcode/shared";
import { prepareServerCredentialStorage } from "@pixcode/shared/credential-security";
import { createStdioServer } from "./stdio.js";
import { registerStdioProcessLifecycle } from "./stdio-lifecycle.js";
import { createStdioServices } from "./stdioServices.js";
import { ensureRemoteServerDeviceMid } from "./stdioDeviceMid.js";
import {
  materializeBundledPixCodeBuiltinProviderConfig,
  readBundledPixCodeBuiltinProviderConfig,
} from "./bundledPixCodeBuiltinProviderConfig.js";

// In stdio mode, all logging goes to stderr
const log = (...args: unknown[]) =>
  console.error(formatLogPrefix("pixcode-server:stdio", process.pid), ...args);
const stderrConsoleLog = (...args: unknown[]) => console.error(...args);

// In stdio mode, stdout must carry only RPC frames.
// Previously info/debug logs in services still used console.log / console.info,
// and writing plain text to stdout corrupted the protocol stream, leaving remote calls stuck pending / loading.
// Redirect normal console output to stderr at the entry layer so service logs can never break RPC.
console.log = stderrConsoleLog;
console.info = stderrConsoleLog;
console.warn = stderrConsoleLog;
console.debug = stderrConsoleLog;

// --version flag: print version and exit (used by deploy version check)
if (process.argv.includes("--version")) {
  process.stdout.write(PIXCODE_VERSION + "\n");
  process.exit(0);
}

async function main() {
  // Phase 1: Send hello message
  const hello: HelloMessage = {
    type: "pixcode-hello",
    version: PIXCODE_VERSION,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid,
  };
  process.stdout.write(JSON.stringify(hello) + "\n");

  // Phase 2: Wait for hello-ack
  const ack = await waitForAck();
  log(`client connected: ${ack.clientId} (v${ack.version})`);

  // Remote hosts have no Desktop main process to write telemetry-state.json, so requests from
  // services to the PixCode endpoint would lack X-Device-Mid and Start Plan billing/balance would be rejected.
  // The remote server owns the local device identity lifecycle and must ensure deviceMid exists before creating services (see stdioDeviceMid.ts).
  await ensureRemoteServerDeviceMid({ log });
  if (process.argv.includes("--prepare-credentials")) {
    await prepareServerCredentialStorage({ filePath: getCredentialsFilePath() });
  }

  // Phase 3: Initialize services and start stdio RPC server
  let topicResourceChannel: IChannel | undefined;
  const pixcodeBuiltinProviderConfigFilePath = await materializeBundledPixCodeBuiltinProviderConfig(
    {
      environmentConfigRoot: getAppConfigDir(),
      content: readBundledPixCodeBuiltinProviderConfig(),
    },
  );
  await migrateApplicationStorage(await createSettingService().get());
  const { authorityModeParseResult, services } = await createStdioServices({
    env: process.env,
    pixcodeBuiltinProviderConfigFilePath,
    topicResourceRelayChannel: () => {
      if (!topicResourceChannel) throw new Error("Desktop topic resource channel is unavailable");
      return topicResourceChannel;
    },
  });
  if (authorityModeParseResult.invalidRawValue) {
    log(
      `Invalid ${SERVICE_AUTHORITY_MODE_ENV}=${authorityModeParseResult.invalidRawValue}; starting in default local Environment authority mode`,
    );
  }
  const stdioServer = createStdioServer(
    services,
    authorityModeParseResult.mode === "desktop-attached-remote"
      ? (client) => {
          topicResourceChannel = client.getChannel(TOPIC_RESOURCE_RELAY_CHANNEL);
        }
      : undefined,
  );
  registerStdioProcessLifecycle({
    stdin: process.stdin,
    signalSource: process,
    log,
    stopRpc: () => stdioServer.stop(),
    // Desktop Host already awaits disposeServiceResourcesAndWait, whereas the remote stdio entry
    // previously called process.exit directly, preventing managed workspace Agents from finishing process-tree cleanup.
    // The remote server also owns ServiceCollection and must follow the same async disposal contract before exiting.
    dispose: () => disposeServiceResourcesAndWait(services),
    exit: (code) => process.exit(code),
  });
  // The ready log must come after registering exit listeners; otherwise if SSH disconnects right after ready,
  // SIGHUP/SIGTERM could still hit Node's default handler and bypass Agent cleanup.
  log("stdio mode ready");
}

function waitForAck(): Promise<HelloAckMessage> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Handshake timeout: no hello-ack received within 10s"));
    }, 10_000);

    let buffer = "";
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("utf-8");
      const newlineIdx = buffer.indexOf("\n");
      if (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        // Remove listener — remaining data in buffer will be consumed by RPC
        process.stdin.removeListener("data", onData);
        clearTimeout(timeout);

        try {
          const rawValue = JSON.parse(line);
          const result = helloAckMessageSchema.safeParse(rawValue);
          if (!result.success) {
            reject(new Error(`Invalid hello-ack: ${formatZodError(result.error)}`));
            return;
          }
          const msg = result.data as HelloAckMessage;
          // If there's remaining data after the newline, push it back
          const remaining = buffer.slice(newlineIdx + 1);
          if (remaining.length > 0) {
            process.stdin.unshift(Buffer.from(remaining, "utf-8"));
          }
          resolve(msg);
        } catch (err) {
          reject(new Error(`Failed to parse hello-ack: ${err}`));
        }
      }
    };

    process.stdin.on("data", onData);
  });
}

main().catch((err) => {
  log("fatal:", err);
  process.exit(1);
});
