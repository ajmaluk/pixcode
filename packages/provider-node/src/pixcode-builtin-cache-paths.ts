import { createHash } from "node:crypto";
import { join } from "node:path";

export function resolvePixCodeBuiltinClientPlatform(): string {
  const target = process.platform === "win32" ? "windows" : process.platform;
  const arch =
    process.arch === "arm64" ? "aarch64" : process.arch === "x64" ? "x86_64" : process.arch;
  return `${target}-${arch}`;
}

export interface PixCodeBuiltinCachePathOptions {
  readonly environmentConfigRoot: string;
  readonly platform: string;
  readonly appVersion: string;
  readonly pixcodeEndpointOrigin: string;
}

export interface PixCodeBuiltinCachePaths {
  readonly activeFilePath: string;
  readonly controlFilePath: string;
}

/** Isolates Active/LKG by platform and app version; the path itself defines the compatibility scope. */
export function resolvePixCodeBuiltinCachePaths(
  options: PixCodeBuiltinCachePathOptions,
): PixCodeBuiltinCachePaths {
  const platform = normalizeSegment(options.platform, "platform");
  const appVersion = normalizeSegment(options.appVersion, "appVersion");
  const endpointKey = createPixCodeBuiltinEndpointKey(options.pixcodeEndpointOrigin);
  const directory = join(
    options.environmentConfigRoot,
    "runtime",
    "provider",
    platform,
    appVersion,
    endpointKey,
  );
  return {
    activeFilePath: join(directory, "pixcode-builtin.json"),
    controlFilePath: join(directory, "pixcode-builtin-refresh.json"),
  };
}

/** Normalizes the PixCode control-plane origin and maps it to a safe, stable cache path segment with negligible collision risk. */
export function createPixCodeBuiltinEndpointKey(pixcodeEndpointOrigin: string): string {
  const normalized = normalizePixCodeBuiltinEndpointOrigin(pixcodeEndpointOrigin);
  const digest = createHash("sha256").update(normalized).digest("hex").slice(0, 32);
  return `endpoint-${digest}`;
}

export function normalizePixCodeBuiltinEndpointOrigin(value: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error("PixCode Built-in Endpoint Origin cannot be empty");
  const url = new URL(normalized);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("PixCode Built-in Endpoint Origin only supports HTTP(S)");
  }
  return url.origin;
}

function normalizeSegment(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized || normalized === "." || normalized === ".." || /[\\/]/u.test(normalized)) {
    throw new Error(`PixCode Built-in ${name} is not a valid path segment`);
  }
  return normalized;
}
