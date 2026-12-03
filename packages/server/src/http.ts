/* eslint-disable max-lines -- HTTP, WebSocket, and static asset routes are registered together to keep a single auth order. */
import { createSupabaseJwtVerifier, type SupabaseJwtClaims } from "./auth/supabaseJwt.js";
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { hostname } from "node:os";
import { resolveServerOsUser } from "@pixcode/shared/node";
import * as nodePath from "node:path";
import { basename, extname, resolve } from "node:path";
import { Hono, type Context } from "hono";
import { serve } from "@hono/node-server";
import { createNodeWebSocket } from "@hono/node-ws";
import type { WebSocket } from "ws";
import {
  Emitter,
  VSBuffer,
  SocketProtocol,
  ChannelServer,
  ChannelClient,
  LoggingChannelServer,
  type ISocket,
} from "@pixcode/rpc";
import type { TopicResourcePeers } from "@pixcode/services/node";
import { TOPIC_RESOURCE_RELAY_CHANNEL } from "@pixcode/shared";
import {
  ServiceCollection,
  IPixCodeAgentService,
  createPixCodeAgentConnectionScope,
  IBotsService,
  IProviderProvisioningTargetService,
} from "@pixcode/services";
import {
  botProviders,
  formatLogPrefix,
  serverRemoteInfoOutputSchema,
  SERVER_REMOTE_PROTOCOL_VERSION,
  PIXCODE_RPC_HOST_CAPABILITY_HEADER,
  PIXCODE_COMPATIBILITY_MANIFEST,
  PIXCODE_VERSION,
  type BotProvider,
  type ServerRemoteInfo,
  type ServerRemoteWorkspaceInfo,
} from "@pixcode/shared";
import {
  SourceServerWorkspaceIdentityChannelServer,
  type SourceServerWorkspaceIdentityMapper,
} from "@pixcode/services/node";
import { createHostCapabilityStore } from "./hostCapability.js";

function wrapWebSocket(ws: WebSocket): ISocket {
  const onData = new Emitter<VSBuffer>();
  const onClose = new Emitter<void>();
  const onEnd = new Emitter<void>();

  ws.on("message", (raw: Buffer | ArrayBuffer | Buffer[]) => {
    const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
    onData.fire(VSBuffer.wrap(new Uint8Array(buf)));
  });
  ws.on("close", () => {
    onClose.fire();
    onEnd.fire();
  });
  ws.on("error", () => {
    onClose.fire();
    onEnd.fire();
  });

  return {
    onData: onData.event,
    onClose: onClose.event,
    onEnd: onEnd.event,
    write(buffer: VSBuffer) {
      if (ws.readyState === ws.OPEN) {
        ws.send(buffer.buffer);
      }
    },
    end() {
      ws.close();
    },
    drain() {
      return Promise.resolve();
    },
    dispose() {
      ws.close();
    },
  };
}

const log = (...args: unknown[]) =>
  console.log(formatLogPrefix("pixcode-server:http", process.pid), ...args);

function setupChannelServer(
  ws: WebSocket,
  services: ServiceCollection,
  clientMode: "desktop-continuous" | "web-remote-replayable",
  workspaceIdentityMapper?: SourceServerWorkspaceIdentityMapper,
  resourcePeers?: TopicResourcePeers,
) {
  const socket = wrapWebSocket(ws);
  const protocol = new SocketProtocol(socket);
  const rawServer = new ChannelServer(protocol, "server");
  // Wrap with logging middleware to record all RPC calls uniformly
  const loggedServer = new LoggingChannelServer(rawServer, log);
  const server = workspaceIdentityMapper
    ? new SourceServerWorkspaceIdentityChannelServer(loggedServer, workspaceIdentityMapper)
    : loggedServer;
  const agentService = services.getOptional(IPixCodeAgentService);
  const reverseClient =
    clientMode === "desktop-continuous" && resourcePeers ? new ChannelClient(protocol) : undefined;
  const peer = reverseClient
    ? resourcePeers?.attach(reverseClient.getChannel(TOPIC_RESOURCE_RELAY_CHANNEL))
    : undefined;
  const connectionScope = agentService
    ? createPixCodeAgentConnectionScope(peer ? peer.wrapAgent(agentService) : agentService, {
        connectionId: `server-ws-${randomUUID()}`,
        clientMode,
        role: clientMode === "desktop-continuous" ? "trusted-host-relay" : "terminal-client",
      })
    : undefined;
  const overrides = new Map<string, unknown>();
  if (connectionScope) {
    overrides.set(IPixCodeAgentService.channelName, connectionScope.service);
  }
  // Provisioning carries cross-Environment credentials and is only allowed for Desktop trusted hosts; regular Web
  // remote/replayable clients cannot obtain the target write interface even if they know the channel name.
  if (
    clientMode !== "desktop-continuous" &&
    services.getOptional(IProviderProvisioningTargetService)
  ) {
    overrides.set(IProviderProvisioningTargetService.channelName, {
      apply: async () => {
        throw new Error("Provider provisioning is only supported for trusted desktop hosts");
      },
    });
  }
  services.exposeOnChannelServer(server, overrides);
  socket.onClose(() => {
    peer?.dispose();
    reverseClient?.dispose();
    void connectionScope?.dispose();
    rawServer.dispose();
  });
}

