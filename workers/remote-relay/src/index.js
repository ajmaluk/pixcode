// PixCode mobile remote-control relay (V2 protocol).
//
// Implements the server side of packages/shared/src/web-remote-relay/contract.ts:
//   POST /api/v1/remote/device          register a desktop device
//   GET  /api/v1/remote/device          list the caller's devices
//   POST /api/v1/remote/device/delete   delete a device
//   POST /api/v1/remote/token           one-time WebSocket token (role device|terminal)
//   GET  /api/v1/remote/notification/status
//   POST /api/v1/remote/notification/events
//   WS   /api/v1/remote/ws2?token=&mid=  relay socket (auth_init / pair_status_query / data)
//
// HTTP calls carry a Supabase access token (Bearer JWT) validated against the
// PixCode Supabase JWKS. WebSocket connections use a one-time relay token.
// Pairing rooms are per device_sid inside the RelayHub Durable Object.
import { pushConfigured, pushPayloadForEvent, sendWebPush } from "./push.js";

const DEFAULT_JWKS_URL = "https://aatqoxfmwnvkgkzjnchx.supabase.co/auth/v1/.well-known/jwks.json";
const DEFAULT_ISSUER = "https://aatqoxfmwnvkgkzjnchx.supabase.co/auth/v1";
const TOKEN_TTL_MS = 60_000;
const MAX_FRAME_BYTES = 1_048_576;
const MAX_DEVICES_PER_USER = 50;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Client-Language",
};

function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS, ...extraHeaders },
  });
}

function ok(data, extraHeaders) {
  return jsonResponse(
    200,
    { code: 0, msg: "", ...(data === undefined ? {} : { data }) },
    extraHeaders,
  );
}

function fail(status, code, msg) {
  return jsonResponse(status, { code, msg });
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// --- Supabase JWT validation -------------------------------------------------

let jwksCache = { url: "", fetchedAt: 0, keys: [] };

async function loadJwks(env) {
  const url = env.SUPABASE_JWKS_URL || DEFAULT_JWKS_URL;
  if (jwksCache.url === url && Date.now() - jwksCache.fetchedAt < 10 * 60_000) {
    return jwksCache.keys;
  }
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("jwks_unavailable");
  const body = await response.json();
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  jwksCache = { url, fetchedAt: Date.now(), keys };
  return keys;
}

async function verifySupabaseJwt(env, token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header;
  let payload;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1])));
  } catch {
    return null;
  }
  const issuer = env.SUPABASE_ISSUER || DEFAULT_ISSUER;
  const audience = env.SUPABASE_AUDIENCE || "authenticated";
  if (payload.iss !== issuer) return null;
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(audience)) return null;
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds()) return null;
  if (typeof payload.sub !== "string" || !payload.sub) return null;

  const keys = await loadJwks(env);
  const jwk = keys.find((key) => key.kid === header.kid) || (keys.length === 1 ? keys[0] : null);
  if (!jwk) return null;

  let algorithm;
  let importAlgorithm;
  if (header.alg === "ES256") {
    algorithm = { name: "ECDSA", hash: "SHA-256" };
    importAlgorithm = { name: "ECDSA", namedCurve: "P-256" };
  } else if (header.alg === "RS256") {
    algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    importAlgorithm = algorithm;
  } else return null;

  try {
    const key = await crypto.subtle.importKey("jwk", jwk, importAlgorithm, false, ["verify"]);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = base64UrlDecode(parts[2]);
    const valid = await crypto.subtle.verify(algorithm, key, signature, signed);
    return valid ? payload.sub : null;
  } catch {
    return null;
  }
}

async function authenticate(env, request) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer (.+)$/i);
  if (!match) return null;
  try {
    return await verifySupabaseJwt(env, match[1]);
  } catch {
    return null;
  }
}

// --- Request validation helpers ----------------------------------------------

function isIdentifier(value) {
  return (
    typeof value === "string" && value.length >= 1 && value.length <= 128 && value.trim().length > 0
  );
}

function sanitizeMeta(meta) {
  const clean = {};
  if (meta && typeof meta === "object") {
    for (const key of ["name", "platform", "version"]) {
      if (typeof meta[key] === "string" && meta[key].length <= 128) clean[key] = meta[key];
    }
  }
  return clean;
}

