const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy":
    // The only inline script is the fixed classList bootstrap injected by site/scripts/prerender.mjs.
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'sha256-ZnYJX5ypMaaAhxxWhSEjbMkhO2A9yPmbzEQH3LFaITA='; font-src 'self'; connect-src 'self' https://aatqoxfmwnvkgkzjnchx.supabase.co https://api.github.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function cacheControl(path) {
  if (path.endsWith(".html")) return "public, max-age=0, must-revalidate";
  if (path.endsWith(".png")) return "public, max-age=31536000, immutable";
  if (path.endsWith(".txt") || path.endsWith(".xml")) return "public, max-age=3600";
  return "public, max-age=3600";
}

function decodeBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function readAsset(env, key) {
  const raw = await env.SITE_KV.get(key);
  if (!raw) return null;
  const asset = JSON.parse(raw);
  if (Array.isArray(asset.parts)) {
    const chunks = [];
    let total = 0;
    for (const partKey of asset.parts) {
      const partRaw = await env.SITE_KV.get(partKey);
      if (!partRaw) return null;
      const part = JSON.parse(partRaw);
      const bytes = decodeBase64(part.base64);
      chunks.push(bytes);
      total += bytes.length;
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.length;
    }
    return { contentType: asset.contentType, body };
  }
  return { contentType: asset.contentType, body: decodeBase64(asset.base64) };
}

function responseFor(request, asset, path, status = 200) {
  const headers = new Headers(SECURITY_HEADERS);
  headers.set("Content-Type", asset.contentType);
  headers.set("Cache-Control", cacheControl(path));
  return new Response(request.method === "HEAD" ? null : asset.body, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/home") {
      return Response.redirect(new URL("/", url).toString(), 301);
    }

    if (path.endsWith(".html") && path !== "/404.html") {
      const clean = path === "/index.html" ? "/" : path.slice(0, -5);
      return Response.redirect(new URL(clean + url.search, url).toString(), 308);
    }

    const key = path === "/" ? "/index.html" : path.includes(".") ? path : `${path}.html`;
    const asset = await readAsset(env, key);
    if (asset) return responseFor(request, asset, key);

    const notFound = await readAsset(env, "/404.html");
    if (notFound) return responseFor(request, notFound, "/404.html", 404);
    return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
  },
};
