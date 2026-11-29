import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PixCodeStdioTapDevState } from "@pixcode/shared";
import { getAppConfigDir } from "#src/paths.js";
import { isEffectiveDevelopmentNodeEnv } from "#src/runtime-tools/nodeEnv.js";

interface PixCodeStdioTapStateFile {
  enabled?: boolean;
}

export function isPixCodeStdioTapDevVisible(): boolean {
  return isEffectiveDevelopmentNodeEnv();
}

export function getPixCodeStdioTapDevDir(): string {
  return join(getAppConfigDir(), "dev");
}

export function getPixCodeStdioTapDevLogDir(): string {
  return join(getPixCodeStdioTapDevDir(), "stdio-traffic");
}

export function getPixCodeStdioTapDevStatePath(): string {
  return join(getPixCodeStdioTapDevDir(), "pixcode-stdio-tap.json");
}

function readStateFile(path: string): PixCodeStdioTapStateFile {
  if (!existsSync(path)) {
    return {};
  }

  try {
    const parsed = JSON.parse(readFileSync(path, "utf-8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as PixCodeStdioTapStateFile) : {};
  } catch {
    return {};
  }
}

export function readPixCodeStdioTapDevState(): PixCodeStdioTapDevState {
  const visible = isPixCodeStdioTapDevVisible();
  const statePath = getPixCodeStdioTapDevStatePath();
  const fileState = readStateFile(statePath);
  return {
    enabled: visible && fileState.enabled === true,
    visible,
    logDir: getPixCodeStdioTapDevLogDir(),
    statePath,
  };
}

export function setPixCodeStdioTapDevEnabled(enabled: boolean): PixCodeStdioTapDevState {
  const visible = isPixCodeStdioTapDevVisible();
  const statePath = getPixCodeStdioTapDevStatePath();
  mkdirSync(getPixCodeStdioTapDevDir(), { recursive: true });
  writeFileSync(
    statePath,
    `${JSON.stringify(
      {
        // The development stdio packet capture is a high-frequency original protocol frame, and the bypass file can only be written through an explicit switch to avoid accidentally entering the production log.
        enabled: visible && enabled,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
  return readPixCodeStdioTapDevState();
}