export interface HttpServerOptions {
  topicResourcePeers?: TopicResourcePeers;
  serverId?: string;
  virtualProjects?: boolean;
  migrationFailedPathCount?: number;
  workspaceIdentityMapper?: SourceServerWorkspaceIdentityMapper;
  name?: string;
  host?: string;
  authRequired?: boolean;
  authToken?: string;
  /**
   * Enable Supabase access token verification; when active alongside a local token, either credential passes.
   * Verified non-owner identities are rejected with 403 unless they appear in the allowlist.
   */
  supabaseAuth?: {
    supabaseUrl: string;
    audience?: string;
    allowedSubjects?: string[];
    allowedEmails?: string[];
  };
  spaFallback?: boolean;
  staticRoot?: string;
  workspaces?: ServerRemoteWorkspaceInfo[];
}

export const DEFAULT_HTTP_SERVER_HOST = "127.0.0.1";

export function isLoopbackBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (normalized === "localhost") {
    return true;
  }
  const unbracketed =
    normalized.startsWith("[") && normalized.endsWith("]") ? normalized.slice(1, -1) : normalized;
  return unbracketed === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/u.test(unbracketed);
}

export function resolveHttpServerBindHost(host?: string): string {
  const normalized = host?.trim();
  return normalized ? normalized : DEFAULT_HTTP_SERVER_HOST;
}

export function parseOwnerList(raw: string | undefined): string[] {
  return raw
    ? raw
        .split(/[\s,]+/u)
        .map((value) => value.trim())
        .filter(Boolean)
    : [];
}

export interface SupabaseOwnerAllowlist {
  subjects: string[];
  emails: string[];
  /** Non-loopback servers must configure at least one identity entry. */
  required: boolean;
}

