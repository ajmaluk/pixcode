import { resolve } from "node:path";

const DEFAULT_E2E_WEBDRIVER_REQUEST_TIMEOUT_MS = 30_000;
const MAX_E2E_WEBDRIVER_REQUEST_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_E2E_WEBDRIVER_REQUEST_RETRY_COUNT = 0;
const MAX_E2E_WEBDRIVER_REQUEST_RETRY_COUNT = 3;
const BG26_SPEC_MARKER = "conversation-session-background-subagent-rate-limit.test.ts";
const MODEL_SWITCH_RESTORE_REPRO_SPEC_MARKER =
  "conversation-session-model-switch-restore-repro.test.ts";
const BG25_SPEC_MARKER = "conversation-session-subagent-respond-to-coordinator.test.ts";
const I55_SPEC_MARKER = "conversation-session-thought-level-session-isolation.test.ts";
const REPLAY_MODEL_STREAM_IDLE_TIMEOUT_MS = 10_000;
const SSE_STALL_DIAGNOSTIC_SPEC_MARKER = "conversation-session-sse-stall-diagnostic.test.ts";
const SSE_STALL_DIAGNOSTIC_IDLE_TIMEOUT_MS = 1_000;
const REPLAY_PROXY_ISOLATED_SPEC_MARKERS = [BG25_SPEC_MARKER, I55_SPEC_MARKER] as const;
const MODEL_RETRY_DISABLED_SPEC_MARKERS = [
  BG26_SPEC_MARKER,
  MODEL_SWITCH_RESTORE_REPRO_SPEC_MARKER,
  // N05 only verifies the queue retention/explicit recovery of TurnError; the number of retry is an independent contract of N03/N04.
  // The default retry must be turned off to avoid the fixture consuming 500 once and then hanging on unmatched retry requests.
  "conversation-session-turn-error-queue-preserved.test.ts",
  // Cold recovery historical activity reuses the same 500 + accepted queue window and does not allow irrelevant retries
  // To keep the turn in streaming, the zero-retry isolation of N05 must be used.
  "conversation-session-turn-error-history-activity.test.ts",
] as const;
const MODEL_RETRY_MAX_RETRIES_ENV = "PIXCODE_MODEL_RETRY_MAX_RETRIES";
const HTTP_PROXY_ENV = "PIXCODE_HTTP_PROXY";
const NO_PROXY_ENV = "PIXCODE_NO_PROXY";

interface E2EWorkerNetworkEnvSnapshot {
  httpProxy: string | undefined;
  noProxy: string | undefined;
}

export function applyE2EWorkerModelRetryEnv(
  env: Record<string, string | undefined>,
  specs: string[],
  configuredMaxRetries: string | undefined,
): void {
  if (MODEL_RETRY_DISABLED_SPEC_MARKERS.some((marker) => workerSpecsContain(specs, marker))) {
    // Bug root cause: BG26 and model switching recovery regression only verify the original error of 429
    // terminal/UI/snapshot projection, but inherited the product default 10 network retries, resulting in projection case
    // At the same time, it assumes irrelevant backoff wait semantics. Only these workers disable retry; other workers restore their pre-start configuration.
    env[MODEL_RETRY_MAX_RETRIES_ENV] = "0";
    return;
  }

  if (configuredMaxRetries === undefined) {
    delete env[MODEL_RETRY_MAX_RETRIES_ENV];
  } else {
    env[MODEL_RETRY_MAX_RETRIES_ENV] = configuredMaxRetries;
  }
}

export function applyE2EWorkerReplayProxyEnv(
  env: Record<string, string | undefined>,
  specs: string[],
  replayBaseUrl: string,
  configuredEnv: E2EWorkerNetworkEnvSnapshot,
): void {
  if (REPLAY_PROXY_ISOLATED_SPEC_MARKERS.some((marker) => workerSpecsContain(specs, marker))) {
    // Bug root cause: BG25’s parent continuation and I55’s title/main concurrent requests have been reproduced
    // The global fetch has issued network.started, but the physical request has stalled before the first packet of the local replay server.
    // Only these two workers use independent ProxyAgent channels; BG26 will get stuck notification on this channel.
    // Therefore, the default direct connection is still maintained, and the isolation policy cannot be spread to other cases.
    env[HTTP_PROXY_ENV] = replayBaseUrl;
    env[NO_PROXY_ENV] = "";
    return;
  }

  restoreEnvValue(env, HTTP_PROXY_ENV, configuredEnv.httpProxy);
  restoreEnvValue(env, NO_PROXY_ENV, configuredEnv.noProxy);
}

export function resolveE2EWorkerModelStreamIdleTimeoutMs(specs: string[]): number | undefined {
  if (workerSpecsContain(specs, SSE_STALL_DIAGNOSTIC_SPEC_MARKER)) {
    // Diagnosis reason: This case must keep the socket open and no longer send events, and then the real
    // model-stream idle watchdog triggers recovery; only shortens the current worker to avoid five cutoffs
    // The default waiting time for production is 600s, and the test threshold cannot be written into the product configuration.
    return SSE_STALL_DIAGNOSTIC_IDLE_TIMEOUT_MS;
  }
  if (!REPLAY_PROXY_ISOLATED_SPEC_MARKERS.some((marker) => workerSpecsContain(specs, marker))) {
    return undefined;
  }

  // Bug root cause: The capture waiting limit of BG25 and I55 is 60s, while the product default SSE first packet idle timeout is
  // 600s; when a certain parent/child concurrent request in local replay occasionally stops before physical sending, the case will fail first.
  // The runtime has not yet received an abort/retry opportunity. Only shorten the barrier of the reproduced worker, leaving the hanging attempt
  // Retry after bounded release; other E2Es will not be changed, and the production configuration will not be entered.
  return REPLAY_MODEL_STREAM_IDLE_TIMEOUT_MS;
}

export function resolveE2EWebDriverRequestLimits(overrides: {
  retryCount?: string;
  timeoutMs?: string;
}): { retryCount: number; timeoutMs: number } {
  return {
    retryCount: resolveBoundedInteger(
      overrides.retryCount,
      DEFAULT_E2E_WEBDRIVER_REQUEST_RETRY_COUNT,
      0,
      MAX_E2E_WEBDRIVER_REQUEST_RETRY_COUNT,
    ),
    timeoutMs: resolveBoundedInteger(
      overrides.timeoutMs,
      DEFAULT_E2E_WEBDRIVER_REQUEST_TIMEOUT_MS,
      1,
      MAX_E2E_WEBDRIVER_REQUEST_TIMEOUT_MS,
    ),
  };
}

function resolveBoundedInteger(
  value: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (!value?.trim()) {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum) {
    return fallback;
  }
  return Math.min(parsed, maximum);
}

function restoreEnvValue(
  env: Record<string, string | undefined>,
  key: string,
  value: string | undefined,
): void {
  if (value === undefined) {
    delete env[key];
  } else {
    env[key] = value;
  }
}

export function workerSpecsContain(specs: string[], marker: string): boolean {
  return specs.some((spec) => spec.includes(marker));
}

export function resolveE2EWorkerChromiumProfileDir(rootDir: string, cid: string): string {
  const safeCid = cid.replace(/[^a-zA-Z0-9._-]/gu, "-");
  return resolve(rootDir, safeCid || "worker");
}

export function replaceChromeUserDataDirArg(args: string[], profileDir: string): string[] {
  return [
    ...args.filter((arg) => !arg.startsWith("--user-data-dir=")),
    `--user-data-dir=${profileDir}`,
  ];
}
