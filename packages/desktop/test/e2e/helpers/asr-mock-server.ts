/**
 * pixcode-server ASR stand-in for speech input E2E (see pixcode-server docs/asr.md for protocol).
 *
 * Only implements `POST /api/v1/asr/tickets` and `WS /api/v1/asr/realtime` used for Composer voice input.
 * Behavior is controlled by `scenario`; other pixcode/account requests return 404.
 * Root cause record: If the fake JWT hits the real control plane, 401 will be received, and the global login failure process will log out immediately.
 * The voice button is hidden because you are not logged in; so you must point the pixcode and account domain name to this avatar before starting Electron.
 * spec uses `/__e2e/asr/*` to control the endpoint to switch scenes and read records.
 */
import { createServer, type IncomingMessage } from "node:http";
import { connect, type AddressInfo, type Socket } from "node:net";
import { WebSocketServer } from "ws";

export type AsrMockScenario =
  /** When partial is empty, no temporary results will be sent; when holdFinal is received, finish will not be returned and completed will not be returned, etc. /__e2e/asr/release */
  | { kind: "normal"; partial: string; final: string; holdFinal?: boolean }
  | { kind: "ticket-error"; status: number; errorCode: string }
  | { kind: "empty-final" }
  /** The ticket is issued normally, and the HTTP status is returned during the WS handshake phase (simulating ticket failure, Origin rejection, etc.) */
  | { kind: "ws-reject"; status: number };

export interface AsrMockSession {
  start?: Record<string, unknown>;
  audioBytes: number;
  /** Audio bytes received when finish is received; audio received after finish is included in audioAfterFinish */
  audioBytesAtFinish?: number;
  audioAfterFinish: number;
  controls: string[];
  closed: boolean;
}

export interface AsrMockServer {
  origin: string;
  scenario: AsrMockScenario;
  ticketRequests: Array<{ authorization?: string; body: string }>;
  sessions: AsrMockSession[];
  close(): Promise<void>;
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => resolve(body));
  });
}

export async function startAsrMockServer(scenario: AsrMockScenario): Promise<AsrMockServer> {
  const tickets = new Set<string>();
  const heldCompletions: Array<() => void> = [];
  let ticketSeq = 0;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/__e2e/asr/reset" && request.method === "POST") {
      mock.scenario = JSON.parse(await readBody(request)) as AsrMockScenario;
      mock.ticketRequests.length = 0;
      heldCompletions.length = 0;
      mock.sessions.length = 0;
      response.end("{}");
      return;
    }
    if (url.pathname === "/__e2e/asr/release" && request.method === "POST") {
      for (const complete of heldCompletions.splice(0)) complete();
      response.end("{}");
      return;
    }
    if (url.pathname === "/__e2e/asr/state") {
      response.setHeader("Content-Type", "application/json");
      response.end(
        JSON.stringify({ ticketRequests: mock.ticketRequests, sessions: mock.sessions }),
      );
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/v1/asr/tickets") {
      const body = await readBody(request);
      mock.ticketRequests.push({ authorization: request.headers.authorization, body });
      response.setHeader("Content-Type", "application/json");
      if (mock.scenario.kind === "ticket-error") {
        response.statusCode = mock.scenario.status;
        response.end(
          JSON.stringify({
            code: mock.scenario.status,
            msg: "error",
            data: { error_code: mock.scenario.errorCode, retryable: true },
          }),
        );
        return;
      }
      const ticket = Buffer.alloc(32, ++ticketSeq).toString("base64url");
      tickets.add(ticket);
      response.end(
        JSON.stringify({
          code: 0,
          msg: "",
          data: { ticket, expires_in: 60, ws_path: "/api/v1/asr/realtime" },
        }),
      );
      return;
    }
    response.statusCode = 404;
    response.end();
  });
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const ticket = url.searchParams.get("ticket") ?? "";
    // Consistent with real services: tickets are one-time; connections with Origin are rejected by allowed_origins (no Origin is allowed here).
    if (
      url.pathname !== "/api/v1/asr/realtime" ||
      !tickets.delete(ticket) ||
      request.headers.origin
    ) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    if (mock.scenario.kind === "ws-reject") {
      socket.end(`HTTP/1.1 ${mock.scenario.status} Rejected\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      const session: AsrMockSession = {
        audioBytes: 0,
        audioAfterFinish: 0,
        controls: [],
        closed: false,
      };
      mock.sessions.push(session);
      let seq = 0;
      const send = (event: Record<string, unknown>) =>
        ws.send(JSON.stringify({ ...event, session_id: "e2e-session", seq: ++seq }));
      ws.on("close", () => {
        session.closed = true;
      });
      ws.on("message", (data, isBinary) => {
        if (isBinary) {
          if (session.audioBytesAtFinish !== undefined) {
            session.audioAfterFinish += (data as Buffer).byteLength;
          }
          const firstAudio = session.audioBytes === 0;
          session.audioBytes += (data as Buffer).byteLength;
          if (firstAudio && mock.scenario.kind === "normal" && mock.scenario.partial) {
            send({ type: "result", text: mock.scenario.partial, segments: [] });
          }
          return;
        }
        const message = JSON.parse(data.toString()) as { type: string };
        if (message.type === "start") {
          session.start = message as Record<string, unknown>;
          send({
            type: "started",
            mode: "realtime",
            provider: "volcengine",
            max_audio_duration_ms: 1_800_000,
          });
          return;
        }
        session.controls.push(message.type);
        if (message.type === "finish") session.audioBytesAtFinish = session.audioBytes;
        if (message.type === "finish") {
          const text = mock.scenario.kind === "normal" ? mock.scenario.final : "";
          const complete = () => {
            if (ws.readyState !== ws.OPEN) return;
            send({
              type: "completed",
              text,
              segments: [],
              audio_duration_ms: session.audioBytes / 32,
            });
            ws.close(1000);
          };
          if (mock.scenario.kind === "normal" && mock.scenario.holdFinal) {
            heldCompletions.push(complete);
            return;
          }
          send({
            type: "completed",
            text,
            segments: [],
            audio_duration_ms: session.audioBytes / 32,
          });
          ws.close(1000);
        } else if (message.type === "cancel") {
          send({ type: "cancelled" });
          ws.close(1000);
        }
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const mock: AsrMockServer = {
    origin: `http://127.0.0.1:${port}`,
    scenario,
    ticketRequests: [],
    sessions: [],
    close: () =>
      new Promise<void>((resolve) => {
        for (const client of wss.clients) client.terminate();
        wss.close();
        server.close(() => resolve());
      }),
  };
  return mock;
}

