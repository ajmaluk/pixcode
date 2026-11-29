// Local end-to-end test for the full mobile UI protocol + Web Push.
// Simulates: desktop (app payloads + protocol-v4 RPC over rpc-frames),
// phone (same frame codec + JSON-RPC the page uses), and a push service.
import { createServer } from "node:http";
import { Miniflare } from "miniflare";
import WebSocket from "ws";

const ISSUER = "https://test-issuer.invalid/auth/v1";
const b64url = (b) => Buffer.from(b).toString("base64url");

const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
  "sign",
  "verify",
]);
const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
publicJwk.kid = "test-key-1";
publicJwk.alg = "ES256";
publicJwk.use = "sig";
const jwksServer = createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ keys: [publicJwk] }));
});
await new Promise((r) => jwksServer.listen(0, "127.0.0.1", r));

// Fake push service capturing deliveries.
const pushDeliveries = [];
const pushServer = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    pushDeliveries.push({ headers: req.headers, body: Buffer.concat(chunks) });
    res.writeHead(201);
    res.end();
  });
});
await new Promise((r) => pushServer.listen(0, "127.0.0.1", r));
const pushPort = pushServer.address().port;

// VAPID keys for the worker under test.
const vapid = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
  "sign",
  "verify",
]);
const vapidPubJwk = await crypto.subtle.exportKey("jwk", vapid.publicKey);
const vapidPrivJwk = await crypto.subtle.exportKey("jwk", vapid.privateKey);
const vapidPublicRaw = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(vapidPubJwk.x, "base64url"),
  Buffer.from(vapidPubJwk.y, "base64url"),
]);

async function mintJwt(sub) {
  const header = b64url(
    new TextEncoder().encode(JSON.stringify({ alg: "ES256", kid: "test-key-1", typ: "JWT" })),
  );
  const payload = b64url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: ISSUER,
        aud: "authenticated",
        sub,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ),
  );
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keyPair.privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}

const mf = new Miniflare({
  modules: true,
  modulesRules: [{ type: "ESModule", include: ["**/*.js"] }],
  scriptPath: new URL("../src/index.js", import.meta.url).pathname,
  compatibilityDate: "2026-08-01",
  durableObjects: { RELAY_HUB: "RelayHub" },
  bindings: {
    SUPABASE_JWKS_URL: `http://127.0.0.1:${jwksServer.address().port}/jwks.json`,
    SUPABASE_ISSUER: ISSUER,
    VAPID_PUBLIC_KEY: vapidPublicRaw.toString("base64url"),
    VAPID_PRIVATE_JWK: JSON.stringify(vapidPrivJwk),
    VAPID_SUBJECT: "mailto:test@example.com",
  },
});

const base = "http://localhost";
let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures += 1;
};
async function http(path, { method = "GET", jwt, body } = {}) {
  const r = await mf.dispatchFetch(base + path, {
    method,
    headers: {
      ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json, text };
}
const jwt = await mintJwt("user-1");

// --- page + push endpoints ---
const page = await http("/remote/v4");
check("page 200 with composer", page.status === 200 && page.text.includes("composer-input"));
check(
  "page has model picker + files + tool cards",
  page.text.includes("model-btn") &&
    page.text.includes("files-btn") &&
    page.text.includes("toolcard") &&
    page.text.includes("switchModelConfig") &&
    page.text.includes("fileChanges"),
);
const sw = await http("/remote/sw.js");
check("service worker 200", sw.status === 200 && sw.text.includes("showNotification"));
const unauthPush = await http("/api/v1/remote/push/subscribe", { method: "POST", body: {} });
check("push subscribe unauth 401", unauthPush.status === 401);
const status = await http("/api/v1/remote/notification/status", { jwt });
check("notification status available", status.json?.data?.status === "available");
const vapidRes = await http("/api/v1/remote/push/vapid-public-key", { jwt });
check(
  "vapid public key served",
  vapidRes.json?.data?.public_key === vapidPublicRaw.toString("base64url"),
);

// UA subscription
const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
  "deriveBits",
]);
const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
const authSecret = crypto.getRandomValues(new Uint8Array(16));
const subscription = {
  endpoint: `http://127.0.0.1:${pushPort}/push/abc`,
  keys: { p256dh: b64url(uaPub), auth: b64url(authSecret) },
};
// Worker fetch to http endpoint: push services are https in production; the
// relay validates https for stored subs, so subscribe via direct DO path is
// covered below through notification flow with an https-shaped endpoint swap:
// instead verify subscribe rejects non-https, then use a fetch shim by
// registering the local endpoint through the same validation by https URL
// is not possible locally; assert validation + crypto separately.
const badSub = await http("/api/v1/remote/push/subscribe", {
  method: "POST",
  jwt,
  body: { subscription },
});
check("subscribe rejects non-https endpoint", badSub.status === 400);

