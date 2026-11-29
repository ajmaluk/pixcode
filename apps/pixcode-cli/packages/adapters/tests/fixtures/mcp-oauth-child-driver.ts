/**
 * Subprocess driver for cross-process E2E.
 *
 * Pulled by tests/mcp-oauth-cross-process.e2e.test.ts using tsx with real OS process: real file lock,
 * The real credential files and real network requests all occur in the child process, and the main process is only responsible for hosting the fake server and assertions.
 * This is exactly the form of online accidents - a race condition occurs between multiple CLI processes, and the same process test cannot cover it.
 *
 * Protocol: argv[2] is a JSON configuration; ends by printing a line of JSON results to stdout; exit 1 on failure.
 */
import { createSharedPixCodeCredentialStore } from "../../src/auth/shared-credentials.js";
import { createMcpAdapter } from "../../src/mcp/index.js";
import { createMcpOAuthTokenProvider } from "../../src/mcp/oauth-provider.js";

interface DriverConfig {
  autoDrive?: boolean;
  credentialsPath: string;
  keyPrefix?: string;
  mcpUrl: string;
  mode: "refresh-race" | "authorize";
  secret: string;
  serverName?: string;
}

async function main(): Promise<void> {
  const config = JSON.parse(process.argv[2] ?? "{}") as DriverConfig;
  const credentialStore = createSharedPixCodeCredentialStore({
    env: { PIXCODE_CREDENTIAL_SECRET: config.secret },
    filePath: config.credentialsPath,
  });

  if (config.mode === "refresh-race") {
    // Directly drives Phase 1 provider: The single-flight semantics of concurrent temporary refresh do not rely on transport.
    const provider = createMcpOAuthTokenProvider({
      config: { type: "authorization_code", scope: "mcp:tools" },
      credentialStore,
      keyPrefix: config.keyPrefix ?? "",
      serverName: "cross-process",
      serverUrl: config.mcpUrl,
    });
    const token = await provider.token();
    process.stdout.write(JSON.stringify({ token }));
    return;
  }

  // authorize mode: Complete connection establishment. The leader will automatically complete when it goes to openAuthorizationUrl(autoDrive
  // Browser action); the follower will only receive onAuthorizationRequired and must not drive the authorization URL repeatedly.
  const authorizationUrls: string[] = [];
  const adapter = createMcpAdapter({
    mcpOAuth: {
      credentialStore,
      ...(config.autoDrive
        ? {
            openAuthorizationUrl: async ({ authorizationUrl }) => {
              authorizationUrls.push(authorizationUrl);
              const response = await fetch(authorizationUrl, { redirect: "manual" });
              const location = response.headers.get("location");
              if (location) await fetch(location);
            },
          }
        : {}),
      onAuthorizationRequired: () => undefined,
    },
  });
  try {
    const status = await adapter.connectServer(config.serverName ?? "cross-process", {
      type: "http",
      url: config.mcpUrl,
      oauth: { type: "authorization_code", scope: "mcp:tools" },
    });
    process.stdout.write(JSON.stringify({ authorizationUrls, status }));
  } finally {
    await adapter.close();
  }
}

void main().then(
  () => undefined,
  (error: unknown) => {
    process.stderr.write(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exit(1);
  },
);