function buildSupabaseOwnerAllowlist(
  options: Pick<HttpServerOptions, "supabaseAuth">,
  bindHost: string,
): SupabaseOwnerAllowlist {
  const subjects = [
    ...new Set(
      (options.supabaseAuth?.allowedSubjects ?? []).map((value) => value.trim()).filter(Boolean),
    ),
  ];
  const emails = [
    ...new Set(
      (options.supabaseAuth?.allowedEmails ?? [])
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  return { subjects, emails, required: !isLoopbackBindHost(bindHost) };
}

export function isSupabaseOwnerAllowed(
  claims: Pick<SupabaseJwtClaims, "sub" | "email">,
  allowlist: SupabaseOwnerAllowlist,
): boolean {
  if (allowlist.subjects.length === 0 && allowlist.emails.length === 0) {
    // Local development on loopback stays usable; a non-loopback server can never reach this
    // branch because startup already rejects an empty allowlist.
    return !allowlist.required;
  }
  if (allowlist.subjects.includes(claims.sub)) {
    return true;
  }
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  return email !== "" && allowlist.emails.includes(email);
}

export function assertHttpServerSecurity(
  options: Pick<HttpServerOptions, "authToken" | "supabaseAuth">,
  bindHost: string,
): void {
  const authToken = options.authToken?.trim();
  if (isLoopbackBindHost(bindHost)) {
    return;
  }
  if (!authToken && !options.supabaseAuth) {
    throw new Error(
      `Refusing to bind PixCode server to non-loopback host ${bindHost} without authentication. ` +
        "Set PIXCODE_SERVER_AUTH_TOKEN or configure Supabase authentication.",
    );
  }
  if (options.supabaseAuth) {
    const allowlist = buildSupabaseOwnerAllowlist(options, bindHost);
    if (allowlist.subjects.length === 0 && allowlist.emails.length === 0) {
      throw new Error(
        `Refusing to start Supabase-authenticated PixCode server on non-loopback host ${bindHost} ` +
          "without an owner allowlist. Set PIXCODE_SERVER_OWNER_SUBJECTS or PIXCODE_SERVER_OWNER_EMAILS.",
      );
    }
  }
}

function readTrimmedEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function resolveHttpServerId(options: HttpServerOptions = {}): string {
  return (
    options.serverId?.trim() ||
    readTrimmedEnv("PIXCODE_SERVER_ID") ||
    hostname() ||
    "pixcode-server"
  );
}

function resolveServerWorkspaces(options: HttpServerOptions): ServerRemoteWorkspaceInfo[] {
  if (options.workspaces) {
    return options.workspaces;
  }
  const workspacePath = readTrimmedEnv("PIXCODE_SERVER_WORKSPACE") || process.cwd();
  return [
    {
      path: workspacePath,
      label: basename(workspacePath) || workspacePath,
    },
  ];
}

function createServerInfo(options: HttpServerOptions): ServerRemoteInfo {
  return serverRemoteInfoOutputSchema.parse({
    serverId: resolveHttpServerId(options),
    ...(options.name?.trim() || readTrimmedEnv("PIXCODE_SERVER_NAME")
      ? { name: options.name?.trim() || readTrimmedEnv("PIXCODE_SERVER_NAME") }
      : {}),
    version: PIXCODE_VERSION,
    protocolVersion: SERVER_REMOTE_PROTOCOL_VERSION,
    authRequired:
      options.authRequired ??
      Boolean(
        options.authToken?.trim() || options.supabaseAuth || readTrimmedEnv("PIXCODE_SERVER_TOKEN"),
      ),
    workspaces: resolveServerWorkspaces(options),
    compatibility: PIXCODE_COMPATIBILITY_MANIFEST,
    migration: { failedPathCount: options.migrationFailedPathCount ?? 0 },
    identity: { osUser: resolveServerOsUser(), hostname: hostname() },
    capabilities: {
      desktopContinuous: true,
      websocketRpc: true,
      ...(options.virtualProjects ? { virtualProjects: true } : {}),
      processResourceTelemetry: true,
      remoteConversationTelemetry: true,
    },
  });
}

const pixcodeLiteTokenCookieName = "pixcode_lite_token";

const staticMimeTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function parseCookieHeader(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name) {
      cookies.set(name, value);
    }
  }
  return cookies;
}

function hasValidLiteToken(c: Context, token: string): boolean {
  const authorization = c.req.header("authorization");
  if (
    authorization?.startsWith("Bearer ") &&
    authorization.slice("Bearer ".length).trim() === token
  ) {
    return true;
  }
  const url = new URL(c.req.url);
  if (url.searchParams.get("token") === token) {
    c.header(
      "Set-Cookie",
      `${pixcodeLiteTokenCookieName}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax`,
    );
    return true;
  }
  return parseCookieHeader(c.req.header("cookie")).get(pixcodeLiteTokenCookieName) === token;
}

function isTokenProtectedPath(pathname: string): boolean {
  return pathname === "/ws" || pathname.startsWith("/ws/") || pathname.startsWith("/api/");
}

function isStaticFallbackAllowed(pathname: string): boolean {
  return !isTokenProtectedPath(pathname);
}

// Drive-qualified paths ("Z:/x", "Z:\\x", "Z:x") are resolved by Windows path.resolve onto another drive
// (including subst virtual drives and mapped network drives); reject them unconditionally before static asset resolution.
const DRIVE_QUALIFIED_PATH_PATTERN = /^[a-zA-Z]:/;

export function isPathDriveQualified(pathname: string): boolean {
  return DRIVE_QUALIFIED_PATH_PATTERN.test(pathname);
}