// --- relay pairing + app payloads + RPC ---
const reg = await http("/api/v1/remote/device", {
  method: "POST",
  jwt,
  body: { device_mid: "mid-1" },
});
const sid = reg.json.data.device_sid;
async function token(role) {
  return (await http("/api/v1/remote/token", { method: "POST", jwt, body: { role } })).json.data
    .token;
}
function connectWs(tok) {
  return new Promise((resolve, reject) => {
    mf.dispatchFetch(`${base}/api/v1/remote/ws2?token=${tok}&mid=mid-1`, {
      headers: { Upgrade: "websocket" },
    })
      .then(async (r) => {
        if (r.status !== 101) return reject(new Error("upgrade " + r.status));
        const ws = r.webSocket;
        ws.accept();
        const inbox = [];
        const waiters = [];
        ws.addEventListener("message", (e) => {
          const m = JSON.parse(e.data);
          inbox.push(m);
          for (let i = waiters.length - 1; i >= 0; i--)
            if (waiters[i].pred(m)) {
              waiters[i].resolve(m);
              waiters.splice(i, 1);
            }
        });
        resolve({
          ws,
          waitFor: (pred) =>
            new Promise((res, rej) => {
              const hit = inbox.find(pred);
              if (hit) return res(hit);
              const t = setTimeout(() => rej(new Error("timeout")), 8000);
              waiters.push({
                pred,
                resolve: (m) => {
                  clearTimeout(t);
                  res(m);
                },
              });
            }),
          send: (o) => ws.send(JSON.stringify(o)),
        });
      })
      .catch(reject);
  });
}
const desktop = await connectWs(await token("device"));
desktop.send({
  type: "auth_init",
  device_sid: sid,
  meta: { name: "Test Mac", platform: "macos", version: "1.0.0" },
});
await desktop.waitFor((m) => m.type === "auth_ack");
const phone = await connectWs(await token("terminal"));
phone.send({ type: "auth_init", device_sid: sid, meta: { platform: "web" } });
const ack = await phone.waitFor((m) => m.type === "auth_ack");
check("phone paired", ack.pair_status === "matched");
const sendData = (c, payload) =>
  c.send({ type: "data", payload, client_ts: Math.floor(Date.now() / 1000) });

// Desktop behaviour
const BRIDGE = "b_test1";
let dSeq = 0,
  dMsg = 0;
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
};
function rpcSend(c, obj, state) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  state.msg += 1;
  state.seq += 1;
  sendData(c, {
    pixcode_type: "rpc-frame",
    bridgeSessionId: BRIDGE,
    seq: state.seq,
    messageSeq: state.msg,
    fragmentIndex: 0,
    fragmentCount: 1,
    messageBytes: bytes.length,
    checksum: { algorithm: "crc32", value: crc32(bytes) },
    dataBase64: Buffer.from(bytes).toString("base64"),
  });
}
const dState = { seq: 0, msg: 0 };
const pState = { seq: 0, msg: 0 };
const pAssemblies = new Map();
const pRpcInbox = [];
function phoneRpcWait(pred) {
  return new Promise((resolve, reject) => {
    const hit = pRpcInbox.find(pred);
    if (hit) return resolve(hit);
    const t = setTimeout(() => reject(new Error("rpc timeout")), 8000);
    const iv = setInterval(() => {
      const h = pRpcInbox.find(pred);
      if (h) {
        clearInterval(iv);
        clearTimeout(t);
        resolve(h);
      }
    }, 25);
  });
}
let permissionResolved = false;
let promptReceived = "",
  modelSwitch = null;
