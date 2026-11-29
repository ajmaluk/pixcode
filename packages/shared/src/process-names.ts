const PIXCODE_PROCESS_PREFIX = "pixcode";
const MAX_PROCESS_NAME_SEGMENT_LENGTH = 24;

function sanitizeProcessNameSegment(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, MAX_PROCESS_NAME_SEGMENT_LENGTH);
}

function joinPixCodeProcessName(...segments: Array<string | null | undefined>): string {
  const sanitizedSegments = segments
    .map((segment) => sanitizeProcessNameSegment(segment))
    .filter((segment): segment is string => Boolean(segment));
  return [PIXCODE_PROCESS_PREFIX, ...sanitizedSegments].join("-");
}

function pickWorkspaceTag(workspacePath: string | null | undefined): string | undefined {
  const trimmedPath = workspacePath?.trim();
  if (!trimmedPath) {
    return undefined;
  }

  const parts = trimmedPath.split(/[\\/]+/).filter(Boolean);
  return parts.at(-1) ?? trimmedPath;
}

export function formatPixCodeMainProcessName(): string {
  return joinPixCodeProcessName("main");
}

export function formatPixCodeGpuProcessName(): string {
  return joinPixCodeProcessName("gpu");
}

export function formatPixCodeHostProcessName(label?: string): string {
  return joinPixCodeProcessName("host", label);
}

export function formatPixCodeRendererProcessName(windowTitle?: string): string {
  const normalizedTitle = windowTitle?.trim();
  if (!normalizedTitle || normalizedTitle === "PixCode") {
    return joinPixCodeProcessName("renderer", "main");
  }

  if (normalizedTitle === "Resource Manager") {
    return joinPixCodeProcessName("renderer", "resource-manager");
  }

  const remoteWindowPrefix = "PixCode - ";
  if (normalizedTitle.startsWith(remoteWindowPrefix)) {
    return joinPixCodeProcessName(
      "renderer",
      "remote",
      normalizedTitle.slice(remoteWindowPrefix.length),
    );
  }

  return joinPixCodeProcessName("renderer", normalizedTitle);
}

export function formatPixCodeAgentProcessName(provider: string, workspacePath?: string): string {
  return joinPixCodeProcessName("agent", provider, pickWorkspaceTag(workspacePath));
}

export function formatPixCodeUtilityProcessName(name?: string, type = "utility"): string {
  return joinPixCodeProcessName(type, name);
}
