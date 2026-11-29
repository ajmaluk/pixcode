// ============================================================
// Browser proxy broker (apps/pixcode-cli/docs/design/v2/tool/20-node-repl-call-ledger.md "Browser proxy broker")
// ============================================================
// The browser bridge in the Worker is originally directly connected to the browser broker of the PixCode main process. The main thread cannot see these requests. The screenshot subscript
// Can only be self-reported by the Worker. Here, a jump is forwarded in the main thread: find the ledger entry according to the token of this call, and use the entry from core
// The session information is rewritten into the request, replaced by the upstream token, and the successful screenshot is recorded in the ledger.

import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { createConnection, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Logger } from "@pixcode/contracts";
import type { NodeReplRequestMeta } from "@pixcode/core/repl";
import type { NodeReplCallLedger, NodeReplCallLedgerEntry } from "./ledger.js";

const MAX_REQUEST_BYTES = 1024 * 1024;
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024;
// The copywriting is consistent with the error reported by the original Worker side bridge and upstream broker, and the error seen by the cell remains unchanged.
const UNAUTHORIZED_MESSAGE = "Node REPL browser broker request is not authorized";
const UNAVAILABLE_MESSAGE = "Browser control is unavailable for this node_repl session";
const UPSTREAM_CLOSED_MESSAGE = "Browser broker closed before returning a response";
// The over-limit copy follows the original statement according to the direction: the request over-limit is reported by the upstream broker, and the response over-limit is reported by the Worker-side bridge (MR!3219 review SG-03).
const REQUEST_TOO_LARGE_MESSAGE = "Node REPL browser broker request exceeded 1 MiB";
const RESPONSE_TOO_LARGE_MESSAGE = "Browser broker response exceeded the 32 MiB limit";
/** Session information is only filled in by the agent based on ledger entries, and fields with the same name self-reported by the Worker will be discarded. */
const SESSION_CONTEXT_FIELDS = ["token", "runtimeScope", "sessionId", "turnId", "trace"] as const;

export interface NodeReplBrowserBrokerUpstream {
  socketPath: string;
  token: string;
}

export interface NodeReplBrowserBrokerProxy {
  connection: { socketPath: string };
  ready: Promise<void>;
  close(): Promise<void>;
}

export function createNodeReplBrowserBrokerProxy(input: {
  ledger: NodeReplCallLedger;
  upstream?: NodeReplBrowserBrokerUpstream;
  logger?: Logger;
  platform?: NodeJS.Platform | string;
}): NodeReplBrowserBrokerProxy {
  const socketPath =
    input.platform === "win32"
      ? `\\\\.\\pipe\\pixcode-node-repl-browser-${randomUUID()}`
      : join(tmpdir(), `znrb-${randomUUID()}.sock`);
  const server = createServer((socket) => {
    void handleSocket(socket, input).catch((error) => {
      input.logger?.warn("Node REPL browser broker proxy request failed", {
        event: "node_repl.browser_broker_proxy.request.failed",
        error: error instanceof Error ? error.message : String(error),
      });
    });
  });
  server.on("error", (error) => {
    input.logger?.error("Node REPL browser broker proxy failed", error, {
      event: "node_repl.browser_broker_proxy.failed",
    });
  });
  server.listen(socketPath);
  server.unref();
  const ready = new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    connection: { socketPath },
    ready,
    close: async () => {
      await ready.catch(() => undefined);
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      }
      if (input.platform !== "win32") await rm(socketPath, { force: true });
    },
  };
}

async function handleSocket(
  socket: Socket,
  input: { ledger: NodeReplCallLedger; upstream?: NodeReplBrowserBrokerUpstream },
): Promise<void> {
  // After the Worker is abort, it will directly destroy the socket; monitoring covers the entire life cycle to prevent the EPIPE in the writeback phase from becoming unreceived.
  // 'error' event (same handling as bootstrap browser broker).
  socket.on("error", () => undefined);
  let requestId: unknown = null;
  const respondError = (message: string) => {
    if (socket.writable)
      socket.end(`${JSON.stringify({ id: requestId, ok: false, error: message })}\n`);
  };
  try {
    const payload = JSON.parse(
      await readLine(socket, { maxBytes: MAX_REQUEST_BYTES, tooLarge: REQUEST_TOO_LARGE_MESSAGE }),
    ) as unknown;
    if (!isRecord(payload)) throw new Error("Node REPL browser broker request is invalid");
    requestId = typeof payload.id === "string" ? payload.id : null;
    const entry = input.ledger.resolve(payload.token);
    if (!entry) {
      respondError(UNAUTHORIZED_MESSAGE);
      return;
    }
    // The session capability tag browser_use is recorded as "real try": before checking the upstream and forwarding, the error reported by the upstream is also counted.
    // (session-features-header.md "Supplementary rules for BUA/CUA tags").
    if (payload.op === "list" || payload.op === "execute") entry.facts.browserUse = true;
    if (!input.upstream) {
      respondError(UNAVAILABLE_MESSAGE);
      return;
    }
    const forwarded: Record<string, unknown> = { ...payload };
    for (const field of SESSION_CONTEXT_FIELDS) delete forwarded[field];
    Object.assign(forwarded, browserSessionContext(entry.requestMeta), {
      token: input.upstream.token,
    });
    const response = await forward(socket, input.upstream.socketPath, forwarded);
    recordScreenshot(entry, payload, response);
    if (socket.writable) socket.end(`${response}\n`);
  } catch (error) {
    respondError(error instanceof Error ? error.message : String(error));
  }
}