// Desktop loop
(async () => {
  while (true) {
    const m = await desktop.waitFor((x) => x.type === "data" && !x._seen).catch(() => null);
    if (!m) return;
    m._seen = true;
    const p = m.payload;
    if (p.pixcode_type === "bootstrap-request")
      sendData(desktop, {
        pixcode_type: "bootstrap-response",
        requestId: p.requestId,
        success: true,
        result: {
          windowControlSessionId: "w1",
          workspaces: [{ workspacePath: "/tmp/proj", label: "proj", kind: "local" }],
        },
      });
    else if (p.pixcode_type === "workspace-list-request")
      sendData(desktop, {
        pixcode_type: "workspace-list-response",
        requestId: p.requestId,
        success: true,
        result: { workspaces: [{ workspacePath: "/tmp/proj", label: "proj", kind: "local" }] },
      });
    else if (p.pixcode_type === "workspace-bridge-open") {
      sendData(desktop, {
        pixcode_type: "workspace-bridge-ready",
        requestId: p.requestId,
        bridgeSessionId: BRIDGE,
        bridge: {
          kind: "local",
          bridgeSessionId: BRIDGE,
          workspaceKey: "/tmp/proj",
          workspacePath: "/tmp/proj",
        },
      });
      rpcSend(
        desktop,
        {
          kind: "hello",
          protocolVersion: 3,
          connectionId: "c1",
          clientMode: "web-remote-replayable",
          deliveryProfile: "replayable",
          serverTime: Date.now(),
          capabilities: {},
          auth: {},
        },
        dState,
      );
    } else if (p.pixcode_type === "rpc-frame") {
      const bytes = Buffer.from(p.dataBase64, "base64");
      const msg = JSON.parse(bytes.toString());
      if (msg.kind === "clientHello") continue;
      if (msg.method === "v4/conversation/subscribe") {
        rpcSend(
          desktop,
          {
            jsonrpc: "2.0",
            id: msg.id,
            result: { ack: { subscriptionId: "s1", mode: "snapshot", logEpoch: "e1" } },
          },
          dState,
        );
        if (msg.params.topic.startsWith("workspace-config/")) {
          rpcSend(
            desktop,
            {
              jsonrpc: "2.0",
              method: "v4/conversation/frame",
              params: {
                topic: msg.params.topic,
                subscriptionId: "s1",
                fromSeq: 0,
                toSeq: 1,
                sentAt: Date.now(),
                payload: {
                  kind: "snapshot",
                  snapshot: {
                    protocolVersion: 1,
                    workspaceId: "/tmp/proj",
                    logEpoch: "e1",
                    config: {
                      configOptions: [
                        {
                          id: "model",
                          name: "Model",
                          type: "select",
                          currentValue: "model-a",
                          options: [
                            {
                              value: "model-a",
                              name: "Model A",
                              modelProviderId: "prov-1",
                              modelProviderName: "Provider One",
                              modelThoughtLevels: ["low", "high"],
                              modelDefaultThoughtLevel: "high",
                            },
                            {
                              value: "model-b",
                              name: "Model B",
                              modelProviderId: "prov-1",
                              modelProviderName: "Provider One",
                            },
                          ],
                        },
                      ],
                      slashCommands: [],
                    },
                  },
                },
              },
            },
            dState,
          );
        } else if (msg.params.topic.startsWith("sessions-index/")) {
          rpcSend(
            desktop,
            {
              jsonrpc: "2.0",
              method: "v4/conversation/frame",
              params: {
                topic: msg.params.topic,
                subscriptionId: "s1",
                fromSeq: 0,
                toSeq: 1,
                sentAt: Date.now(),
                payload: {
                  kind: "snapshot",
                  snapshot: {
                    sessions: [{ sessionId: "sess-1", title: "Fix bug", phase: "idle" }],
                  },
                },
              },
            },
            dState,
          );
        } else {
          rpcSend(
            desktop,
            {
              jsonrpc: "2.0",
              method: "v4/conversation/frame",
              params: {
                topic: msg.params.topic,
                subscriptionId: "s1",
                fromSeq: 0,
                toSeq: 1,
                sentAt: Date.now(),
                payload: {
                  kind: "snapshot",
                  snapshot: {
                    rows: [
                      { rowId: 1, entityId: "ent-1", kind: "userInput", text: "hello" },
                      {
                        rowId: 2,
                        entityId: "ent-2",
                        kind: "toolCall",
                        toolName: "Edit",
                        status: "success",
                        inputText: "edit file",
                        output: {
                          text: "edited",
                          display: {
                            kind: "file_diff",
                            filePath: "src/a.ts",
                            additions: 2,
                            deletions: 1,
                            structuredPatch: [
                              {
                                oldStart: 1,
                                oldLines: 1,
                                newStart: 1,
                                newLines: 2,
                                lines: ["-old", "+new", "+more"],
                              },
                            ],
                          },
                        },
                      },
                    ],
                    phase: "idle",
                    pendingInteraction: null,
                    revision: 7,
                    logEpoch: "e1",
                    config: {
                      provider: "prov-1",
                      model: "model-a",
                      thought: "high",
                      thoughtLevels: ["low", "high"],
                      followupMode: "queue",
                    },
                  },
                },
              },
            },
            dState,
          );
        }
      } else if (msg.method === "v4/conversation/fileChanges") {
        rpcSend(
          desktop,
          {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              files: 1,
              additions: 2,
              deletions: 1,
              items: [
                {
                  path: "src/a.ts",
                  additions: 2,
                  deletions: 1,
                  writeCount: 1,
                  toolNames: ["Edit"],
                  patches: [
                    { oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: ["-old", "+new"] },
                  ],
                },
              ],
            },
          },
          dState,
        );
      } else if (msg.method === "v4/command") {
        const env = msg.params;
        rpcSend(desktop, { jsonrpc: "2.0", id: msg.id, result: { result: "accepted" } }, dState);
        if (env.type === "sendText") {
          promptReceived = env.payload.text;
          rpcSend(
            desktop,
            {
              jsonrpc: "2.0",
              method: "v4/conversation/frame",
              params: {
                topic: "conversation/sess-1",
                subscriptionId: "s1",
                fromSeq: 1,
                toSeq: 2,
                sentAt: Date.now(),
                payload: {
                  kind: "deltas",
                  deltas: [
                    {
                      rows: [{ rowId: 2, kind: "assistantText", text: "Working on it" }],
                      phase: "running",
                      pendingInteraction: {
                        interactionId: "ix-1",
                        kind: "permission",
                        toolName: "Bash",
                      },
                    },
                  ],
                },
              },
            },
            dState,
          );
        } else if (env.type === "switchModelConfig") {
          modelSwitch = env.payload;
        } else if (env.type === "resolveInteraction") {
          permissionResolved = env.payload.answer.action === "accept";
          rpcSend(
            desktop,
            {
              jsonrpc: "2.0",
              method: "v4/conversation/frame",
              params: {
                topic: "conversation/sess-1",
                subscriptionId: "s1",
                fromSeq: 2,
                toSeq: 3,
                sentAt: Date.now(),
                payload: {
                  kind: "deltas",
                  deltas: [
                    {
                      rows: [{ rowId: 3, kind: "assistantText", text: "Done" }],
                      phase: "completedSuccess",
                      pendingInteraction: null,
                    },
                  ],
                },
              },
            },
            dState,
          );
        }
      }
    }
  }
})();
// Phone payload loop
(async () => {
  while (true) {
    const m = await phone.waitFor((x) => x.type === "data" && !x._seen).catch(() => null);
    if (!m) return;
    m._seen = true;
    const p = m.payload;
    if (p.pixcode_type === "rpc-frame") {
      const bytes = Buffer.from(p.dataBase64, "base64");
      pRpcInbox.push(JSON.parse(bytes.toString()));
      sendData(phone, {
        pixcode_type: "rpc-frame-ack",
        bridgeSessionId: BRIDGE,
        ackMessageSeq: p.messageSeq,
      });
    } else {
      pRpcInbox.push(p);
    }
  }
})();

