#!/usr/bin/env node
// Prerenders every route to a static HTML file (SSG) and copies the static
// assets that must ship untouched alongside the app.
//
// Output layout (Cloudflare Pages resolves clean URLs automatically, e.g.
// /downloads -> downloads.html):
//   dist/index.html          /
//   dist/<route>.html        flat routes
//   dist/plugins/<slug>.html plugin detail pages
//   dist/404.html            not-found page (also used by the SPA fallback)
import { build } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.dirname(here);
const dist = path.join(appRoot, "dist");

// ── vite build (client + SSR entry) ─────────────────────────────────────
await build({ root: appRoot, logLevel: "info" });
await build({
  root: appRoot,
  logLevel: "info",
  build: { outDir: "dist-ssr", ssr: "src/ssr.tsx", emptyOutDir: true },
});

const ssr = await import(path.join(appRoot, "dist-ssr", "ssr.js"));
const { App, ROUTES, FAQ_ITEMS, PLUGINS, pluginMeta } = ssr;

const routes = [
  { path: "/", file: "index.html" },
  { path: "/downloads", file: "downloads.html" },
  { path: "/plugins", file: "plugins.html" },
  { path: "/models", file: "models.html" },
  { path: "/pricing", file: "pricing.html" },
  { path: "/faq", file: "faq.html" },
  { path: "/changelog", file: "changelog.html" },
  { path: "/docs", file: "docs.html" },
  { path: "/terms", file: "terms.html" },
  { path: "/privacy", file: "privacy.html" },
  { path: "/404", file: "404.html", noindex: true },
  ...PLUGINS.map((p) => ({ path: `/plugins/${p.slug}`, file: `plugins/${p.slug}.html` })),
];

// ── template from the built index.html ───────────────────────────────────
const builtIndex = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const assetTags = [
  ...builtIndex.matchAll(
    /<link[^>]+rel="stylesheet"[^>]*>|<script[^>]+src="[^"]+"[^>]*><\/script>/g,
  ),
]
  .map((m) => m[0])
  .join("\n    ");

const HEAD_BASE = `    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0b0b0d" />
    <meta name="color-scheme" content="dark" />
    <link rel="icon" sizes="512x512" href="/icon-512.png" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta property="og:type" content="website" />
    <meta property="og:image" content="https://pixcode.uthakkan.in/og.png" />
    <meta name="twitter:image" content="https://pixcode.uthakkan.in/og.png" />
    <meta property="og:site_name" content="PixCode" />`;

function metaFor(routePath) {
  if (ROUTES[routePath]) return ROUTES[routePath];
  const plugin = PLUGINS.find((p) => `/plugins/${p.slug}` === routePath);
  if (plugin) return pluginMeta(plugin.name, plugin.tagline);
  return { title: "PixCode", description: "AI agent for work and code" };
}

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function jsonLdFor(routePath) {
  if (routePath === "/") {
    return `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "PixCode",
      operatingSystem: "macOS 13+, Windows, Linux",
      applicationCategory: "DeveloperApplication",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      description: ROUTES["/"].description,
      author: { "@type": "Person", name: "Muhammed Ajmal U K (UTHAKKAN)" },
      license: "https://opensource.org/licenses/Apache-2.0",
      url: "https://github.com/ajmaluk/pixcode",
    })}</script>`;
  }
  if (routePath.startsWith("/plugins")) {
    const crumbs = [
      { name: "PixCode", url: "https://pixcode.uthakkan.in/" },
      { name: "Plugins", url: "https://pixcode.uthakkan.in/plugins" },
    ];
    if (routePath !== "/plugins") {
      crumbs.push({
        name: routePath.split("/").pop(),
        url: "https://pixcode.uthakkan.in" + routePath,
      });
    }
    return `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: c.name,
        item: c.url,
      })),
    })}</script>`;
  }
  if (routePath === "/faq") {
    return `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    })}</script>`;
  }
  return "";
}

