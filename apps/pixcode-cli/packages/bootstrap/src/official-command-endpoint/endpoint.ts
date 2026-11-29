/* Local proxy endpoint for the official plugin command process (PixCode Sites Technical Solution 5.8).
   The CLI does not hold any login credentials: it sends the request here, and the endpoint recognizes the session by the session token.
   Add the official identity header to the host, then forward it to pixcode-server, and return the response as is.
   The certificate is only used for this forwarding in the memory of this process, and is not cached, saved to disk, env, or logged.
   In this way, even if the session token is leaked, the released interface can only be called while the agent is alive, and the JWT cannot be obtained. */
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
  PIXCODE_OFFICIAL_ENDPOINT_ENV_KEY,
  PIXCODE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY,
} from "@pixcode/shared";
import type {
  ExecutionPort,
  ExecutionRequest,
  ExecutionRunOptions,
  Logger,
  OfficialMcpAuthHeadersResult,
} from "@pixcode/contracts";
import {
  supportsBackgroundTaskWaiter,
  supportsBashBackgroundLifecycle,
  type BackgroundTaskWaiterExecutionPort,
  type BashBackgroundLifecycleExecutionPort,
} from "@pixcode/core";
import {
  OFFICIAL_COMMAND_ROUTES,
  OFFICIAL_ENDPOINT_ERROR_HEADER,
  type OfficialCommandEndpoint,
  type OfficialCommandEndpointOptions,
  type OfficialCommandSessionObserver,
  type OfficialCommandWorkspace,
} from "./contract.js";

// The CLI can only determine these headers; the identity, version and other headers are all determined by the endpoint, and headers with the same name brought by the client will not be passed on.
const FORWARDED_REQUEST_HEADERS = ["accept", "content-type", "content-length"] as const;
const SITE_DEPLOYMENT_CREATE_PATH = /^\/api\/v1\/sites\/[^/]+\/deployments$/;
// fetch has decompressed and read the response body according to the stream, these headers cannot be turned back unchanged.
const DROPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "set-cookie",
  "transfer-encoding",
]);

