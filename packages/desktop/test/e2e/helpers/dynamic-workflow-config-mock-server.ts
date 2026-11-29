import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { PIXCODE_DYNAMIC_WORKFLOW_MODE_ENV, type DynamicWorkflowMode } from "@pixcode/shared";

/**
 * Dynamic workflow grayscale (docs/dynamic-workflow/launch.md "Gray release: the `dynamicWorkflow` feature key")
 * The case-local configuration gateway. Host reads `data.configs.dynamicWorkflow.mode` from `/api/v1/client/configs`,
 * Here, select a gear according to the spec file name and rewrite the key of the shared fixture, and the other keys will be delivered as they are.
 *
 * Only mock server key, do not use PIXCODE_DYNAMIC_WORKFLOW_MODE local override: DWG-08 exactly what to verify
 * "The server has the final say" on this link, and coverage will short-circuit it.
 */
const DISABLED_SPEC_FRAGMENT = "conversation-session-dynamic-workflow-gray-disabled";
const ALWAYS_ON_SPEC_FRAGMENT = "conversation-session-dynamic-workflow-gray-always-on";
const ON_DEMAND_SPEC_FRAGMENT = "conversation-session-dynamic-workflow-gray-on-demand";
const FETCH_FAILED_SPEC_FRAGMENT = "conversation-session-dynamic-workflow-gray-fetch-failed";

/**
 * The three mode gears are issued based on the successful response of the server; the `fetchFailed` gear allows client/configs to return HTTP 500.
 * Verify "request failed and load on demand" (DWG-24) to distinguish it from "successful but not issuing key" of the disabled file.
 */
export type DynamicWorkflowConfigMockScenario = DynamicWorkflowMode | "fetchFailed";

export interface DynamicWorkflowConfigMockServer {
  baseUrl: string;
  scenario: DynamicWorkflowConfigMockScenario;
  stop(): Promise<void>;
}

/** Grayscale spec The observation endpoint read from the mock gateway is used to prove that the Host has really asked this server. */
export const DYNAMIC_WORKFLOW_CONFIG_MOCK_STATUS_PATH = "/__dwg/status";

export interface DynamicWorkflowConfigMockStatus {
  scenario: DynamicWorkflowConfigMockScenario;
  /** The mode actually issued by this gear; the `disabled` gear does not issue the key, and the `fetchFailed` gear fails to respond successfully, both are null. */
  mode: DynamicWorkflowMode | null;
  configRequests: number;
}

export function resolveDynamicWorkflowConfigMockScenario(
  specs: readonly string[],
): DynamicWorkflowConfigMockScenario | null {
  const disabled = specs.some((spec) => spec.includes(DISABLED_SPEC_FRAGMENT));
  // Bug reason: The hub use case relies on the open state. When the configuration prefix is ​​not declared, the disabled of the real grayscale will be hit.
  // Share server-side fixtures with grayscale forward use cases, without using local override to bypass Host ruling.
  const alwaysOn = specs.some(
    (spec) =>
      spec.includes(ALWAYS_ON_SPEC_FRAGMENT) ||
      spec.endsWith("conversation-session-dynamic-workflow-holes.test.ts") ||
      // PLUS05 clearly uses catalog including workflow as the frontend and cannot rely on online grayscale values.
      spec.endsWith("conversation-session-plus-menu.test.ts") ||
      spec.replaceAll("\\", "/").split("/").at(-1) === "automations-workflows-hub.test.ts",
  );
  const onDemand = specs.some((spec) => spec.includes(ON_DEMAND_SPEC_FRAGMENT));
  const fetchFailed = specs.some((spec) => spec.includes(FETCH_FAILED_SPEC_FRAGMENT));
  if ([disabled, alwaysOn, onDemand, fetchFailed].filter(Boolean).length > 1) {
    // Several stalls are distinguished by the same endpoint origin and cannot coexist in the same worker;
    // Instead of silently choosing one and making the assertion a false positive, it would just fail in beforeSession.
    throw new Error(
      "Dynamic workflow gray E2E: disabled, alwaysOn, onDemand, and fetchFailed specs must run in different workers and cannot share one mock gateway",
    );
  }
  if (fetchFailed) return "fetchFailed";
  if (disabled) return "disabled";
  if (onDemand) return "onDemand";
  if (alwaysOn) return "alwaysOn";
  return null;
}