// ── render each route ────────────────────────────────────────────────────
for (const route of routes) {
  const markup = renderToStaticMarkup(
    createElement(StaticRouter, { location: route.path }, createElement(App)),
  );
  const meta = metaFor(route.path);
  const robots = meta.noindex
    ? '<meta name="robots" content="noindex, nofollow" />'
    : `<link rel="canonical" href="https://pixcode.uthakkan.in${route.path}" />`;
  const html = `<!doctype html>
<html lang="en">
  <head>
${HEAD_BASE}
    <title>${esc(meta.title)}</title>
    <meta name="description" content="${esc(meta.description)}" />
    ${robots}
    <meta property="og:title" content="${esc(meta.title)}" />
    <meta property="og:description" content="${esc(meta.description)}" />
    <meta property="og:url" content="https://pixcode.uthakkan.in${route.path}" />
    <meta name="twitter:title" content="${esc(meta.title)}" />
    <meta name="twitter:description" content="${esc(meta.description)}" />
    ${jsonLdFor(route.path)}
    ${assetTags}
  </head>
  <body>
    <div id="root">${markup}</div>
    <script>
      document.documentElement.classList.add("js");
    </script>
  </body>
</html>
`;
  const out = path.join(dist, route.file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log("prerendered", route.path, "->", route.file);
}

// ── copy untouched static assets ─────────────────────────────────────────
const siteRoot = appRoot;
const copies = [
  ["favicon.ico", "favicon.ico"],
  ["icon-64.png", "icon-64.png"],
  ["icon-512.png", "icon-512.png"],
  ["apple-touch-icon.png", "apple-touch-icon.png"],
  ["og.png", "og.png"],
  ["robots.txt", "robots.txt"],
  ["_headers", "_headers"],
  ["_redirects", "_redirects"],
  ["account.html", "account.html"],
  ["account.js", "account.js"],
  ["google83f8616f6a5b1974.html", "google83f8616f6a5b1974.html"],
  ["plugins/marketplace.json", "plugins/marketplace.json"],
  ["en/rewards.html", "en/rewards.html"],
];
fs.mkdirSync(path.join(dist, "plugins", "icons"), { recursive: true });
const iconsDir = path.join(siteRoot, "plugins", "icons");
for (const icon of fs.readdirSync(iconsDir)) {
  fs.copyFileSync(path.join(iconsDir, icon), path.join(dist, "plugins", "icons", icon));
}
for (const [src, dst] of copies) {
  fs.mkdirSync(path.dirname(path.join(dist, dst)), { recursive: true });
  fs.copyFileSync(path.join(siteRoot, src), path.join(dist, dst));
}

// ── sitemap with clean URLs ──────────────────────────────────────────────
const today = new Date().toISOString().slice(0, 10);
// Derive from the same route table as the prerender so a new page is never missing here.
const urls = routes.filter((route) => !route.noindex).map((route) => route.path);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>https://pixcode.uthakkan.in${u}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(path.join(dist, "sitemap.xml"), sitemap);

// Guard: download buttons must point at versioned release assets, never the release page.
const releaseVersion = JSON.parse(
  fs.readFileSync(path.join(appRoot, "..", "package.json"), "utf8"),
).version;
const downloadsHtml = fs.readFileSync(path.join(dist, "downloads.html"), "utf8");
for (const asset of [
  "mac-arm64.dmg",
  "mac-x64.dmg",
  "win-x64.exe",
  "win-arm64.exe",
  "linux-x86_64.AppImage",
  "linux-amd64.deb",
  "linux-x86_64.rpm",
]) {
  const url = `releases/download/v${releaseVersion}/PixCode-${releaseVersion}-${asset}`;
  if (!downloadsHtml.includes(url)) {
    throw new Error(`Download page is missing direct release asset: ${url}`);
  }
}
if (!downloadsHtml.includes(`releases/download/v${releaseVersion}/SHA256SUMS.txt`)) {
  throw new Error("Download page is missing the SHA-256 checksum file link");
}
if (!downloadsHtml.includes(`v${releaseVersion}`)) {
  throw new Error(`Download page is missing visible release version label: v${releaseVersion}`);
}

console.log("dist ready:", routes.length, "routes + static assets");