export interface AsrFrameDroppingProxy {
  url: string;
  /** Number of ASR WebSocket handshakes completed by this proxy */
  upgradedSockets: number;
  close(): Promise<void>;
}

/**
 * Simulate the MITM packet capture agent in the user log: ordinary HTTP requests (including tickets) are forwarded normally;
 * After ASR WebSocket's 101 response is forwarded, the bidirectional data frame is discarded, and then TCP is disconnected directly (the client sees 1006).
 * When the handshake is rejected by the origin (not 101), it is forwarded as a normal response.
 * TCP is a byte stream, and the request line and status line may be split into multiple data events, so they are judged based on the cumulative buffer, not a single chunk.
 */
export async function startAsrFrameDroppingProxy(): Promise<AsrFrameDroppingProxy> {
  const sockets = new Set<Socket>();
  const server = createServer();
  server.on("connect", (request: IncomingMessage, client: Socket, head: Buffer) => {
    const [host = "", port = "80"] = (request.url ?? "").split(":");
    const upstream = connect(Number(port), host, () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length > 0) upstream.write(head);
    });
    sockets.add(client).add(upstream);
    // Only the tail is retained in the client direction, which is enough to match request lines across chunks; the upstream direction starts accumulating response headers after the upgrade request is issued.
    let clientTail = "";
    let responseHead: string | null = null;
    let dropping = false;
    client.on("data", (chunk: Buffer) => {
      if (dropping) return;
      if (responseHead === null) {
        clientTail = (clientTail + chunk.toString("latin1")).slice(-4096);
        if (clientTail.includes("GET /api/v1/asr/realtime")) {
          clientTail = "";
          responseHead = "";
        }
      }
      upstream.write(chunk);
    });
    upstream.on("data", (chunk: Buffer) => {
      if (dropping) return;
      client.write(chunk);
      if (responseHead === null) return;
      responseHead += chunk.toString("latin1");
      if (!responseHead.includes("\r\n\r\n")) return;
      if (responseHead.startsWith("HTTP/1.1 101 ")) {
        dropping = true;
        proxy.upgradedSockets += 1;
        setTimeout(() => {
          client.destroy();
          upstream.destroy();
        }, 1_000);
      }
      // Non-101: The handshake was rejected by the origin site, the response has been forwarded unchanged, and will be processed as normal traffic thereafter.
      responseHead = null;
    });
    const cleanup = () => {
      client.destroy();
      upstream.destroy();
      sockets.delete(client);
      sockets.delete(upstream);
    };
    client.on("error", cleanup).on("close", cleanup);
    upstream.on("error", cleanup).on("close", cleanup);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const proxy: AsrFrameDroppingProxy = {
    url: `http://127.0.0.1:${port}`,
    upgradedSockets: 0,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
  return proxy;
}

export const VOICE_INPUT_SPEC = "composer-voice-input.test.ts";

/** wdio beforeSession: Start the avatar before Electron starts and rewrite pixcode/account domain name; other specs are no-op. */
export async function prepareVoiceInputFixture(
  specs: string[],
): Promise<(() => Promise<void>) | null> {
  if (!specs.some((spec) => spec.replaceAll("\\", "/").endsWith(`/${VOICE_INPUT_SPEC}`)))
    return null;
  const mock = await startAsrMockServer({ kind: "normal", partial: "", final: "" });
  const envPatch = {
    PIXCODE_E2E_ASR_MOCK_URL: mock.origin,
    PIXCODE_BASE_URL: mock.origin,
    PIXCODE_TEST_BASE_URL: mock.origin,
    PIXCODE_ENDPOINT_ORIGIN: mock.origin,
    PixCode_BUSINESS_BASE_URL: mock.origin,
    PixCode_OAUTH_USERINFO_URL: `${mock.origin}/api/oauth/userinfo`,
  };
  const previous = Object.fromEntries(Object.keys(envPatch).map((key) => [key, process.env[key]]));
  Object.assign(process.env, envPatch);
  return async () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await mock.close();
  };
}
