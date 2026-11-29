// PixCode update API (Cloudflare Worker).
//
// Serves the two endpoints the desktop client already calls:
//   GET /api/v1/releases/electron/manifest?platform=<darwin-arm64|windows-x64|linux-x64|...>&channel=<1|3>
//   GET /api/v1/client/configs?app_version=<semver>
// and the release artefacts themselves:
//   GET /releases/<version>/<file>
//   GET /api/supabase-health  (keep-alive check for the Supabase project)
//
// Storage:
//   KV binding MANIFESTS: key `manifest:<channel>:<platform>` -> latest.yml text
//                         key `client-config` -> JSON { "minimalVersion": "x.y.z" }
//   R2 binding RELEASES:  object `<version>/<file>` -> installer artefact
//
// Publishing is done by scripts/publish-release.mjs (wrangler kv/r2 puts).

const PLATFORMS = new Set([
  "darwin-arm64",
  "darwin-x64",
  "windows-x64",
  "windows-arm64",
  "linux-x64",
  "linux-arm64",
]);

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

function normalizePlatform(raw) {
  // The desktop client sends darwin-aarch64 / windows-x86_64 style values.
  return raw.replace("-aarch64", "-arm64").replace("-x86_64", "-x64");
}

async function handleManifest(url, env) {
  const platform = normalizePlatform(url.searchParams.get("platform") || "");
  const channel = url.searchParams.get("channel") || "1";
  if (!PLATFORMS.has(platform) || (channel !== "1" && channel !== "3")) {
    return json({ code: 400, message: "unsupported platform or channel" }, 400);
  }
  const manifest = await env.MANIFESTS.get(`manifest:${channel}:${platform}`);
  if (!manifest) {
    return json({ code: 404, message: "no release published for this platform yet" }, 404);
  }
  return new Response(manifest, {
    status: 200,
    headers: { "content-type": "text/yaml", "cache-control": "no-store" },
  });
}

async function handleClientConfigs(env) {
  let minimalVersion = "0.0.0";
  try {
    const raw = await env.MANIFESTS.get("client-config");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed.minimalVersion === "string" && parsed.minimalVersion) {
        minimalVersion = parsed.minimalVersion;
      }
    }
  } catch {
    // A malformed config must never force-update anyone; fall back to no minimum.
    minimalVersion = "0.0.0";
  }
  return json({ code: 0, data: { configs: { forceUpdate: { minimalVersion } } } }, 200, {
    "cache-control": "no-store",
  });
}

async function handleReleaseFile(pathname, env, method) {
  if (!env.RELEASES) return json({ code: 404, message: "artefact storage not configured" }, 404);
  const match = pathname.match(/^\/releases\/([^/]+)\/([^/]+)$/);
  if (!match) return json({ code: 404, message: "not found" }, 404);
  const key = `${decodeURIComponent(match[1])}/${decodeURIComponent(match[2])}`;
  if (key.includes("..")) return json({ code: 400, message: "bad path" }, 400);
  const object = method === "HEAD" ? await env.RELEASES.head(key) : await env.RELEASES.get(key);
  if (!object) return json({ code: 404, message: "artefact not found" }, 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  headers.set("content-length", String(object.size));
  return new Response(method === "HEAD" ? null : object.body, { status: 200, headers });
}

const SUPABASE_URL = "https://aatqoxfmwnvkgkzjnchx.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable__372Z7W5fFUF2OSBUEHw7Q_7xL1r94S";

async function timedFetch(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function handleSupabaseHealth(env) {
  const supabaseUrl = env.SUPABASE_URL || SUPABASE_URL;
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY;
  const started = Date.now();
  let authStatus = 0;
  let restStatus = 0;
  try {
    const auth = await timedFetch(`${supabaseUrl}/auth/v1/health`, {
      headers: { apikey: publishableKey },
    });
    authStatus = auth.status;
  } catch {
    authStatus = 0;
  }
  try {
    const rest = await timedFetch(`${supabaseUrl}/rest/v1/profiles?select=id&limit=1`, {
      headers: { apikey: publishableKey, Authorization: `Bearer ${publishableKey}` },
    });
    restStatus = rest.status;
  } catch {
    restStatus = 0;
  }
  const ok = (authStatus >= 200 && authStatus < 300) || (restStatus >= 200 && restStatus < 300);
  return json(
    {
      code: ok ? 0 : 503,
      data: {
        ok,
        supabase: { authStatus, restStatus },
        latencyMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      },
    },
    ok ? 200 : 503,
    { "cache-control": "no-store" },
  );
}

const MARKETING_LOCALES = new Set(["en-US", "zh-CN", "ja-JP", "ko-KR", "ru-RU"]);

function handleMarketingTouch(request) {
  // PixCode runs no marketing campaigns yet. Return the client's expected
  // empty snapshot instead of a 404 so the app does not log a failed query
  // on every launch.
  const language = request.headers.get("x-client-language") || "en-US";
  return json(
    {
      code: 0,
      data: {
        server_time: Math.floor(Date.now() / 1000),
        language: MARKETING_LOCALES.has(language) ? language : "en-US",
        deliveries: [],
      },
    },
    200,
    { "cache-control": "no-store" },
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/v1/marketing/touch") {
      if (request.method !== "GET") return json({ code: 405, message: "method not allowed" }, 405);
      return handleMarketingTouch(request);
    }
    if (url.pathname === "/api/v1/marketing/touch/action") {
      if (request.method !== "POST") return json({ code: 405, message: "method not allowed" }, 405);
      return json({ code: 0 }, 200, { "cache-control": "no-store" });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ code: 405, message: "method not allowed" }, 405);
    }
    if (url.pathname === "/api/v1/releases/electron/manifest") {
      return handleManifest(url, env);
    }
    if (url.pathname === "/api/v1/client/configs") {
      return handleClientConfigs(env);
    }
    if (url.pathname.startsWith("/releases/")) {
      return handleReleaseFile(url.pathname, env, request.method);
    }
    if (url.pathname === "/api/health") {
      return json({ code: 0, data: { ok: true } });
    }
    if (url.pathname === "/api/supabase-health" || url.pathname === "/api/health/supabase") {
      return handleSupabaseHealth(env);
    }
    return json({ code: 404, message: "not found" }, 404);
  },
};