async function readJsonBody(request) {
  const text = await request.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseOutgoingMessage(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  const allowed = (set) => keys.every((key) => set.includes(key));
  if (value.type === "auth_init") {
    if (!allowed(["type", "device_sid", "meta", "client_ts"])) return null;
    if (!isIdentifier(value.device_sid)) return null;
    if (new TextEncoder().encode(value.device_sid).length > 128) return null;
    return { type: "auth_init", device_sid: value.device_sid, meta: sanitizeMeta(value.meta) };
  }
  if (value.type === "pair_status_query") {
    if (!allowed(["type", "client_ts"])) return null;
    return { type: "pair_status_query" };
  }
  if (value.type === "data") {
    if (!allowed(["type", "payload", "client_ts"])) return null;
    if (!("payload" in value)) return null;
    return { type: "data", payload: value.payload };
  }
  return null;
}

// --- RelayHub Durable Object ---------------------------------------------------

export class RelayHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async loadDevices() {
    return (await this.state.storage.get("devices")) || {};
  }

  async saveDevices(devices) {
    await this.state.storage.put("devices", devices);
  }

  async loadTokens() {
    return (await this.state.storage.get("tokens")) || {};
  }

  async saveTokens(tokens) {
    await this.state.storage.put("tokens", tokens);
  }

  async loadPushSubs() {
    return (await this.state.storage.get("pushSubs")) || {};
  }

  async savePushSubs(subs) {
    await this.state.storage.put("pushSubs", subs);
  }

  async loadOwners() {
    return (await this.state.storage.get("owners")) || {};
  }

  async saveOwners(owners) {
    await this.state.storage.put("owners", owners);
  }

  sockets() {
    return this.state.getWebSockets();
  }

  attachmentOf(socket) {
    try {
      return socket.deserializeAttachment() || {};
    } catch {
      return {};
    }
  }

  socketByConnId(connId) {
    if (!connId) return null;
    return this.sockets().find((socket) => this.attachmentOf(socket).connId === connId) || null;
  }

  send(socket, message) {
    try {
      socket.send(JSON.stringify({ ...message, server_ts: nowSeconds() }));
      return true;
    } catch {
      // Socket already gone; caller or close handling will clean up ownership.
      return false;
    }
  }

  deviceView(devices, owners, sid) {
    const device = devices[sid];
    const ownerSocket = this.socketByConnId(owners[sid]?.device);
    const meta = ownerSocket ? this.attachmentOf(ownerSocket).meta || {} : {};
    return {
      device_sid: sid,
      device_mid: device.mid,
      online: Boolean(ownerSocket),
      created_at: device.created_at,
      meta,
    };
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (url.pathname === "/api/v1/remote/ws2") return this.handleUpgrade(request, url);
    return this.handleHttp(request, url);
  }

  async handleHttp(request, url) {
    const userId = await authenticate(this.env, request);
    if (!userId) return fail(401, 401, "unauthorized");

    if (url.pathname === "/api/v1/remote/token" && request.method === "POST") {
      const body = await readJsonBody(request);
      if (
        !body ||
        (body.role !== "device" && body.role !== "terminal") ||
        Object.keys(body).length !== 1
      ) {
        return fail(400, 3001, "parameter error");
      }
      const token = base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)));
      const tokens = await this.loadTokens();
      const now = Date.now();
      for (const [hash, entry] of Object.entries(tokens)) {
        if (entry.expiresAt <= now) delete tokens[hash];
      }
      tokens[await sha256Hex(token)] = { userId, role: body.role, expiresAt: now + TOKEN_TTL_MS };
      await this.saveTokens(tokens);
      return ok({ token, expires_in: TOKEN_TTL_MS / 1000 }, { "Cache-Control": "no-store" });
    }

    if (url.pathname === "/api/v1/remote/device" && request.method === "POST") {
      const body = await readJsonBody(request);
      if (!body || !isIdentifier(body.device_mid) || Object.keys(body).length !== 1) {
        return fail(400, 3001, "parameter error");
      }
      const devices = await this.loadDevices();
      const mine = Object.entries(devices).filter(([, device]) => device.userId === userId);
      if (mine.length >= MAX_DEVICES_PER_USER) {
        const owners = await this.loadOwners();
        const offline = mine
          .filter(([sid]) => !owners[sid]?.device)
          .sort((a, b) => a[1].created_at - b[1].created_at);
        for (const [sid] of offline.slice(0, mine.length - MAX_DEVICES_PER_USER + 1)) {
          delete devices[sid];
        }
      }
      const sid = `d_${crypto.randomUUID()}`;
      devices[sid] = { userId, mid: body.device_mid, created_at: nowSeconds() };
      await this.saveDevices(devices);
      return ok({
        device_sid: sid,
        device_mid: body.device_mid,
        online: false,
        created_at: devices[sid].created_at,
        meta: {},
      });
    }

    if (url.pathname === "/api/v1/remote/device" && request.method === "GET") {
      const devices = await this.loadDevices();
      const owners = await this.loadOwners();
      const list = Object.keys(devices)
        .filter((sid) => devices[sid].userId === userId)
        .map((sid) => this.deviceView(devices, owners, sid));
      return ok(list);
    }

    if (url.pathname === "/api/v1/remote/device/delete" && request.method === "POST") {
      const body = await readJsonBody(request);
      if (!body || !isIdentifier(body.device_sid) || Object.keys(body).length !== 1) {
        return fail(400, 3001, "parameter error");
      }
      const devices = await this.loadDevices();
      const device = devices[body.device_sid];
      if (!device) return ok(undefined);
      if (device.userId !== userId) return jsonResponse(200, { code: 1006, msg: "no permission" });
      const owners = await this.loadOwners();
      if (owners[body.device_sid]?.device) return fail(400, 3005, "wrong status");
      delete devices[body.device_sid];
      await this.saveDevices(devices);
      return ok(undefined);
    }

    if (url.pathname === "/api/v1/remote/notification/status" && request.method === "GET") {
      return ok({
        protocol_version: 1,
        event_transport: "http",
        status: pushConfigured(this.env) ? "available" : "unavailable",
      });
    }

    if (url.pathname === "/api/v1/remote/push/vapid-public-key" && request.method === "GET") {
      if (!pushConfigured(this.env)) return fail(503, 3005, "push unavailable");
      return ok({ public_key: this.env.VAPID_PUBLIC_KEY });
    }

    if (url.pathname === "/api/v1/remote/push/subscribe" && request.method === "POST") {
      if (!pushConfigured(this.env)) return fail(503, 3005, "push unavailable");
      const body = await readJsonBody(request);
      const sub = body?.subscription;
      if (
        !sub ||
        typeof sub.endpoint !== "string" ||
        !sub.endpoint.startsWith("https://") ||
        typeof sub.keys?.p256dh !== "string" ||
        typeof sub.keys?.auth !== "string"
      ) {
        return fail(400, 3001, "parameter error");
      }
      const subs = await this.loadPushSubs();
      const mine = (subs[userId] || []).filter((entry) => entry.endpoint !== sub.endpoint);
      mine.push({
        endpoint: sub.endpoint,
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        created_at: nowSeconds(),
      });
      subs[userId] = mine.slice(-10);
      await this.savePushSubs(subs);
      return ok({ subscribed: true });
    }

    if (url.pathname === "/api/v1/remote/push/unsubscribe" && request.method === "POST") {
      const body = await readJsonBody(request);
      if (!body || typeof body.endpoint !== "string") return fail(400, 3001, "parameter error");
      const subs = await this.loadPushSubs();
      if (subs[userId]) {
        subs[userId] = subs[userId].filter((entry) => entry.endpoint !== body.endpoint);
        await this.savePushSubs(subs);
      }
      return ok({ subscribed: false });
    }

    if (url.pathname === "/api/v1/remote/notification/events" && request.method === "POST") {
      const body = await readJsonBody(request);
      if (
        !body ||
        !isIdentifier(body.device_sid) ||
        !body.event ||
        !isIdentifier(body.event.event_id)
      ) {
        return fail(400, 3001, "parameter error");
      }
      const devices = await this.loadDevices();
      const device = devices[body.device_sid];
      if (!device || device.userId !== userId) return fail(403, 1006, "no permission");
      if (!pushConfigured(this.env) || body.event.state !== "open") {
        return ok({ event_id: body.event.event_id, status: "ignored" });
      }
      const subs = await this.loadPushSubs();
      const mine = subs[userId] || [];
      if (mine.length === 0) {
        return ok({ event_id: body.event.event_id, status: "ignored" });
      }
      const payload = pushPayloadForEvent(body.event);
      let delivered = 0;
      const remaining = [];
      for (const sub of mine) {
        try {
          const result = await sendWebPush(this.env, sub, payload);
          if (result.gone) continue;
          if (result.status >= 200 && result.status < 300) delivered += 1;
          remaining.push(sub);
        } catch {
          remaining.push(sub);
        }
      }
      if (remaining.length !== mine.length) {
        subs[userId] = remaining;
        await this.savePushSubs(subs);
      }
      return ok({
        event_id: body.event.event_id,
        status: delivered > 0 ? "delivered" : "ignored",
      });
    }

    return fail(404, 404, "not found");
  }

  async handleUpgrade(request, url) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return fail(426, 426, "websocket upgrade required");
    }
    const token = url.searchParams.get("token") || "";
    const tokens = await this.loadTokens();
    const hash = await sha256Hex(token);
    const identity = tokens[hash];
    if (!identity || identity.expiresAt <= Date.now()) {
      return fail(401, 401, "unauthorized");
    }
    delete tokens[hash];
    await this.saveTokens(tokens);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    server.serializeAttachment({
      connId: crypto.randomUUID(),
      userId: identity.userId,
      role: identity.role,
      deviceSid: null,
      terminalSid: identity.role === "terminal" ? `t_${crypto.randomUUID()}` : "",
      meta: {},
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    const attachment = this.attachmentOf(socket);
    if (typeof message !== "string" || new TextEncoder().encode(message).length > MAX_FRAME_BYTES) {
      this.send(socket, { type: "error", code: "WRONG_PARAM" });
      socket.close(1008, "wrong param");
      return;
    }
    let value;
    try {
      value = JSON.parse(message);
    } catch {
      this.send(socket, { type: "error", code: "WRONG_PARAM" });
      socket.close(1008, "wrong param");
      return;
    }
    const parsed = parseOutgoingMessage(value);
    if (!parsed) {
      this.send(socket, { type: "error", code: "WRONG_PARAM" });
      socket.close(1008, "wrong param");
      return;
    }

    if (parsed.type === "auth_init") {
      await this.handleAuthInit(socket, attachment, parsed);
      return;
    }
    if (!attachment.deviceSid) {
      this.send(socket, { type: "error", code: "AUTH_FAILED" });
      socket.close(1008, "auth failed");
      return;
    }
    const owners = await this.loadOwners();
    const room = owners[attachment.deviceSid] || {};
    const peerRole = attachment.role === "device" ? "terminal" : "device";
    const peer = this.socketByConnId(room[peerRole]);

    if (parsed.type === "pair_status_query") {
      this.send(socket, {
        type: "pair_status_ack",
        pair_status: peer ? "matched" : "waiting",
        terminal_sid: peer ? this.attachmentOf(peer).terminalSid || "" : "",
      });
      return;
    }
    // data
    if (peer) {
      if (!this.send(peer, { type: "data", payload: parsed.payload })) {
        await this.releaseSocket(peer);
        this.send(socket, {
          type: "error",
          code: attachment.role === "terminal" ? "DEVICE_OFFLINE" : "INTERNAL",
        });
      }
    } else {
      this.send(socket, {
        type: "error",
        code: attachment.role === "terminal" ? "DEVICE_OFFLINE" : "INTERNAL",
      });
    }
  }

  async handleAuthInit(socket, attachment, parsed) {
    if (attachment.deviceSid) {
      this.send(socket, { type: "error", code: "WRONG_PARAM" });
      socket.close(1008, "wrong param");
      return;
    }
    const devices = await this.loadDevices();
    const device = devices[parsed.device_sid];
    if (!device || device.userId !== attachment.userId) {
      this.send(socket, { type: "error", code: "AUTH_FAILED" });
      socket.close(1008, "auth failed");
      return;
    }
    const owners = await this.loadOwners();
    const room = owners[parsed.device_sid] || {};
    const old = this.socketByConnId(room[attachment.role]);
    room[attachment.role] = attachment.connId;
    owners[parsed.device_sid] = room;
    await this.saveOwners(owners);

    socket.serializeAttachment({
      ...attachment,
      deviceSid: parsed.device_sid,
      meta: parsed.meta || {},
    });
    if (old && old !== socket) {
      this.send(old, { type: "error", code: "KICKED" });
      try {
        old.close(1000, "kicked");
      } catch {
        // Already closed.
      }
    }
    const peerRole = attachment.role === "device" ? "terminal" : "device";
    const peer = this.socketByConnId(room[peerRole]);
    const pairStatus = peer ? "matched" : "waiting";
    if (peer) {
      this.send(peer, {
        type: "pair_status_ack",
        pair_status: pairStatus,
        terminal_sid: attachment.terminalSid || "",
      });
    }
    this.send(socket, {
      type: "auth_ack",
      device_sid: parsed.device_sid,
      terminal_sid: attachment.terminalSid || "",
      pair_status: pairStatus,
    });
  }

  async webSocketClose(socket) {
    await this.releaseSocket(socket);
  }

  async webSocketError(socket) {
    await this.releaseSocket(socket);
  }

  async releaseSocket(socket) {
    const attachment = this.attachmentOf(socket);
    if (!attachment.deviceSid) return;
    const owners = await this.loadOwners();
    const room = owners[attachment.deviceSid];
    if (!room || room[attachment.role] !== attachment.connId) return;
    delete room[attachment.role];
    const peerRole = attachment.role === "device" ? "terminal" : "device";
    const peer = this.socketByConnId(room[peerRole]);
    if (!room.device && !room.terminal) delete owners[attachment.deviceSid];
    else owners[attachment.deviceSid] = room;
    await this.saveOwners(owners);
    if (peer) {
      this.send(peer, { type: "pair_status_ack", pair_status: "waiting", terminal_sid: "" });
      if (attachment.role === "device") {
        this.send(peer, { type: "error", code: "DEVICE_OFFLINE" });
      }
    }
  }
}

// --- Worker entry --------------------------------------------------------------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/v1/remote/health") {
      return ok({ ok: true });
    }

    if (path.startsWith("/api/v1/remote/")) {
      const hub = env.RELAY_HUB.get(env.RELAY_HUB.idFromName("pixcode-relay-hub"));
      return hub.fetch(request);
    }

    return fail(404, 404, "not found");
  },
};
