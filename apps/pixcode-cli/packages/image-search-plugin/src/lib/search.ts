export type ImageSearchSource = "all" | "wikimedia" | "openverse";

export interface ImageSearchResultItem {
  title: string;
  url: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  mimeType?: string;
  license?: string;
  attribution?: string;
  source: "wikimedia" | "openverse";
  sourceUrl?: string;
}

export interface ImageSearchResponse {
  query: string;
  source: ImageSearchSource;
  count: number;
  results: ImageSearchResultItem[];
  warnings: string[];
}

export interface SearchImagesOptions {
  query: string;
  limit?: number;
  source?: ImageSearchSource;
  fetchImpl?: typeof globalThis.fetch;
  timeoutMs?: number;
}

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 15;
const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const USER_AGENT = "PixCode/1.0 (+https://pixcode.uthakkan.in)";
const SUPPORTED_IMAGE_MIME_PREFIX = "image/";
const UNSUPPORTED_FILE_PATTERN = /\.(?:djvu|flac|mp3|ogg|ogv|pdf|wav|webm)(?:$|[?#])/i;

function clampLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(limit)));
}

function stripHtmlTags(input: string | undefined): string | undefined {
  if (!input) return undefined;
  const cleaned = input
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function isSupportedImageUrl(url: string | undefined, mimeType?: string): url is string {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  if (UNSUPPORTED_FILE_PATTERN.test(parsed.pathname)) return false;
  if (mimeType && !mimeType.toLowerCase().startsWith(SUPPORTED_IMAGE_MIME_PREFIX)) return false;
  return true;
}

async function fetchJsonWithLimit<T>(
  url: string,
  fetchImpl: typeof globalThis.fetch,
  timeoutMs: number,
): Promise<T> {
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
  }
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_RESPONSE_BYTES) {
      throw new Error(`Response from ${new URL(url).hostname} exceeded size limit`);
    }
  }
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
    throw new Error(`Response body from ${new URL(url).hostname} exceeded ${MAX_RESPONSE_BYTES} bytes`);
  }
  return JSON.parse(text) as T;
}

interface WikimediaResponse {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        index?: number;
        imageinfo?: Array<{
          url?: string;
          thumburl?: string;
          width?: number;
          height?: number;
          mime?: string;
          descriptionurl?: string;
          extmetadata?: {
            Artist?: { value?: string };
            LicenseShortName?: { value?: string };
            ImageDescription?: { value?: string };
          };
        }>;
      }
    >;
  };
}

async function searchWikimedia(
  query: string,
  limit: number,
  fetchImpl: typeof globalThis.fetch,
  timeoutMs: number,
): Promise<ImageSearchResultItem[]> {
  const endpoint = new URL("https://commons.wikimedia.org/w/api.php");
  endpoint.searchParams.set("action", "query");
  endpoint.searchParams.set("generator", "search");
  endpoint.searchParams.set("gsrnamespace", "6");
  endpoint.searchParams.set("gsrsearch", query);
  endpoint.searchParams.set("gsrlimit", String(Math.min(limit * 2, 30)));
  endpoint.searchParams.set("prop", "imageinfo");
  endpoint.searchParams.set("iiprop", "url|size|mime|extmetadata");
  endpoint.searchParams.set("iiurlwidth", "800");
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("origin", "*");

  const payload = await fetchJsonWithLimit<WikimediaResponse>(
    endpoint.toString(),
    fetchImpl,
    timeoutMs,
  );
  const pages = Object.values(payload.query?.pages ?? {}).sort(
    (left, right) => (left.index ?? 999) - (right.index ?? 999),
  );
  const results: ImageSearchResultItem[] = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info || !isSupportedImageUrl(info.url, info.mime)) continue;
    const rawTitle = page.title?.replace(/^File:/i, "").replace(/\.[^.]+$/, "").trim();
    const description = stripHtmlTags(info.extmetadata?.ImageDescription?.value);
    const title = rawTitle || description || query;
    const attribution = stripHtmlTags(info.extmetadata?.Artist?.value);
    const license = stripHtmlTags(info.extmetadata?.LicenseShortName?.value);
    results.push({
      title,
      url: info.url,
      ...(isSupportedImageUrl(info.thumburl) ? { thumbnailUrl: info.thumburl } : {}),
      ...(typeof info.width === "number" ? { width: info.width } : {}),
      ...(typeof info.height === "number" ? { height: info.height } : {}),
      ...(info.mime ? { mimeType: info.mime } : {}),
      ...(license ? { license } : {}),
      ...(attribution ? { attribution } : {}),
      source: "wikimedia",
      ...(info.descriptionurl ? { sourceUrl: info.descriptionurl } : {}),
    });
    if (results.length >= limit) break;
  }
  return results;
}

