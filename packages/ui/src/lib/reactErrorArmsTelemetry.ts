import {
  redactTelemetryText,
  type ArmsCustomEventPayload,
  type IPlatformService,
} from "@pixcode/shared";
import { logger } from "@/logger.js";

/** ARMS custom event name: rendering layer exception captured by React error boundary */
export const REACT_ERROR_ARMS_EVENT_NAME = "perf_react_error";
/** ARMS business group */
export const REACT_ERROR_ARMS_GROUP = "react_error";

/**
 * stack/componentStack truncation upper limit.
 * Reason: The React component stack and error stack may be very long, and ARMS single fields that are too long will be truncated/rejected.
 * Actively truncate to the upper limit to ensure that the key head (the most recent error component) will definitely go up.
 */
export const REACT_ERROR_STACK_MAX_LEN = 4000;

type ArmsReporter = Pick<IPlatformService, "reportArmsCustomEvent">;

let armsReporter: ArmsReporter | null = null;

/**
 * Inject ARMS reporter.
 *
 * Note: It must be injected before the renderer entry createRoot and cannot rely on the effect of Root.
 * Because the responsibility of the root-level AppErrorBoundary is to prevent the Root's own rendering from crashing - if the reporter leaves
 * Root effect injection, when Root crashes in the first frame, the effect is never executed, and root-level errors are still lost.
 */
export function setReactErrorArmsReporter(reporter: ArmsReporter | null): void {
  armsReporter = reporter;
}

export function clearReactErrorArmsReporterForTest(): void {
  armsReporter = null;
}

/**
 * The reported copy must be desensitized first: rendering layer stack and componentStack Carry it on desktop `file:///Users/<username>/...`
 * Path, error.message may also take the workspace path or user content. Commonly used with ARMS to automatically collect exception events
 * `redactTelemetryText`; local log and fallback recovery continue to use the original value. Truncation still retains the upper limit of 4000,
 * It is guaranteed that the most recently thrown error component will be uploaded.
 */
function redactStack(value: string): string {
  return redactTelemetryText(value, { maxLength: REACT_ERROR_STACK_MAX_LEN });
}

function buildReactErrorArmsPayload(params: {
  error: Error;
  componentStack: string;
  scope?: string;
}): ArmsCustomEventPayload {
  const errorStack = params.error.stack ? redactStack(params.error.stack) : undefined;
  const componentStack = params.componentStack ? redactStack(params.componentStack) : undefined;
  return {
    name: REACT_ERROR_ARMS_EVENT_NAME,
    group: REACT_ERROR_ARMS_GROUP,
    value: 1,
    properties: {
      error_name: params.error.name,
      error_message: redactTelemetryText(params.error.message),
      error_stack: errorStack || undefined,
      component_stack: componentStack || undefined,
      // The root-level boundary has no scope and is uniformly recorded as app; the scoped boundary uses its own scope to distinguish sidebar/chat/settings, etc.
      boundary_scope: params.scope ?? "app",
    },
  };
}

/**
 * Report exceptions captured by React error boundaries to ARMS RUM.
 *
 * Background: React error boundary intercepts subtree rendering exceptions and prevents them from bubbling up to window.onerror.
 * The Browser RUM SDK relies on window.onerror / unhandledrejection to automatically collect.
 * Therefore, errors captured at the boundary are completely invisible to RUM by default and can only rely on local logs. Forward it here to
 * The same ARMS custom event channel as perf_crash fills this blind spot.
 */
export function reportReactErrorToArms(params: {
  error: Error;
  componentStack: string;
  scope?: string;
}): void {
  if (!armsReporter) {
    return;
  }

  try {
    const payload = buildReactErrorArmsPayload(params);
    void Promise.resolve(armsReporter.reportArmsCustomEvent(payload)).catch((error) => {
      // Reason: ARMS is an observation link, and the error boundary fallback recovery process must not be interrupted due to point burying failure.
      logger.warn("[react-error] ARMS custom event reporting failed", {
        scope: params.scope ?? "app",
        error: error instanceof Error ? error.message : String(error),
      });
    });
  } catch (error) {
    logger.warn("[react-error] ARMS custom event reporting exception", {
      scope: params.scope ?? "app",
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