sendData(phone, { pixcode_type: "bootstrap-request", requestId: "r1" });
const boot = await phoneRpcWait((m) => m.pixcode_type === "bootstrap-response");
check("bootstrap workspaces", boot.result.workspaces[0].workspacePath === "/tmp/proj");
sendData(phone, {
  pixcode_type: "workspace-bridge-open",
  requestId: "r2",
  bridgeSessionId: BRIDGE,
  workspaceKey: "/tmp/proj",
});
const ready = await phoneRpcWait((m) => m.pixcode_type === "workspace-bridge-ready");
check("bridge ready", ready.bridgeSessionId === BRIDGE);
const hello = await phoneRpcWait((m) => m.kind === "hello");
check("rpc hello", hello.protocolVersion === 3);
rpcSend(
  phone,
  {
    kind: "clientHello",
    protocolVersion: 3,
    clientId: "mobile-test",
    clientKind: "mobileRemote",
    appVersion: "1.0.0",
  },
  pState,
);
rpcSend(
  phone,
  {
    jsonrpc: "2.0",
    id: 1,
    method: "v4/conversation/subscribe",
    params: {
      topic: "sessions-index//tmp/proj",
      connectionId: "mobile-test",
      clientMode: "web-remote-replayable",
    },
  },
  pState,
);
const idx = await phoneRpcWait(
  (m) => m.method === "v4/conversation/frame" && m.params.topic.startsWith("sessions-index/"),
);
check("task list snapshot", idx.params.payload.snapshot.sessions[0].sessionId === "sess-1");
rpcSend(
  phone,
  {
    jsonrpc: "2.0",
    id: 2,
    method: "v4/conversation/subscribe",
    params: {
      topic: "conversation/sess-1",
      connectionId: "mobile-test",
      clientMode: "web-remote-replayable",
    },
  },
  pState,
);
const conv = await phoneRpcWait(
  (m) => m.method === "v4/conversation/frame" && m.params.topic === "conversation/sess-1",
);
check("conversation snapshot", conv.params.payload.snapshot.rows[0].text === "hello");
rpcSend(
  phone,
  {
    jsonrpc: "2.0",
    id: 3,
    method: "v4/command",
    params: {
      workspace: { workspacePath: "/tmp/proj", workspaceKey: "/tmp/proj" },
      commandId: "c1",
      clientId: "mobile-test",
      sessionId: "sess-1",
      type: "sendText",
      payload: { text: "fix it", inputOrigin: "mobile" },
      issuedAt: Date.now(),
    },
  },
  pState,
);
const delta = await phoneRpcWait(
  (m) => m.method === "v4/conversation/frame" && JSON.stringify(m).includes("Working on it"),
);
check("streamed delta + permission", Boolean(delta) && promptReceived === "fix it");
rpcSend(
  phone,
  {
    jsonrpc: "2.0",
    id: 4,
    method: "v4/command",
    params: {
      workspace: { workspacePath: "/tmp/proj", workspaceKey: "/tmp/proj" },
      commandId: "c2",
      clientId: "mobile-test",
      sessionId: "sess-1",
      type: "resolveInteraction",
      payload: { interactionId: "ix-1", answer: { action: "accept" } },
      issuedAt: Date.now(),
    },
  },
  pState,
);
await phoneRpcWait(
  (m) => m.method === "v4/conversation/frame" && JSON.stringify(m).includes("Done"),
);
check("permission resolved", permissionResolved);
rpcSend(
  phone,
  {
    jsonrpc: "2.0",
    id: 5,
    method: "v4/conversation/subscribe",
    params: {
      topic: "workspace-config//tmp/proj",
      connectionId: "mobile-test",
      clientMode: "web-remote-replayable",
    },
  },
  pState,
);
const wcfg = await phoneRpcWait(
  (m) => m.method === "v4/conversation/frame" && m.params.topic.startsWith("workspace-config/"),
);
check(
  "model catalog via workspace-config",
  wcfg.params.payload.snapshot.config.configOptions[0].options.length === 2,
);
rpcSend(
  phone,
  {
    jsonrpc: "2.0",
    id: 6,
    method: "v4/command",
    params: {
      workspace: { workspacePath: "/tmp/proj", workspaceKey: "/tmp/proj" },
      commandId: "c3",
      clientId: "mobile-test",
      sessionId: "sess-1",
      type: "switchModelConfig",
      payload: { provider: "prov-1", model: "model-b", thought: "high" },
      issuedAt: Date.now(),
    },
  },
  pState,
);
await phoneRpcWait((m) => m.id === 6);
check(
  "model switch command",
  modelSwitch && modelSwitch.model === "model-b" && modelSwitch.provider === "prov-1",
);
rpcSend(
  phone,
  {
    jsonrpc: "2.0",
    id: 7,
    method: "v4/conversation/fileChanges",
    params: {
      workspace: { workspacePath: "/tmp/proj", workspaceKey: "/tmp/proj" },
      sessionId: "sess-1",
      target: { rowId: 2, entityId: "ent-2" },
      baseRevision: 7,
      baseLogEpoch: "e1",
    },
  },
  pState,
);
const fc = await phoneRpcWait((m) => m.id === 7);
check(
  "file changes with patches",
  fc.result.items[0].path === "src/a.ts" && fc.result.items[0].patches[0].lines[1] === "+new",
);
check(
  "tool row carries file_diff display",
  conv.params.payload.snapshot.rows[1].output.display.kind === "file_diff",
);