export function applyDynamicWorkflowConfigMockEnv(
  environment: Record<string, string | undefined>,
  baseUrl: string,
): void {
  environment.PIXCODE_BASE_URL = baseUrl;
  environment.PIXCODE_TEST_BASE_URL = baseUrl;
  environment.PIXCODE_ENDPOINT_ORIGIN = baseUrl;
  // In the unpackaged dev file, Main will transparently pass the legal PIXCODE_DYNAMIC_WORKFLOW_MODE in the developer shell to the Host.
  // (docs/dynamic-workflow/launch.md "The local override"), that will override the server-side determination of this use case.
  // The worker process only runs one spec file in one round. You can delete it directly without backfilling.
  delete environment[PIXCODE_DYNAMIC_WORKFLOW_MODE_ENV];
}

export function clearDynamicWorkflowConfigMockEnv(
  environment: Record<string, string | undefined>,
  baseUrl: string,
): void {
  for (const key of [
    "PIXCODE_BASE_URL",
    "PIXCODE_TEST_BASE_URL",
    "PIXCODE_ENDPOINT_ORIGIN",
  ] as const) {
    if (environment[key] === baseUrl) {
      delete environment[key];
    }
  }
}

export async function startDynamicWorkflowConfigMockServer(
  scenario: DynamicWorkflowConfigMockScenario,
): Promise<DynamicWorkflowConfigMockServer> {
  // client/configs is a configuration source shared by multiple startup functions; only change one key of dynamicWorkflow and keep the rest intact.
  // fixture to prevent irrelevant consumers such as package static directories from erroneously downgrading in E2E.
  const clientConfigFixtureUrl = new URL(
    "../fixtures/coding-plan-client-configs.json",
    import.meta.url,
  );
  const clientConfigPayload = JSON.parse(
    await readFile(clientConfigFixtureUrl, "utf8"),
  ) as DynamicWorkflowClientConfigFixture;
  if (scenario !== "disabled" && scenario !== "fetchFailed") {
    clientConfigPayload.data.configs.dynamicWorkflow = { mode: scenario };
  } else {
    // The disabled gear takes the path of "the server succeeds but does not issue the key": this is the true shape of turning off grayscale online.
    // Explicitly writing mode:"disabled" will hide the default resolution (fail-closed) regression.
    delete clientConfigPayload.data.configs.dynamicWorkflow;
  }
  const mode =
    scenario === "fetchFailed"
      ? null
      : (clientConfigPayload.data.configs.dynamicWorkflow?.mode ?? null);

  let configRequests = 0;
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === DYNAMIC_WORKFLOW_CONFIG_MOCK_STATUS_PATH) {
      sendJson(response, {
        configRequests,
        mode,
        scenario,
      } satisfies DynamicWorkflowConfigMockStatus);
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/v1/client/configs") {
      configRequests += 1;
      if (scenario === "fetchFailed") {
        // Simulation interface error: Host's getClientConfigs throws an error and takes the "request failed" branch instead of the key missing branch.
        sendJson(response, { code: 500, data: null, msg: "E2E_DWF_GRAY fetch failed" }, 500);
        return;
      }
      sendJson(response, clientConfigPayload);
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/v1/pixcode-plan/billing/balance") {
      // Grayscale E2E does not verify the package; it returns a legal "no package" snapshot to avoid irrelevant 404 generated by shared endpoints.
      sendJson(response, {
        code: 0,
        data: { balances: [], plans: [] },
        msg: "",
        success: true,
      });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/v2/releases/latest") {
      // provider preset synchronizes with client/configs shared endpoint; returns fixed config_version,
      // Let it continue to reuse local fixtures and not wait for the remote timeout due to grayscale mocks.
      sendJson(response, {
        config_version: "0.0.13",
        version: "0.25.1",
      });
      return;
    }

    sendJson(
      response,
      {
        code: 404,
        data: null,
        msg: `Unhandled dynamic workflow gray E2E path: ${request.method} ${url.pathname}`,
      },
      404,
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Dynamic workflow gray E2E mock server did not bind to a TCP port");
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    scenario,
    stop: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    },
  };
}

interface DynamicWorkflowClientConfigFixture {
  data: {
    configs: Record<string, unknown> & {
      dynamicWorkflow?: {
        mode: DynamicWorkflowMode;
      };
    };
  };
}

function sendJson(response: ServerResponse, payload: unknown, statusCode = 200): void {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(payload));
}
