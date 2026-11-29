// Web Push (VAPID + RFC 8291 aes128gcm payload encryption) for PixCode remote.
// The VAPID private key is provided as a Worker secret (VAPID_PRIVATE_JWK,
// a JSON JWK string) and the public key as a plain var (VAPID_PUBLIC_KEY,
// base64url uncompressed P-256 point). Neither is ever returned by an endpoint
// except the public key, which browsers need to subscribe.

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

export function pushConfigured(env) {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_JWK);
}

async function vapidJwt(env, audience) {
  const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const header = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const claims = base64UrlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: env.VAPID_SUBJECT || "mailto:contact@uthakkan.in",
      }),
    ),
  );
  const signed = `${header}.${claims}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(signed),
  );
  return `${signed}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

// RFC 8291: encrypt payload for a subscription { endpoint, keys: { p256dh, auth } }.
export async function encryptPushPayload(subscription, plaintext) {
  const uaPublic = base64UrlDecode(subscription.keys.p256dh);
  const authSecret = base64UrlDecode(subscription.keys.auth);
  const serverKeys = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const serverPublicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", serverKeys.publicKey),
  );
  const uaKey = await crypto.subtle.importKey(
    "raw",
    uaPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, serverKeys.privateKey, 256),
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyInfo = new Uint8Array([
    ...new TextEncoder().encode("WebPush: info\0"),
    ...uaPublic,
    ...serverPublicRaw,
  ]);
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const padded = new Uint8Array([...plaintext, 2]); // final-record delimiter
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, padded),
  );
  const recordSize = 4096;
  const header = new Uint8Array(16 + 4 + 1 + serverPublicRaw.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, recordSize);
  header[20] = serverPublicRaw.length;
  header.set(serverPublicRaw, 21);
  return new Uint8Array([...header, ...ciphertext]);
}

export async function sendWebPush(env, subscription, payloadObject) {
  const endpoint = new URL(subscription.endpoint);
  const jwt = await vapidJwt(env, endpoint.origin);
  const body = await encryptPushPayload(
    subscription,
    new TextEncoder().encode(JSON.stringify(payloadObject)),
  );
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "3600",
      Urgency: "high",
    },
    body,
  });
  return { status: response.status, gone: response.status === 404 || response.status === 410 };
}

export function pushPayloadForEvent(event) {
  const titles = {
    question: "PixCode needs your answer",
    approval: "PixCode needs your approval",
    plan: "PixCode plan ready for review",
    task_completed: "PixCode task completed",
    task_failed: "PixCode task failed",
  };
  return {
    title: titles[event.kind] || "PixCode update",
    body: event.session_title || "Open PixCode Remote to continue.",
    tag: `pixcode-${event.session_id}`,
    url: "/remote/v4",
    eventId: event.event_id,
    kind: event.kind,
  };
}
