// Local end-to-end test: runs the relay Worker under Miniflare with a local
// JWKS and simulates a desktop + phone pair exchanging messages.
import { createServer } from "node:http";
import { Miniflare } from "miniflare";

const ISSUER = "https://test-issuer.invalid/auth/v1";

function b64url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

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
await new Promise((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
const jwksPort = jwksServer.address().port;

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
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keyPair.privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${b64url(new Uint8Array(signature))}`;
}

const mf = new Miniflare({
  modules: true,
  modulesRules: [{ type: "ESModule", include: ["**/*.js"] }],
  scriptPath: new URL("../src/index.js", import.meta.url).pathname,
  compatibilityDate: "2026-08-01",
  durableObjects: { RELAY_HUB: "RelayHub" },
  bindings: {
    SUPABASE_JWKS_URL: `http://127.0.0.1:${jwksPort}/jwks.json`,
    SUPABASE_ISSUER: ISSUER,
  },
});

const base = "http://localhost";
let failures = 0;
function check(name, condition, extra = "") {
  console.log(`${condition ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!condition) failures += 1;
}

async function http(path, { method = "GET", jwt, body } = {}) {
  const response = await mf.dispatchFetch(base + path, {
    method,
    headers: {
      ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: response.status, json, text };
}

function waitMessage(socket, predicate, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout waiting for message")), timeoutMs);
    const onMessage = (event) => {
      let value;
      try {
        value = JSON.parse(event.data);
      } catch {
        return;
      }
      if (predicate(value)) {
        clearTimeout(timer);
        socket.removeEventListener("message", onMessage);
        resolve(value);
      }
    };
    socket.addEventListener("message", onMessage);
  });
}

async function connectWs(token, mid) {
  const response = await mf.dispatchFetch(
    `${base}/api/v1/remote/ws2?token=${encodeURIComponent(token)}&mid=${encodeURIComponent(mid)}`,
    { headers: { Upgrade: "websocket" } },
  );
  if (response.status !== 101 || !response.webSocket) {
    throw new Error(`WS upgrade failed: ${response.status}`);
  }
  const socket = response.webSocket;
  socket.accept();
  return socket;
}

try {
  const jwt = await mintJwt("user-1");
  const otherJwt = await mintJwt("user-2");

  const page = await mf.dispatchFetch(base + "/remote/v4");
  check(
    "GET /remote/v4 is 200 HTML",
    page.status === 200 && (await page.text()).includes("PixCode Remote"),
  );

  const unauth = await http("/api/v1/remote/device", {
    method: "POST",
    body: { device_mid: "mid-1" },
  });
  check("unauthenticated register rejected 401", unauth.status === 401, `status=${unauth.status}`);

  const badJwt = await http("/api/v1/remote/device", {
    method: "POST",
    jwt: "not-a-jwt",
    body: { device_mid: "mid-1" },
  });
  check("invalid JWT rejected 401", badJwt.status === 401, `status=${badJwt.status}`);

  const registered = await http("/api/v1/remote/device", {
    method: "POST",
    jwt,
    body: { device_mid: "mid-1" },
  });
  check(
    "register returns device_sid",
    registered.status === 200 &&
      registered.json?.code === 0 &&
      typeof registered.json?.data?.device_sid === "string",
  );
  const sid = registered.json.data.device_sid;

  const deviceToken = await http("/api/v1/remote/token", {
    method: "POST",
    jwt,
    body: { role: "device" },
  });
  check(
    "device token issued (22-char base64url)",
    deviceToken.json?.code === 0 && /^[A-Za-z0-9_-]{21}[AQgw]$/.test(deviceToken.json.data.token),
  );

  const desktop = await connectWs(deviceToken.json.data.token, "mid-1");
  const desktopAckPromise = waitMessage(desktop, (m) => m.type === "auth_ack");
  desktop.send(
    JSON.stringify({
      type: "auth_init",
      device_sid: sid,
      meta: { name: "Test Mac", platform: "macos", version: "1.0.0" },
      client_ts: Math.floor(Date.now() / 1000),
    }),
  );
  const desktopAck = await desktopAckPromise;
  check(
    "desktop auth_ack waiting",
    desktopAck.pair_status === "waiting" && desktopAck.device_sid === sid,
  );

  const reused = await mf.dispatchFetch(
    `${base}/api/v1/remote/ws2?token=${encodeURIComponent(deviceToken.json.data.token)}&mid=mid-1`,
    { headers: { Upgrade: "websocket" } },
  );
  check("one-time token cannot be reused", reused.status === 401, `status=${reused.status}`);

  const terminalToken = await http("/api/v1/remote/token", {
    method: "POST",
    jwt,
    body: { role: "terminal" },
  });
  const phone = await connectWs(terminalToken.json.data.token, "mid-1");
  const phoneAckPromise = waitMessage(phone, (m) => m.type === "auth_ack");
  const desktopMatchedPromise = waitMessage(
    desktop,
    (m) => m.type === "pair_status_ack" && m.pair_status === "matched",
  );
  phone.send(
    JSON.stringify({
      type: "auth_init",
      device_sid: sid,
      meta: { platform: "web", version: "web", name: "mobile-browser" },
      client_ts: Math.floor(Date.now() / 1000),
    }),
  );
  const phoneAck = await phoneAckPromise;
  check("phone auth_ack matched", phoneAck.pair_status === "matched");
  await desktopMatchedPromise;
  check("desktop notified matched", true);

  const desktopDataPromise = waitMessage(
    desktop,
    (m) => m.type === "data" && m.payload?.pixcode_type === "bootstrap-request",
  );
  phone.send(
    JSON.stringify({
      type: "data",
      payload: {
        pixcode_type: "bootstrap-request",
        requestId: "r_test",
        terminalClientSessionId: "tcs_test",
      },
      client_ts: Math.floor(Date.now() / 1000),
    }),
  );
  await desktopDataPromise;
  check("phone -> desktop data relayed", true);

  const phoneDataPromise = waitMessage(
    phone,
    (m) => m.type === "data" && m.payload?.pixcode_type === "bootstrap-response",
  );
  desktop.send(
    JSON.stringify({
      type: "data",
      payload: {
        pixcode_type: "bootstrap-response",
        requestId: "r_test",
        success: true,
        result: { workspacePath: "/tmp/ws" },
      },
      client_ts: Math.floor(Date.now() / 1000),
    }),
  );
  const phoneData = await phoneDataPromise;
  check("desktop -> phone data relayed", phoneData.payload.result.workspacePath === "/tmp/ws");

  const queryAckPromise = waitMessage(phone, (m) => m.type === "pair_status_ack");
  phone.send(
    JSON.stringify({ type: "pair_status_query", client_ts: Math.floor(Date.now() / 1000) }),
  );
  const queryAck = await queryAckPromise;
  check("pair_status_query ack matched", queryAck.pair_status === "matched");

  const list = await http("/api/v1/remote/device", { jwt });
  check(
    "device list shows online + meta",
    list.json?.data?.[0]?.online === true && list.json.data[0].meta?.name === "Test Mac",
  );

  const otherList = await http("/api/v1/remote/device", { jwt: otherJwt });
  check(
    "other user sees no devices",
    Array.isArray(otherList.json?.data) && otherList.json.data.length === 0,
  );

  const deleteOnline = await http("/api/v1/remote/device/delete", {
    method: "POST",
    jwt,
    body: { device_sid: sid },
  });
  check(
    "delete while online rejected",
    deleteOnline.status === 400 && deleteOnline.json?.code === 3005,
    `status=${deleteOnline.status}`,
  );

  const offlinePromise = waitMessage(
    phone,
    (m) => m.type === "error" && m.code === "DEVICE_OFFLINE",
  );
  desktop.close();
  await offlinePromise;
  check("phone gets DEVICE_OFFLINE on desktop close", true);

  const notifStatus = await http("/api/v1/remote/notification/status", { jwt });
  check(
    "notification status shape",
    notifStatus.json?.data?.protocol_version === 1 &&
      notifStatus.json?.data?.event_transport === "http",
  );

  const notifEvent = await http("/api/v1/remote/notification/events", {
    method: "POST",
    jwt,
    body: { device_sid: sid, event: { event_id: "evt-1" } },
  });
  check(
    "notification event receipt",
    notifEvent.json?.data?.event_id === "evt-1" && notifEvent.json?.data?.status === "ignored",
  );

  phone.close();
} catch (error) {
  console.error("TEST ERROR", error);
  failures += 1;
} finally {
  await mf.dispose();
  jwksServer.close();
}

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