// pathApi is injectable for cross-platform tests. On Windows cross-drive paths, path.relative returns an absolute path (e.g.
// "Z:\\marker.txt") without a leading "..", which was previously misclassified as "inside staticRoot" and allowed cross-drive reads;
// any absolute relative result is treated as out-of-bounds without affecting posix semantics.
export function isInsideDirectory(
  root: string,
  candidate: string,
  pathApi: Pick<typeof nodePath, "relative" | "isAbsolute" | "sep"> = nodePath,
): boolean {
  const diff = pathApi.relative(root, candidate);
  if (pathApi.isAbsolute(diff)) return false;
  return diff === "" || (!diff.startsWith("..") && !diff.includes(`..${pathApi.sep}`));
}

async function resolveStaticFile(
  staticRoot: string,
  pathname: string,
  spaFallback: boolean,
): Promise<string | null> {
  const root = resolve(staticRoot);
  const normalizedPathname = pathname === "/" ? "/index.html" : pathname;
  // Fix uncaught URIError from invalid percent-encoding causing 500: return null (404) on decode failure.
  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(normalizedPathname);
  } catch {
    return null;
  }
  const relativePath = decodedPathname.replace(/^\/+/, "");
  // Intercept drive-qualified paths before resolve (including %3A-decoded forms), otherwise Windows resolves them
  // outside the static root's drive; return 404 directly without entering SPA fallback.
  if (isPathDriveQualified(relativePath)) {
    return null;
  }
  let candidate = resolve(root, relativePath);
  if (!isInsideDirectory(root, candidate)) {
    return null;
  }

  try {
    const candidateStat = await stat(candidate);
    if (candidateStat.isDirectory()) {
      candidate = resolve(candidate, "index.html");
      if (!isInsideDirectory(root, candidate)) {
        return null;
      }
      const indexStat = await stat(candidate);
      return indexStat.isFile() ? candidate : null;
    }
    if (candidateStat.isFile()) {
      return candidate;
    }
  } catch {
    // Enter SPA fallback only when static asset lookup misses, preserving 404 semantics for real file errors.
  }

  if (!spaFallback || !isStaticFallbackAllowed(pathname)) {
    return null;
  }
  const indexFile = resolve(root, "index.html");
  try {
    const indexStat = await stat(indexFile);
    return indexStat.isFile() ? indexFile : null;
  } catch {
    return null;
  }
}

