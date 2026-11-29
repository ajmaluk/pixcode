import { readFile } from "node:fs/promises";
import { arch as readOsArch, homedir, release as readOsRelease } from "node:os";
import { join } from "node:path";
import {
  buildPixCodeSourceHeadersFromContext,
  resolveRuntimePixCodeEndpointOrigin,
  resolveRuntimePixCodeEnv,
  PIXCODE_APP_VERSION_ENV,
} from "@pixcode/shared";
import {
  resolveClientLanguageForHeaders,
  type ModelProviderSourceTitle,
} from "./model-config.js";

const PIXCODE_DATA_BASE_DIR_ENV_KEY = "PIXCODE_DATA_BASE_DIR";
const cachedDeviceMidByStateFile = new Map<string, string>();

interface CreateProviderEndpointRoutingSourceHeadersOptions {
  appVersion?: string;
  env?: NodeJS.ProcessEnv;
  sourceTitle?: ModelProviderSourceTitle;
}

export async function createProviderEndpointRoutingSourceHeaders(
  options: CreateProviderEndpointRoutingSourceHeadersOptions = {},
): Promise<Record<string, string>> {
  const env = options.env ?? process.env;
  const deviceMid = await readExistingDeviceMid(resolveTelemetryStateFile(env));
  return buildPixCodeSourceHeadersFromContext({
    appVersion: env[PIXCODE_APP_VERSION_ENV] ?? options.appVersion,
    arch: readOsArch(),
    // The same value rules as model requests: first recognize the interface language issued by Desktop, and then fall back to Intl.
    clientLanguage: resolveClientLanguageForHeaders(env) ?? "unknown",
    clientTimezone: resolveClientTimezone(),
    deviceMid,
    endpointOrigin: resolveRuntimePixCodeEndpointOrigin(env),
    osVersion: readOsRelease(),
    platform: process.platform,
    releaseChannel: resolveRuntimePixCodeEnv(env),
    sourceTitle: options.sourceTitle ?? "cli",
  });
}

function resolveClientTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function resolveTelemetryStateFile(env: NodeJS.ProcessEnv): string {
  const dataBaseDir = env[PIXCODE_DATA_BASE_DIR_ENV_KEY]?.trim() || homedir();
  return join(dataBaseDir, ".pixcode", "v2", "telemetry-state.json");
}

async function readExistingDeviceMid(
  stateFile: string,
): Promise<string | undefined> {
  const cached = cachedDeviceMidByStateFile.get(stateFile);
  if (cached) {
    return cached;
  }

  try {
    const parsed = JSON.parse(await readFile(stateFile, "utf8")) as {
      deviceMid?: unknown;
    };
    if (typeof parsed.deviceMid !== "string") {
      return undefined;
    }

    const deviceMid = parsed.deviceMid.trim();
    if (!deviceMid || !/^[\x20-\x7e]+$/.test(deviceMid)) {
      return undefined;
    }

    cachedDeviceMidByStateFile.set(stateFile, deviceMid);
    return deviceMid;
  } catch {
    // deviceMid is managed by Desktop telemetry; Agent only asynchronously reuses existing values ​​and does not create or modify device identities.
    return undefined;
  }
}
