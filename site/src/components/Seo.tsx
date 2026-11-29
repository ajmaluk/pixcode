import { useEffect } from "react";
import type { RouteMeta } from "../data/site";

const SITE_URL = "https://pixcode.uthakkan.in";

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertJsonLd(id: string, data: unknown) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("script");
    el.id = id;
    (el as HTMLScriptElement).type = "application/ld+json";
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

/**
 * Client-side SEO sync for SPA navigations. For the first paint, the same
 * values are already baked into the prerendered HTML by scripts/prerender.mjs.
 */
export default function Seo({
  meta,
  canonicalPath,
  jsonLd,
}: {
  meta: RouteMeta;
  canonicalPath: string;
  jsonLd?: { id: string; data: unknown }[];
}) {
  useEffect(() => {
    document.title = meta.title;
    upsertMeta("name", "description", meta.description);
    if (meta.noindex) {
      upsertMeta("name", "robots", "noindex, nofollow");
    } else {
      upsertMeta("name", "robots", "index, follow");
      let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!link) {
        link = document.createElement("link");
        link.rel = "canonical";
        document.head.appendChild(link);
      }
      link.href = SITE_URL + canonicalPath;
    }
    // Open Graph / Twitter
    upsertMeta("property", "og:title", meta.title);
    upsertMeta("property", "og:description", meta.description);
    upsertMeta("property", "og:url", SITE_URL + canonicalPath);
    upsertMeta("name", "twitter:title", meta.title);
    upsertMeta("name", "twitter:description", meta.description);
    if (jsonLd) {
      jsonLd.forEach(({ id, data }) => upsertJsonLd(id, data));
    }
  }, [meta.title, meta.description, meta.noindex, canonicalPath, jsonLd]);
  return null;
}

export { SITE_URL };