function staticContentType(filePath: string): string {
  return staticMimeTypes[extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

export function createHttpServer(
  services: ServiceCollection,
  port = 3030,
  options: HttpServerOptions = {},
) {
  // Default to loopback and fail closed before listening: an interface-visible server without a
  // credential verifier exposes the agent/terminal/file surface to the local network.
  const bindHost = resolveHttpServerBindHost(options.host);
  assertHttpServerSecurity(options, bindHost);

  const app = new Hono();
  const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });
  const hostCapabilities = createHostCapabilityStore();

  const authToken = options.authToken?.trim();
  const supabaseVerifier = options.supabaseAuth
    ? createSupabaseJwtVerifier({
        supabaseUrl: options.supabaseAuth.supabaseUrl,
        ...(options.supabaseAuth.audience ? { audience: options.supabaseAuth.audience } : {}),
      })
    : null;
  const supabaseOwnerAllowlist = buildSupabaseOwnerAllowlist(options, bindHost);
  // PixCode accounts use Supabase-issued access tokens; local PIXCODE_SERVER_AUTH_TOKEN is kept as well.
  // Both credentials are used solely for remote control auth and either passes, so self-hosted users do not need a second token.
  // Supabase identity is only authentication; owner authorization is a separate allowlist decision.
  if (authToken || supabaseVerifier) {
    app.use("*", async (c, next) => {
      const pathname = new URL(c.req.url).pathname;
      if (!isTokenProtectedPath(pathname)) {
        await next();
        return;
      }
      if (authToken && hasValidLiteToken(c, authToken)) {
        await next();
        return;
      }
      if (supabaseVerifier) {
        const authorization = c.req.header("authorization");
        const bearer = authorization?.startsWith("Bearer ")
          ? authorization.slice("Bearer ".length).trim()
          : "";
        const claims = bearer ? await supabaseVerifier.verify(bearer) : null;
        if (claims) {
          if (!isSupabaseOwnerAllowed(claims, supabaseOwnerAllowlist)) {
            return c.json({ error: "Forbidden" }, 403);
          }
          await next();
          return;
        }
      }
      return c.json({ error: "Unauthorized" }, 401);
    });
  }

  app.get("/api/server-info", (c) => c.json(createServerInfo(options)));
  app.post("/api/rpc-host-capability", (c) => c.json(hostCapabilities.issue()));

  // Plain `/ws` is always terminal-client; browsers/clients setting the legacy mode header
  // can no longer elevate themselves to trusted host.
  app.get(
    "/ws",
    upgradeWebSocket(() => ({
      onOpen(_event, ws) {
        setupChannelServer(
          ws.raw as WebSocket,
          services,
          "web-remote-replayable",
          options.workspaceIdentityMapper,
        );
      },
    })),
  );

  const upgradeTrustedHostWebSocket = upgradeWebSocket(() => ({
    onOpen(_event, ws) {
      setupChannelServer(
        ws.raw as WebSocket,
        services,
        "desktop-continuous",
        options.workspaceIdentityMapper,
        options.topicResourcePeers,
      );
    },
  }));
  app.use("/ws/host", async (c, next) => {
    const capability = c.req.header(PIXCODE_RPC_HOST_CAPABILITY_HEADER);
    if (!hostCapabilities.consume(capability)) {
      return c.json({ error: "Invalid or expired host capability" }, 401);
    }
    await next();
  });
  app.get("/ws/host", upgradeTrustedHostWebSocket);

  const handleBotCallback = async (c: Context) => {
    const provider = c.req.param("provider") as BotProvider;
    if (!botProviders.includes(provider)) {
      return c.json({ error: `Unsupported provider: ${provider}` }, 400);
    }
    if (provider !== "webhook") {
      return c.json({ error: `Provider ${provider} does not support HTTP callbacks.` }, 400);
    }
    const botsService = services.getOptional(IBotsService);
    if (!botsService) {
      return c.json({ error: "Bots service is not available." }, 503);
    }
    const rawBodyText = await c.req.text().catch(() => "");
    let rawBody: unknown = {};
    if (rawBodyText) {
      try {
        rawBody = JSON.parse(rawBodyText) as unknown;
      } catch {
        rawBody = { payload: rawBodyText };
      }
    }
    const webhookSecret = c.req.header("x-pixcode-bot-secret");
    const botId = c.req.param("botId");
    const result = await botsService.handleProviderCallbackResponse(provider, {
      ...(typeof rawBody === "object" && rawBody !== null ? rawBody : { payload: rawBody }),
      rawBody: rawBodyText,
      ...(botId ? { botId } : {}),
      ...(webhookSecret ? { webhookSecret } : {}),
    });
    const responseBody = result.responseBody ?? { ok: result.ok, replies: result.replies };
    if (result.status === 400) {
      return c.json(responseBody, 400);
    }
    if (result.status === 401) {
      return c.json(responseBody, 401);
    }
    if (result.status === 503) {
      // Bugfix: Bot business failures must propagate retryable status to the HTTP provider; returning 200 causes
      // webhooks/gateways to treat the message as consumed, equivalent to advancing the Telegram offset prematurely.
      return c.json(responseBody, 503);
    }
    return c.json(responseBody, 200);
  };

  app.post("/api/bots/:provider", handleBotCallback);
  app.post("/api/bots/:provider/:botId", handleBotCallback);

  // Cause: legacy `/api/connect-remote` + `/ws/remote/:id` spawned a temporary stdio runtime inside Server,
  // bypassing R3's Window Host -> Source Server attachment chain; both endpoints must remain unreachable.

  if (options.staticRoot?.trim()) {
    const staticRoot = options.staticRoot.trim();
    app.get("*", async (c) => {
      const pathname = new URL(c.req.url).pathname;
      const filePath = await resolveStaticFile(staticRoot, pathname, options.spaFallback ?? true);
      if (!filePath) {
        return c.notFound();
      }
      return c.body(await readFile(filePath), 200, {
        "Cache-Control": filePath.endsWith("index.html")
          ? "no-cache"
          : "public, max-age=31536000, immutable",
        "Content-Type": staticContentType(filePath),
      });
    });
  }

  const server = serve({ fetch: app.fetch, hostname: bindHost, port }, () => {
    const address = server.address();
    const listenPort = typeof address === "object" && address ? address.port : port;
    log(`http://${bindHost}:${listenPort}`);
  });

  injectWebSocket(server);

  return server;
}