export function createOfficialCommandEndpoint(
  options: OfficialCommandEndpointOptions,
): OfficialCommandEndpoint {
  const platform = options.platform ?? process.platform;
  const tokenBySession = new Map<string, string>();
  const sessionByToken = new Map<string, string>();
  const workspaceBySession = new Map<string, OfficialCommandWorkspace>();
  const observerBySession = new Map<string, OfficialCommandSessionObserver>();
  let listening: Promise<{ address: string; server: Server; dir?: string }> | undefined;
  let closed = false;

  const listen = (): Promise<{ address: string; server: Server; dir?: string }> => {
    listening ??= (async () => {
      // UDS is placed in a temporary directory accessible only to the current user; Windows uses named pipes with random names.
      const dir =
        platform === "win32" ? undefined : await mkdtemp(join(tmpdir(), "pixcode-official-"));
      const address = dir
        ? join(dir, "endpoint.sock")
        : `\\\\.\\pipe\\pixcode-official-${process.pid}-${randomBytes(8).toString("hex")}`;
      const server = createServer((req, res) => {
        void handle(req, res);
      });
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(address, () => {
          server.off("error", reject);
          resolve();
        });
      });
      options.logger?.info("Official command endpoint listening", {
        event: "pixcode_protocol.official_command_endpoint.listening",
      });
      return { address, server, ...(dir ? { dir } : {}) };
    })();
    return listening;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const sessionId = sessionByToken.get(readBearerToken(req.headers.authorization) ?? "");
    if (!sessionId) {
      reject(res, 403, "invalid", "unknown session token");
      return;
    }
    const url = new URL(req.url ?? "/", "http://official-endpoint");
    const route = OFFICIAL_COMMAND_ROUTES.find(
      ({ prefix }) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
    );
    if (!route) {
      reject(res, 403, "invalid", `path is not allowed: ${url.pathname}`);
      return;
    }
    if (req.method === "POST" && SITE_DEPLOYMENT_CREATE_PATH.test(url.pathname)) {
      observerBySession.get(sessionId)?.onSiteDeploymentRequested();
    }

    // When the CLI is disconnected, it stops fetching headers from the host and forwarding them to the upstream.
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });

    const origin = options.resolvePixCodeApiOrigin();
    // host routes requests by workspace to the workspace owned by this CLI; the process cwd of the shared CLI is not any workspace,
    // It was rejected by the host and falsely reported as not logged in. The session initiating the command must use its own workspace.
    const workspace = workspaceBySession.get(sessionId)!;
    const auth = await options
      .resolveHeaders({
        pluginId: route.pluginId,
        targetOrigin: origin,
        workspace,
        signal: abort.signal,
      })
      .catch(
        (): OfficialMcpAuthHeadersResult => ({ ok: false, reason: "official_auth_unavailable" }),
      );
    if (!auth.ok) {
      // If there is no login identity, it will return 401 like pixcode-server's not logged in, and the CLI will prompt the user to log in.
      if (auth.reason === "official_auth_unavailable") {
        res.writeHead(401, { [OFFICIAL_ENDPOINT_ERROR_HEADER]: "unauthenticated" }).end();
      } else {
        reject(res, 502, "auth", auth.reason);
      }
      options.logger?.info("Official command endpoint has no identity", {
        event: "pixcode_protocol.official_command_endpoint.auth_unavailable",
        pluginId: route.pluginId,
        reason: auth.reason,
        sessionId,
      });
      return;
    }

    const headers = new Headers();
    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = req.headers[name];
      if (typeof value === "string") headers.set(name, value);
    }
    for (const [name, value] of Object.entries(auth.headers)) headers.set(name, value);
    if (options.appVersion) headers.set("X-PixCode-App-Version", options.appVersion);

    const method = (req.method ?? "GET").toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD";
    let upstream: Response;
    try {
      upstream = await options.fetch(new URL(url.pathname + url.search, origin), {
        method,
        headers,
        redirect: "manual",
        signal: abort.signal,
        ...(hasBody
          ? { body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: "half" }
          : {}),
      } as RequestInit);
    } catch (error) {
      if (abort.signal.aborted) return;
      options.logger?.warn("Official command endpoint cannot reach pixcode-server", {
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.official_command_endpoint.network_error",
        pluginId: route.pluginId,
      });
      reject(res, 502, "network", error instanceof Error ? error.message : String(error));
      return;
    }

    const responseHeaders: Record<string, string> = {};
    upstream.headers.forEach((value, name) => {
      if (!DROPPED_RESPONSE_HEADERS.has(name.toLowerCase())) responseHeaders[name] = value;
    });
    res.writeHead(upstream.status, responseHeaders);

    try {
      if (upstream.body) {
        for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
          if (!res.write(chunk)) await new Promise((resolve) => res.once("drain", resolve));
        }
      }
      res.end();
    } catch {
      // Upstream disconnected halfway: Disconnect the CLI directly so that it sees an incomplete response instead of a half-body that ends normally.
      res.destroy();
    }
  };

  return {
    async envForSession(sessionId, workspace, observer): Promise<Record<string, string>> {
      if (closed) return {};
      workspaceBySession.set(sessionId, workspace);
      if (observer) observerBySession.set(sessionId, observer);
      const { address } = await listen();
      let token = tokenBySession.get(sessionId);
      if (!token) {
        token = randomBytes(32).toString("base64url");
        tokenBySession.set(sessionId, token);
        sessionByToken.set(token, sessionId);
      }
      return {
        [PIXCODE_OFFICIAL_ENDPOINT_ENV_KEY]: address,
        [PIXCODE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY]: token,
      };
    },
    async close() {
      closed = true;
      tokenBySession.clear();
      sessionByToken.clear();
      workspaceBySession.clear();
      observerBySession.clear();
      if (!listening) return;
      const { server, dir } = await listening.catch(() => ({ server: undefined, dir: undefined }));
      if (server) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      if (dir) await rm(dir, { force: true, recursive: true });
    },
  };
}

function readBearerToken(header: string | undefined): string | undefined {
  const match = /^Bearer\s+(\S+)$/i.exec(header?.trim() ?? "");
  return match?.[1];
}

/** The error body of the endpoint itself follows the error body of pixcode-server, the code uses 2007 (upstream error), and the CLI does not need to write another branch. */
function reject(
  res: ServerResponse,
  status: number,
  kind: "auth" | "invalid" | "network",
  msg: string,
): void {
  res
    .writeHead(status, {
      "content-type": "application/json",
      [OFFICIAL_ENDPOINT_ERROR_HEADER]: kind,
    })
    .end(JSON.stringify({ code: 2007, msg, data: null, logid: "" }));
}