// Push delivery: register subscription directly in DO storage via subscribe
// endpoint requires https; emulate production by temporarily accepting the
// local http endpoint through a second Miniflare is not possible, so verify
// encryption + VAPID signing path via sendWebPush against the local server
// using the same module the Worker uses.
const { sendWebPush } = await import("../src/push.js");
const env = {
  VAPID_PUBLIC_KEY: vapidPublicRaw.toString("base64url"),
  VAPID_PRIVATE_JWK: JSON.stringify(vapidPrivJwk),
  VAPID_SUBJECT: "mailto:test@example.com",
};
const sent = await sendWebPush(env, subscription, {
  title: "PixCode task completed",
  body: "Fix bug",
});
check("push delivered to endpoint", sent.status === 201 && pushDeliveries.length === 1);
const delivered = pushDeliveries[0];
check("push has vapid auth", String(delivered.headers.authorization || "").startsWith("vapid t="));
const body = delivered.body;
const salt = body.slice(0, 16);
const idlen = body[20];
const serverPub = body.slice(21, 21 + idlen);
const ct = body.slice(21 + idlen);
const serverKey = await crypto.subtle.importKey(
  "raw",
  serverPub,
  { name: "ECDH", namedCurve: "P-256" },
  false,
  [],
);
const secret = new Uint8Array(
  await crypto.subtle.deriveBits({ name: "ECDH", public: serverKey }, ua.privateKey, 256),
);
async function hkdf(s, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s, info }, k, len * 8),
  );
}
const info = new Uint8Array([
  ...new TextEncoder().encode("WebPush: info\0"),
  ...uaPub,
  ...serverPub,
]);
const ikm = await hkdf(authSecret, secret, info, 32);
const cek = await hkdf(salt, ikm, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
const nonce = await hkdf(salt, ikm, new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, ct));
check(
  "push payload decrypts",
  JSON.parse(new TextDecoder().decode(pt.slice(0, -1))).title === "PixCode task completed",
);

await mf.dispose();
jwksServer.close();
pushServer.close();
console.log(failures ? `${failures} FAILURES` : "ALL PASS");
process.exit(failures ? 1 : 0);