interface OpenverseResponse {
  results?: Array<{
    title?: string;
    url?: string;
    thumbnail?: string;
    width?: number;
    height?: number;
    creator?: string;
    license?: string;
    license_version?: string;
    foreign_landing_url?: string;
  }>;
}

async function searchOpenverse(
  query: string,
  limit: number,
  fetchImpl: typeof globalThis.fetch,
  timeoutMs: number,
): Promise<ImageSearchResultItem[]> {
  const endpoint = new URL("https://api.openverse.org/v1/images/");
  endpoint.searchParams.set("q", query);
  endpoint.searchParams.set("page_size", String(limit));

  const payload = await fetchJsonWithLimit<OpenverseResponse>(
    endpoint.toString(),
    fetchImpl,
    timeoutMs,
  );
  const results: ImageSearchResultItem[] = [];
  for (const item of payload.results ?? []) {
    if (!isSupportedImageUrl(item.url)) continue;
    const license = item.license
      ? `${item.license.toUpperCase()}${item.license_version ? ` ${item.license_version}` : ""}`
      : undefined;
    results.push({
      title: item.title?.trim() || query,
      url: item.url,
      ...(isSupportedImageUrl(item.thumbnail) ? { thumbnailUrl: item.thumbnail } : {}),
      ...(typeof item.width === "number" ? { width: item.width } : {}),
      ...(typeof item.height === "number" ? { height: item.height } : {}),
      ...(license ? { license } : {}),
      ...(item.creator?.trim() ? { attribution: item.creator.trim() } : {}),
      source: "openverse",
      ...(item.foreign_landing_url ? { sourceUrl: item.foreign_landing_url } : {}),
    });
    if (results.length >= limit) break;
  }
  return results;
}

/** Searches public Wikimedia Commons and Openverse image catalogs over HTTPS without API keys. */
export async function searchImages(options: SearchImagesOptions): Promise<ImageSearchResponse> {
  const query = options.query.trim();
  if (!query) {
    throw new Error("Search query must be a non-empty string.");
  }
  const limit = clampLimit(options.limit);
  const source: ImageSearchSource = options.source ?? "all";
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const warnings: string[] = [];
  const merged: ImageSearchResultItem[] = [];
  const seenUrls = new Set<string>();
  const appendUnique = (items: ImageSearchResultItem[]) => {
    for (const item of items) {
      if (seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      merged.push(item);
      if (merged.length >= limit) break;
    }
  };

  if (source === "wikimedia" || source === "all") {
    try {
      appendUnique(await searchWikimedia(query, limit, fetchImpl, timeoutMs));
    } catch (error) {
      warnings.push(
        `Wikimedia Commons unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if ((source === "openverse" || (source === "all" && merged.length < limit))) {
    try {
      const remaining = limit - merged.length;
      if (remaining > 0) {
        appendUnique(await searchOpenverse(query, remaining, fetchImpl, timeoutMs));
      }
    } catch (error) {
      warnings.push(
        `Openverse unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (merged.length === 0 && warnings.length > 0) {
    throw new Error(`Image search failed (${warnings.join("; ")}).`);
  }

  return {
    query,
    source,
    count: merged.length,
    results: merged.slice(0, limit),
    warnings,
  };
}