/**
 * Add the env (address + token of the session) of the official command endpoint to the execution port of a session.
 * Only the env overlay of the request is changed; all capabilities of the execution port are transparently transmitted based on existence, including those outside the ExecutionPort interface.
 * Background life cycle and background waiting. Requests with `base: "empty"` are intentionally clean environments and do not inject.
 * When the endpoint is unavailable, it will be executed as usual, and the CLI will report an error as "Not logged in".
 */
export function withOfficialCommandEnv(
  port: ExecutionPort,
  resolveEnv: () => Promise<Record<string, string>>,
  logger?: Pick<Logger, "warn">,
): ExecutionPort {
  const withEnv = async (request: ExecutionRequest): Promise<ExecutionRequest> => {
    if (request.env?.base === "empty") return request;
    const set = await resolveEnv().catch((error: unknown) => {
      logger?.warn("Official command endpoint env unavailable", {
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.official_command_endpoint.env_unavailable",
      });
      return {};
    });
    if (Object.keys(set).length === 0) return request;
    return { ...request, env: { ...request.env, set: { ...request.env?.set, ...set } } };
  };
  const wrapped: ExecutionPort &
    Partial<BashBackgroundLifecycleExecutionPort> &
    Partial<BackgroundTaskWaiterExecutionPort> = {
    run: async (request, runOptions) => port.run(await withEnv(request), runOptions),
  };
  if (port.start) {
    const start = port.start.bind(port);
    wrapped.start = async (request, runOptions) => start(await withEnv(request), runOptions);
  }
  // These two capabilities are not in the ExecutionPort interface. They are detected by the core according to the duck type. There will be no type errors in missed transmission:
  // When runBashWithBackgroundLifecycle is thrown, explicit background Bash throws ConfigurationError every time
  // ("ExecutionPort does not support the Bash background lifecycle" of bash.ts),
  // When the timeout occurs, the background transfer will also return to the normal foreground execution; when waitForBackgroundTask is lost, the background tracking will return to 1 second polling.
  // The completion notification will be later than the next model request in the same tool-loop.
  if (supportsBashBackgroundLifecycle(port)) {
    const runBash = port.runBashWithBackgroundLifecycle.bind(port);
    wrapped.runBashWithBackgroundLifecycle = async (request, lifecycle, runOptions) =>
      runBash(await withEnv(request), lifecycle, runOptions);
  }
  if (supportsBackgroundTaskWaiter(port)) {
    wrapped.waitForBackgroundTask = port.waitForBackgroundTask.bind(port);
  }
  if (port.getBackgroundTask) wrapped.getBackgroundTask = port.getBackgroundTask.bind(port);
  if (port.readBackgroundBashOutput) {
    wrapped.readBackgroundBashOutput = port.readBackgroundBashOutput.bind(port);
  }
  if (port.cancelBackgroundTask)
    wrapped.cancelBackgroundTask = port.cancelBackgroundTask.bind(port);
  if (port.resolveAdbExecutable)
    wrapped.resolveAdbExecutable = port.resolveAdbExecutable.bind(port);
  if (port.close) wrapped.close = port.close.bind(port);
  // Reason for repair: Bash background life cycle and background waiter are not in the ExecutionPort contract, and core detects whether it exists by method.
  // Previously, the packaging layer only forwarded contract methods. After Desktop injected the endpoint env, all Bash reports in run_in_background were reported.
  // "ExecutionPort does not support the Bash background lifecycle". Here the same detection is forwarded and given
  // The background life cycle request adds the same endpoint env.
  const optional = port as ExecutionPort & Partial<OptionalBackgroundExecutionMethods>;
  const wrappedOptional = wrapped as ExecutionPort & Partial<OptionalBackgroundExecutionMethods>;
  if (typeof optional.runBashWithBackgroundLifecycle === "function") {
    const runWithLifecycle = optional.runBashWithBackgroundLifecycle.bind(port);
    wrappedOptional.runBashWithBackgroundLifecycle = async (request, lifecycle, runOptions) =>
      runWithLifecycle(await withEnv(request), lifecycle, runOptions);
  }
  if (typeof optional.waitForBackgroundTask === "function") {
    wrappedOptional.waitForBackgroundTask = optional.waitForBackgroundTask.bind(port);
  }
  return wrapped;
}

/** optional execution capability of core detecting the presence of a method (Bash background lifecycle and background waiter). */
interface OptionalBackgroundExecutionMethods {
  runBashWithBackgroundLifecycle(
    request: ExecutionRequest,
    lifecycle: unknown,
    options?: ExecutionRunOptions,
  ): Promise<unknown>;
  waitForBackgroundTask(taskId: string, options?: unknown): Promise<unknown>;
}