/** Forward a line of request to the upstream and read back a line of response. The upstream connection is closed when the Worker side is disconnected first (the upstream side is regarded as canceled). */
async function forward(
  client: Socket,
  upstreamPath: string,
  request: Record<string, unknown>,
): Promise<string> {
  const upstream = createConnection(upstreamPath);
  upstream.on("error", () => undefined);
  const onClientClose = () => upstream.destroy();
  client.once("close", onClientClose);
  try {
    upstream.once("connect", () => upstream.write(`${JSON.stringify(request)}\n`));
    return await readLine(upstream, {
      maxBytes: MAX_RESPONSE_BYTES,
      tooLarge: RESPONSE_TOO_LARGE_MESSAGE,
      closed: UPSTREAM_CLOSED_MESSAGE,
    });
  } finally {
    client.off("close", onClientClose);
    upstream.destroy();
  }
}

/** When the execute screenshot command is successful and the image is attached, the image will be recorded in the ledger. */
function recordScreenshot(
  entry: NodeReplCallLedgerEntry,
  request: Record<string, unknown>,
  rawResponse: string,
): void {
  if (request.op !== "execute") return;
  if (!isRecord(request.command) || request.command.method !== "screenshot") return;
  let response: unknown;
  try {
    response = JSON.parse(rawResponse);
  } catch {
    return;
  }
  if (!isRecord(response) || response.ok !== true || !isRecord(response.result)) return;
  const { ok, image } = response.result;
  if (ok !== true || !isRecord(image)) return;
  if (typeof image.base64 !== "string" || typeof image.mimeType !== "string") return;
  entry.facts.browserScreenshots.push({ base64: image.base64, mimeType: image.mimeType });
}

/** The construction rules are moved from the original requestContext of the bridge on the Worker side, and the error text for missing fields remains unchanged. */
function browserSessionContext(meta: Readonly<NodeReplRequestMeta>): Record<string, unknown> {
  const sessionId = stringMeta(meta, "session_id");
  if (!sessionId) throw new Error("node_repl browser request is missing session_id metadata");
  const traceId = stringMeta(meta, "trace_id");
  const turnId = stringMeta(meta, "turn_id");
  const spanId = stringMeta(meta, "span_id");
  const parentSpanId = stringMeta(meta, "parent_span_id");
  return {
    runtimeScope: meta.runtime_scope === "subagent" ? "subagent" : "main",
    sessionId,
    ...(turnId ? { turnId } : {}),
    ...(traceId
      ? {
          trace: {
            traceId,
            ...(spanId ? { spanId } : {}),
            ...(parentSpanId ? { parentSpanId } : {}),
          },
        }
      : {}),
  };
}

function stringMeta(meta: Readonly<NodeReplRequestMeta>, key: string): string | undefined {
  const value = meta[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

/**
 * Read one line (without newlines). The data block is stored in the array first, and only newlines are found in the newly arrived blocks. Once found, they are spliced ​​together at once. The overhead increases linearly with the amount of data.
 * Reason for repair (MR !3219 review SG-02): Initially, each block concatenates the entire string, recalculates the number of bytes, and finds newlines from the beginning. The larger the screenshot, the greater the overhead.
 * The closer it is to the square level; here it runs on the main thread shared by all sessions, and a large screenshot will drag down other sessions.
 */
async function readLine(
  socket: Socket,
  limits: { maxBytes: number; tooLarge: string; closed?: string },
): Promise<string> {
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer) => {
      const newline = chunk.indexOf(0x0a);
      size += newline < 0 ? chunk.length : newline;
      if (size > limits.maxBytes) {
        cleanup();
        reject(new Error(limits.tooLarge));
        return;
      }
      if (newline < 0) {
        chunks.push(chunk);
        return;
      }
      chunks.push(chunk.subarray(0, newline));
      cleanup();
      resolve(Buffer.concat(chunks, size).toString("utf8"));
    };
    const onEnd = () => {
      cleanup();
      reject(new Error(limits.closed ?? "Node REPL browser broker request is invalid"));
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      socket.off("data", onData);
      socket.off("close", onEnd);
      socket.off("error", onError);
    };
    socket.on("data", onData);
    socket.once("close", onEnd);
    socket.once("error", onError);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
