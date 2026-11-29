import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createFakeRelayV2 } from "@pixcode/shared/testing/fake-relay-v2";

export const WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS = {
  "oauth:active_provider": "supabase",
  "oauth:zai:access_token": "mock-token",
  "oauth:zai:user_info": JSON.stringify({
    id: "pixcode-e2e-user",
    username: "PixCode E2E",
    displayName: "PixCode E2E",
  }),
  pixcodejwttoken: "mock-token",
};

/** Single-window real OAuth owner → RPC → renderer → Main returns and only replaces the external relay. */
export async function prepareWebRemoteControlSessionEventsFixture(options: {
  credentialsFile: string;
  settingsFile: string;
  workspacePath: string;
  webUrl?: string;
  mobilePush?: boolean;
  additionalRelayUsers?: Record<string, string>;
  /** The workspace when remote control was last enabled; the default is the workspacePath that will be restored after startup. */
  lastEnabledWorkspacePath?: string;
  regionalDesktop?: boolean;
}): Promise<() => Promise<void>> {
  let linkedProfileEnabled = false;
  // Public configurations (such as draft model migration rules) appended by use cases via /__e2e/client-configs are only merged into client/configs.
  let extraClientConfigs: Record<string, unknown> = {};
  const relay = await createFakeRelayV2({
    users: {
      "mock-token": "pixcode-e2e-user",
      ...(options.regionalDesktop ? { "mobile-own-token": "pixcode-e2e-user" } : {}),
      ...options.additionalRelayUsers,
    },
    onHttp: (call) => {
      if (call.path === "/__e2e/client-configs" && call.method === "POST") {
        const configs = (call.body as { configs?: unknown } | undefined)?.configs;
        if (!configs || typeof configs !== "object" || Array.isArray(configs))
          return { status: 400, body: { code: 400, msg: "configs must be an object" } };
        extraClientConfigs = configs as Record<string, unknown>;
        return { status: 200, body: { ok: true } };
      }
      if (call.path === "/__e2e/linked-profile") {
        linkedProfileEnabled = true;
        return { status: 200, body: { ok: true } };
      }
      if (linkedProfileEnabled && call.path === "/api/v1/oauth/profile")
        return {
          status: 200,
          body: {
            code: 0,
            data: {
              user: { user_id: "pixcode-e2e-user", name: "PixCode E2E" },
              "account-provider": {
                customer_id: "associated-customer",
                access_token: "linked-refreshed",
              },
            },
          },
        };

      if (options.mobilePush && call.path === "/api/v1/remote/notification/status")
        return {
          status: 200,
          body: {
            code: 0,
            data: { protocol_version: 1, event_transport: "http", status: "available" },
          },
        };
      // The return receipt event_id must echo the event in the request before Main will judge the report as accepted.
      if (
        options.mobilePush &&
        call.method === "POST" &&
        call.path === "/api/v1/remote/notification/events"
      ) {
        const event = (call.body as { event?: { event_id?: string } } | undefined)?.event;
        return {
          status: 200,
          body: { code: 0, msg: "", data: { event_id: event?.event_id, status: "accepted" } },
        };
      }
      if (options.mobilePush && call.path === "/__e2e/push")
        return {
          status: 200,
          body: {
            messages: relay.messages,
            queries: relay.httpCalls.filter((x) => x.path === "/api/v1/remote/notification/status")
              .length,
            // Only record notifications are reported; used to assert that no requests will be sent while the switch is turned off, and only new events will be reported after it is turned on.
            notifications: relay.httpCalls
              .filter((x) => x.method === "POST" && x.path === "/api/v1/remote/notification/events")
              .map((x) => x.body),
          },
        };
      if (call.path.startsWith("/api/v1/remote/")) return;
      // The complete workspace will read the recommended scenes; the configuration object cannot pretend to be a scene array, otherwise the real home page rendering will crash.
      if (call.path === "/api/v1/client/scenes")
        return { status: 200, body: { code: 0, msg: "", data: [] } };
      if (options.webUrl && !call.path.includes("config"))
        return {
          status: 503,
          body: { code: 503, msg: "not configured in mobile file-navigation fixture" },
        };
      return {
        status: 200,
        body: {
          code: 0,
          data: {
            configs: call.path === "/api/v1/client/configs" ? { ...extraClientConfigs } : {},
            builtinModels: [],
            config_version: "session-events",
          },
        },
      };
    },
  });
  const envPatch = {
    // Account background requests must also use loopback; synthetic credentials sent to the default business API trigger 401 and early logout.
    ...(options.webUrl ? { VITE_PIXCODE_E2E_STORE_BRIDGE: "1" } : {}),
    PixCode_BUSINESS_BASE_URL: relay.httpUrl,
    // Team-package cases such as Highspeed also reuse this fixture; the team mock takes over the account
    // provider business API, and both URLs are local loopbacks.
    PIXCODE_E2E_REMOTE_AUTH_GATE_URL: relay.httpUrl,
    PIXCODE_BASE_URL: relay.httpUrl,
    PIXCODE_ENDPOINT_ORIGIN: relay.httpUrl,
    PIXCODE_TEST_BASE_URL: relay.httpUrl,
    PIXCODE_WEB_REMOTE_CONTROL_RELAY_WS_URL: relay.wsUrl,
    PIXCODE_WEB_REMOTE_CONTROL_URL: options.webUrl ?? `${relay.httpUrl}/remote/v4`,
  };
  const previous = Object.fromEntries(Object.keys(envPatch).map((key) => [key, process.env[key]]));
  Object.assign(process.env, envPatch);
  const webPort = options.webUrl ? new URL(options.webUrl).port : undefined;
  // The mobile portal and desktop relay must be connected to the same isolation service, and the online proxy of the development server cannot be used.
  const web = options.webUrl
    ? spawn(
        process.execPath,
        [
          resolve(import.meta.dirname, "../../../scripts/e2e-mobile-web-server.mjs"),
          webPort || "5173",
        ],
        {
          cwd: resolve(import.meta.dirname, "../../../../../packages/web"),
          // Reason: wdio CLI injects FORCE_COLOR="0"/"1" into the worker, and picocolors treats any non-null value as enabled.
          // Vite will dye the port to `127.0.0.1:\x1b[1m5173`, and the ready matching below will always fail, and the worker will wait indefinitely.
          // NO_COLOR takes precedence over FORCE_COLOR, ensuring that ready lines are plain text.
          env: { ...process.env, NO_COLOR: "1" },
          stdio: ["ignore", "pipe", "pipe"],
        },
      )
    : undefined;
  if (web) {
    await new Promise<void>((resolveReady, reject) => {
      web.once("error", reject);
      web.once("exit", (code) =>
        reject(new Error(`Mobile Web fixture exited before ready: ${code}`)),
      );
      web.stdout.on("data", (chunk) => {
        const origin = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/u)?.[0];
        // Vite's reload notification is written to stdout; the original read-only ready will lose the source of mobile phone operation interruption.
        // Only the development server life cycle is retained and no business or pairing data in the page console is forwarded.
        for (const line of String(chunk).split("\n")) {
          if (line.includes("[vite]") && !line.includes("[console."))
            process.stderr.write(`[mobile-web-fixture] ${line}\n`);
        }
        if (!origin) return;
        // Standalone fixtures may avoid occupied ports, phone pairing must use the port the Vite is actually listening on.
        process.env.PIXCODE_WEB_REMOTE_CONTROL_URL = new URL(
          new URL(options.webUrl!).pathname,
          origin,
        ).href;
        resolveReady();
      });
      web.stderr.on("data", (chunk) => process.stderr.write(chunk));
    });
  }
  const desktopCredentials = options.regionalDesktop
    ? {
        "oauth:active_provider": "zai_cn",
        "oauth:session_revision": "cn-mobile-initial",
        "oauth:zai_cn:access_token": "cn-upstream-not-relay",
        "oauth:zai_cn:user_info": JSON.stringify({
          user_id: "pixcode-e2e-user",
          name: "PixCode E2E",
        }),
        "oauth:linked_account-provider": JSON.stringify({
          userId: "pixcode-e2e-user",
          customerId: "associated-customer",
          accessToken: "linked-before",
        }),
        pixcodejwttoken: "mock-token",
      }
    : WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS;
  await writeFile(options.credentialsFile, JSON.stringify(desktopCredentials), { mode: 0o600 });
  const settings = JSON.parse(await readFile(options.settingsFile, "utf8"));
  await writeFile(
    options.settingsFile,
    JSON.stringify({
      ...settings,
      pixcodeEndpointOrigin: relay.httpUrl,
      webRemoteControlLastEnabledContext: options.mobilePush
        ? undefined
        : { workspacePath: options.lastEnabledWorkspacePath ?? options.workspacePath },
    }),
  );
  return async () => {
    if (web && web.exitCode === null) {
      const exited = once(web, "exit");
      web.kill();
      await exited;
    }
    await relay.close();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}
