import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { prepareWebRemoteControlSessionEventsFixture } from "./web-remote-control-session-events-fixture.js";

/** Observe login startup after unlogged access control and remote control 401; do not simulate successful authentication. */
export async function prepareWebRemoteControlAuthGateFixture(options: {
  specs: string[];
  credentialsFile: string;
  settingsFile: string;
  workspacePath: string;
  webUrl?: string;
}): Promise<(() => Promise<void>) | null> {
  if (
    options.specs.some(
      (spec) =>
        spec.endsWith("conversation-session-virtual-project-mobile.test.ts") ||
        spec.endsWith("conversation-session-project-new-order-mobile.test.ts") ||
        spec.endsWith("conversation-session-archive-management.test.ts") ||
        spec.endsWith("app-control-explicit-navigation.test.ts") ||
        spec.endsWith("app-control-cross-project-search.test.ts") ||
        spec.endsWith("app-control-session-lifecycle.test.ts") ||
        spec.endsWith("conversation-session-composer-settlement.test.ts") ||
        spec.endsWith("conversation-session-switch-stability.test.ts") ||
        spec.endsWith("conversation-session-new-task-missing-root-mobile.test.ts") ||
        spec.endsWith("conversation-session-draft-model-migration-mobile.test.ts") ||
        spec.endsWith("command-center-history-search.test.ts") ||
        spec.endsWith("conversation-session-web-remote-terminal.test.ts") ||
        spec.endsWith("conversation-session-web-remote-terminal-ssh.test.ts") ||
        spec.endsWith("conversation-session-archive-management.test.ts") ||
        spec.endsWith("conversation-session-runtime-restart.test.ts") ||
        spec.endsWith("conversation-session-fork-cold-start-membership.test.ts") ||
        spec.endsWith("conversation-session-background.test.ts") ||
        spec.endsWith("conversation-session-shared-cli.test.ts") ||
        spec.endsWith("conversation-session-queue-edit-freeze-mobile.test.ts") ||
        // The HOME of the remote batch runner does not have a login state; reuse the local account/relay to avoid being stuck in the pairing link access control.
        spec.endsWith("conversation-session-r3-mobile.test.ts") ||
        spec.endsWith("conversation-session-r3-mobile-permission.test.ts") ||
        spec.endsWith("conversation-session-r3-mobile-startup-restore.test.ts") ||
        spec.endsWith("conversation-session-project-management.test.ts") ||
        spec.endsWith("conversation-session-r3-soak-dual.test.ts") ||
        spec.endsWith("conversation-session-web-remote-project-directory.test.ts") ||
        spec.endsWith("conversation-session-remote-draft-prewarm.test.ts") ||
        spec.endsWith("conversation-session-web-remote-recovery.test.ts") ||
        spec.endsWith("conversation-session-web-remote-unread.test.ts") ||
        spec.endsWith("conversation-session-web-remote-unread-ssh.test.ts") ||
        spec.endsWith("conversation-session-workspace-mcp-trust.test.ts") ||
        spec.endsWith("conversation-session-id-compatibility.test.ts") ||
        spec.endsWith("conversation-session-status-panel-inline-layout.test.ts") ||
        spec.endsWith("conversation-session-background-history-layout.test.ts") ||
        spec.endsWith("conversation-session-v4-queue.test.ts") ||
        spec.endsWith("conversation-session-v4-composer-toolbar.test.ts") ||
        spec.endsWith("conversation-session-highspeed-card.test.ts") ||
        spec.endsWith("conversation-session-gen-ui-context.test.ts") ||
        spec.endsWith("conversation-session-v4-session-action-locks.test.ts") ||
        spec.endsWith("conversation-session-assistant-block-order.test.ts") ||
        spec.endsWith("conversation-session-hooks-mobile.test.ts") ||
        // HK19: Workspace Hook trust line on the mobile phone remote control settings page; both ends of the pairing need to be in the same test login state.
        spec.endsWith("conversation-session-hook-trust.test.ts") ||
        spec.endsWith("conversation-session-pdf-preview-mobile.test.ts") ||
        spec.endsWith("conversation-session-mcp-async-startup-wait.test.ts") ||
        // PLM-EXT-P3C: Messages sent by the extension also display "from plug-in" on the mobile phone.
        spec.endsWith("plugin-extension-sessions-write.test.ts"),
    )
  )
    return prepareWebRemoteControlSessionEventsFixture({
      ...options,
      // Highspeed preparation phase replaces login credentials; both ends of the pair still need to be mapped to the same test user.
      additionalRelayUsers: options.specs.some((spec) =>
        spec.endsWith("conversation-session-highspeed-card.test.ts"),
      )
        ? { "e2e-highspeed-pixcode-jwt": "pixcode-e2e-user" }
        : undefined,
      // New regressions use independent ports; existing mobile phone use cases still retain fixed entrances.
      webUrl:
        options.webUrl ??
        (options.specs.some(
          (spec) =>
            spec.endsWith("conversation-session-web-remote-terminal.test.ts") ||
            spec.endsWith("conversation-session-web-remote-terminal-ssh.test.ts") ||
            spec.endsWith("conversation-session-archive-management.test.ts") ||
            spec.endsWith("conversation-session-composer-settlement.test.ts") ||
            spec.endsWith("conversation-session-switch-stability.test.ts") ||
            spec.endsWith("conversation-session-runtime-restart.test.ts") ||
            spec.endsWith("conversation-session-fork-cold-start-membership.test.ts") ||
            spec.endsWith("conversation-session-background.test.ts") ||
            spec.endsWith("conversation-session-shared-cli.test.ts") ||
            spec.endsWith("conversation-session-queue-edit-freeze-mobile.test.ts") ||
            spec.endsWith("conversation-session-status-panel-inline-layout.test.ts") ||
            spec.endsWith("conversation-session-background-history-layout.test.ts") ||
            spec.endsWith("conversation-session-v4-queue.test.ts") ||
            spec.endsWith("conversation-session-v4-composer-toolbar.test.ts") ||
            spec.endsWith("conversation-session-highspeed-card.test.ts") ||
            spec.endsWith("conversation-session-r3-mobile-startup-restore.test.ts") ||
            spec.endsWith("conversation-session-project-management.test.ts") ||
            spec.endsWith("conversation-session-new-task-missing-root-mobile.test.ts") ||
            spec.endsWith("conversation-session-draft-model-migration-mobile.test.ts") ||
            spec.endsWith("conversation-session-v4-session-action-locks.test.ts") ||
            spec.endsWith("conversation-session-hooks-mobile.test.ts") ||
            spec.endsWith("conversation-session-hook-trust.test.ts") ||
            spec.endsWith("conversation-session-pdf-preview-mobile.test.ts") ||
            spec.endsWith("plugin-extension-sessions-write.test.ts"),
        )
          ? "http://127.0.0.1:0/remote/v4"
          : "http://127.0.0.1:5173/remote/v4"),
    });
  if (options.specs.some((spec) => spec.endsWith("web-remote-control-regional-login.test.ts")))
    return prepareWebRemoteControlSessionEventsFixture({
      ...options,
      regionalDesktop: true,
      webUrl: "http://127.0.0.1:0/remote/v4",
    });
  if (options.specs.some((spec) => spec.endsWith("mobile-event-push.test.ts")))
    return prepareWebRemoteControlSessionEventsFixture({ ...options, mobilePush: true });
  if (options.specs.some((spec) => spec.endsWith("web-remote-control-session-events.test.ts")))
    return prepareWebRemoteControlSessionEventsFixture(options);
  if (options.specs.some((spec) => spec.endsWith("web-remote-control-startup-restore.test.ts")))
    return prepareWebRemoteControlSessionEventsFixture({
      ...options,
      // Last time, remote control was enabled in another project; restarting only restores the activated workspacePath, and the project is not in the window.
      lastEnabledWorkspacePath: `${options.workspacePath}-previous`,
    });
  if (!options.specs.some((spec) => spec.endsWith("web-remote-control-auth-gate.test.ts")))
    return null;
  const evidence = { remoteHttp: 0, wsUpgrades: 0, oauthProviders: [] as string[] };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://fixture").pathname;
    response.setHeader("content-type", "application/json");
    if (path === "/__e2e/status") {
      response.end(JSON.stringify(evidence));
      return;
    }
    // The scene interface requires an array; the configuration object will cause the draft component to crash when calling find, covering the real login access.
    if (path === "/api/v1/client/scenes") {
      response.end(JSON.stringify({ code: 0, data: [] }));
      return;
    }
    if (path.startsWith("/api/v1/remote/")) {
      evidence.remoteHttp += 1;
      response.writeHead(401);
      response.end('{"code":401}');
      return;
    }
    if (path === "/api/v1/oauth/cli/init") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { provider: string };
      evidence.oauthProviders.push(body.provider);
      response.end(
        JSON.stringify({
          code: 0,
          data: {
            authorize_url: "https://example.com/authorize?state=remote-auth-gate",
            expires_at: Math.floor(Date.now() / 1000) + 300,
            flow_id: "remote-auth-gate",
            poll_interval_sec: 1,
          },
        }),
      );
      return;
    }
    if (path === "/api/v1/oauth/cli/poll/remote-auth-gate") {
      response.end('{"code":0,"data":{"status":"pending"}}');
      return;
    }
    response.end(
      JSON.stringify({
        code: 0,
        data: { configs: {}, builtinModels: [], config_version: "auth-gate" },
      }),
    );
  });
  server.on("upgrade", (_request, socket) => {
    evidence.wsUpgrades += 1;
    socket.destroy();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing remote-control gate fixture port");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const envPatch = {
    // Caching accounts will trigger independent business APIs; they must be also isolated to prevent synthetic credentials from receiving online 401 and logging out early.
    PixCode_BUSINESS_BASE_URL: baseUrl,
    PIXCODE_E2E_REMOTE_AUTH_GATE_URL: baseUrl,
    PIXCODE_BASE_URL: baseUrl,
    PIXCODE_ENDPOINT_ORIGIN: baseUrl,
    PIXCODE_TEST_BASE_URL: baseUrl,
    PIXCODE_WEB_REMOTE_CONTROL_RELAY_WS_URL: `${baseUrl.replace("http:", "ws:")}/api/v1/remote/ws2`,
    PIXCODE_WEB_REMOTE_CONTROL_URL: `${baseUrl}/remote/v4`,
  };
  const previous = Object.fromEntries(Object.keys(envPatch).map((key) => [key, process.env[key]]));
  Object.assign(process.env, envPatch);
  await writeFile(options.credentialsFile, "{}", { mode: 0o600 });
  const settings = JSON.parse(await readFile(options.settingsFile, "utf8"));
  await writeFile(
    options.settingsFile,
    JSON.stringify({
      ...settings,
      pixcodeEndpointOrigin: baseUrl,
      webRemoteControlLastEnabledContext: { workspacePath: options.workspacePath },
    }),
  );
  return async () => {
    const closed = new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    server.closeAllConnections();
    await closed;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}
