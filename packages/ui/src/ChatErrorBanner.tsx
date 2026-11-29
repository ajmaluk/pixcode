import { resolveRequestSecurityErrorMessageId } from "@/request-security-edition/errors.js";
import { getRemoteConnectionFailureCode } from "@/lib/remoteWorkspaceServiceError.js";
import { formatRemoteConnectionError } from "@/lib/remoteConnectionPresentation.js";
import { CodingPlanEntryButton } from "@/settings/CodingPlanEntryButton.js";
/**
 * ChatErrorBanner — error prompt component
 *
 * Display errors in the PixCode Agent link, with traceId for easy troubleshooting.
 */
import { useState } from "react";
import {
  MEDIA_BUDGET_CURRENT_ATTACHMENT_TOO_LARGE_ERROR_CODE,
  MEDIA_BUDGET_CURRENT_IMAGE_TOO_LARGE_ERROR_CODE,
  MEDIA_BUDGET_CURRENT_VIDEO_TOO_LARGE_ERROR_CODE,
} from "@pixcode/shared";
import {
  TID_CHAT_ERROR_DETAILS_BUTTON,
  TID_CHAT_ERROR_BANNER,
  TID_CHAT_ERROR_HOOK_ICON,
} from "@pixcode/shared/test-ids";
import { AnchorIcon, InfoIcon, RocketIcon, SettingsIcon, X } from "lucide-react";
import { usePixCodeIntl } from "./i18n/IntlProvider.js";
import type { IntlInstance } from "./i18n/IntlProvider.js";
import { Button } from "./components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog.js";
import { cn } from "./components/lib/utils.js";
import { toast } from "./components/ui/toast.js";
import { useFeedbackStore } from "@/feedback/feedbackStore.js";
import { getProviderBusinessErrorMessageId } from "@/lib/providerBusinessError.js";
import { buildErrorFeedbackDescription } from "@/lib/errorFeedbackDraft.js";
import {
  isSuspiciousEmptyModelResultMessage,
  resolveOffPeakTicketExpiredBusinessCode,
  resolveRequestVerificationBusinessCode,
} from "@/lib/providerBusinessError.js";
import type { PixCodeUiError } from "@/lib/pixcodeUiError.js";

const HISTORICAL_MODEL_UNAVAILABLE_MESSAGES = [
  "The model used by the historical task is no longer available",
  "The model used by this historical task is no longer available",
];

const LOCALIZED_ERROR_CODES = new Set([
  "TASK_OWNED_BY_OTHER_HOST",
  "STALE_TASK_OWNER_COMMAND",
  "NO_ACTIVE_TASK_OWNER",
  "OWNER_COMMAND_FAILED",
  MEDIA_BUDGET_CURRENT_ATTACHMENT_TOO_LARGE_ERROR_CODE,
  MEDIA_BUDGET_CURRENT_IMAGE_TOO_LARGE_ERROR_CODE,
  MEDIA_BUDGET_CURRENT_VIDEO_TOO_LARGE_ERROR_CODE,
  // The service layer error message is a cross-process message and cannot be used as the final UI language source.
  // If the historical mission model is unavailable, it must be localized according to the stable code to prevent the English interface from displaying Chinese prompts.
  "PIXCODE_RUNTIME_MODEL_UNAVAILABLE",
  "PIXCODE_TEAM_PLAN_MEMBER_REQUIRED",
]);

const MODEL_CONFIG_MISSING_CODES = new Set([
  "model_config_missing",
  "MODEL_CONFIG_MISSING",
  "ModelConfigMissing",
]);

// Directory error codes in the Core modeling phase (paths such as subagents, target continuations, etc. that are not admitted before sending will still be generated).
// Bug root cause: Provider was removed from the shelves after the trial package expired. This type of TurnError once removed the Registry internal copywriting
// "Provider: account:pixcode-start-plan" does not exist in the Provider Registry and is displayed to the user as it is.
// The localization copy of "The current model is no longer available, please select again" is reused according to the stable code and the internal implementation is no longer revealed.
const MODEL_NOT_IN_REGISTRY_CODES = new Set(["provider_not_found", "model_not_found"]);

/** Is the projection error just a Core-side expression of the fact that the session model is not in the Registry? */
export function isModelNotInRegistryError(error: Pick<PixCodeUiError, "code">): boolean {
  return Boolean(error.code && MODEL_NOT_IN_REGISTRY_CODES.has(error.code));
}

function isModelConfigMissingError(error: Pick<PixCodeUiError, "code" | "message">): boolean {
  // Bugfix: When the registry is empty before sending on the desktop, the agent will return the CLI config and throw Model config is missing.
  // The real reason is that "there is currently no available model" and the CLI configuration path cannot be directly exposed to desktop users.
  // Here we only identify based on structured code to avoid readable messages that wrap errors such as UNKNOWN/SEND_FAILED.
  // If it happens to contain the same text, it will be misjudged, and diagnostic entrances such as copying and feedback will be hidden.
  return Boolean(error.code && MODEL_CONFIG_MISSING_CODES.has(error.code));
}

function parseClaudeUnknownCommandMessage(message: string): {
  command: string;
  args?: string;
} | null {
  const match = message.match(/Claude Code 未知命令\s+(\S+?)(?:（参数：([^）]+)）)?。/u);
  if (!match?.[1]) {
    return null;
  }

  return {
    command: match[1],
    ...(match[2]?.trim() ? { args: match[2].trim() } : {}),
  };
}

/**
 * Missing mockup banner with wording target. The model directory of the remote workspace comes from the remote Registry, but after the local configuration is saved
 * It will be automatically delivered to the remote end by Provisioning, so only the wording is distinguished, and the configuration/upgrade action always points to the local machine.
 */
export type ChatErrorBannerModelConfigTarget = "local" | "remote";

export function resolveChatErrorBannerDisplayMessage(
  error: PixCodeUiError,
  intl: IntlInstance,
  modelConfigTarget: ChatErrorBannerModelConfigTarget = "local",
): string {
  const remoteCode = getRemoteConnectionFailureCode(error);
  if (remoteCode)
    return formatRemoteConnectionError({
      fallback: error.message,
      reasonCode: remoteCode,
      formatMessage: intl.formatMessage,
    });
  if (isModelConfigMissingError(error)) {
    return intl.formatMessage({
      id:
        modelConfigTarget === "remote"
          ? "chat.error.remoteNoAvailableModel"
          : "chat.error.noAvailableModel",
    });
  }

  if (error.code === "CLAUDE_UNKNOWN_COMMAND") {
    const parsed = parseClaudeUnknownCommandMessage(error.message);
    if (!parsed) {
      return error.message;
    }

    // Bugfix: In order to be compatible with historical snapshots, the service layer still persists the Chinese text, and the UI needs to be stable code
    // Re-localize, otherwise the English interface will be mixed with Chinese error prompts.
    return parsed.args
      ? intl.formatMessage(
          { id: "pixcode.error.CLAUDE_UNKNOWN_COMMAND_WITH_ARGS" },
          { command: parsed.command, args: parsed.args },
        )
      : intl.formatMessage(
          { id: "pixcode.error.CLAUDE_UNKNOWN_COMMAND" },
          { command: parsed.command },
        );
  }

  const requestSecurityMessageId = resolveRequestSecurityErrorMessageId(error);
  if (requestSecurityMessageId) return intl.formatMessage({ id: requestSecurityMessageId });

  const providerBusinessCode =
    resolveRequestVerificationBusinessCode(error.code, error.message) ??
    resolveOffPeakTicketExpiredBusinessCode(error.code, error.message) ??
    error.code;
  const providerBusinessMessageId = getProviderBusinessErrorMessageId(providerBusinessCode);
  if (providerBusinessMessageId) {
    return intl.formatMessage({ id: providerBusinessMessageId });
  }

  if (isSuspiciousEmptyModelResultMessage(error.message)) {
    return intl.formatMessage({ id: "pixcode.error.modelSuspiciousEmpty" });
  }

  if (isModelNotInRegistryError(error)) {
    return intl.formatMessage({ id: "pixcode.error.PIXCODE_RUNTIME_MODEL_UNAVAILABLE" });
  }

  return error.code && LOCALIZED_ERROR_CODES.has(error.code)
    ? intl.formatMessage({ id: `pixcode.error.${error.code}` })
    : error.message;
}

export function shouldSuppressChatErrorBanner(
  error: Pick<PixCodeUiError, "code" | "message">,
): boolean {
  // Only the remaining model unavailability prompts for historical recovery are hidden; current send/draft error reports need to be displayed.
  // Otherwise, after the registry removes the model, the user will see "The request did not return" without any actionable feedback.
  return Boolean(
    error.code === "PIXCODE_RUNTIME_MODEL_UNAVAILABLE" &&
    HISTORICAL_MODEL_UNAVAILABLE_MESSAGES.some((message) => error.message.includes(message)),
  );
}

export function ChatErrorBanner({
  error,
  onRetry,
  retryLabel,
  retryDisabled,
  onDismiss,
  onOpenModelSettings,
  onOpenUpgrade,
  modelConfigTarget = "local",
  onReconnect,
  remoteKind,
}: {
  error: PixCodeUiError;
  onReconnect?: () => void;
  remoteKind?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
  onDismiss?: () => void;
  onOpenModelSettings?: () => void;
  onOpenUpgrade?: () => void;
  modelConfigTarget?: ChatErrorBannerModelConfigTarget;
}) {
  const { intl } = usePixCodeIntl();
  const openFeedbackSubmit = useFeedbackStore((state) => state.openSubmit);
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const actionButtonClassName = "shrink-0";
  const requestConfigError = Boolean(resolveRequestSecurityErrorMessageId(error));
  const iconButtonClassName = "shrink-0";
  const localizedErrorMessage = resolveChatErrorBannerDisplayMessage(
    error,
    intl,
    modelConfigTarget,
  );
  const remoteConnectionFailure = Boolean(getRemoteConnectionFailureCode(error));
  const modelConfigMissing = isModelConfigMissingError(error);
  const hookBlocked = error.code === "fault.runtime.hookBlocked";
  if (shouldSuppressChatErrorBanner(error)) {
    return null;
  }

  const handleOpenFeedback = async () => {
    openFeedbackSubmit({
      title: localizedErrorMessage.slice(0, 80),
      type: "bug",
      module: remoteConnectionFailure
        ? remoteKind === "ssh"
          ? "SSH连接失败"
          : remoteKind === "wsl"
            ? "WSL连接失败"
            : "其它"
        : "模型调用报错",
      severity: "P2-中",
      includeLogs: true,
      description: buildErrorFeedbackDescription({
        message: localizedErrorMessage,
        detail: error.detail,
        traceId: error.traceId,
        formatMessage: (id: string, values?: Record<string, string>) =>
          intl.formatMessage({ id }, values),
      }),
      screenshots: [],
    });
    toast(intl.formatMessage({ id: "chat.error.feedbackOpened" }));
  };

  const handleCopyError = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      toast(
        intl.formatMessage({ id: "chat.error.copyFailed" }, { error: "clipboard-unavailable" }),
      );
      return;
    }

    try {
      // Previously, the error banner could only copy the TraceID, and developers could not get the complete context.
      // The summary, TraceID and details are uniformly copied here to facilitate users to forward the complete error message with one click.
      await navigator.clipboard.writeText(
        buildErrorCopyText({
          message: localizedErrorMessage,
          detail: error.detail,
          traceId: error.traceId,
          formatMessage: (id: string, values?: Record<string, string>) =>
            intl.formatMessage({ id }, values),
        }),
      );
      toast(intl.formatMessage({ id: "chat.error.copyFull.copied" }));
    } catch (copyError) {
      toast(
        intl.formatMessage(
          { id: "chat.error.copyFailed" },
          {
            error: copyError instanceof Error ? copyError.message : String(copyError),
          },
        ),
      );
    }
  };

  return (
    <div className="flex w-full justify-center">
      <div
        data-testid={TID_CHAT_ERROR_BANNER}
        data-error-code={error.code}
        className={cn(
          "w-full flex flex-wrap items-center gap-2 rounded-xl bg-surface backdrop-blur-md border-[0.5px] border-border py-2 pl-3 pr-2",
        )}
      >
        {/* Configuration recovery requires a complete, actionable prompt; if the mobile banner is squeezed into the same line as the button, the text will be reduced to ellipses. */}
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 text-ui-base text-foreground",
            requestConfigError && "basis-full",
          )}
        >
          {hookBlocked ? (
            <AnchorIcon
              aria-hidden="true"
              className="size-4 shrink-0"
              data-testid={TID_CHAT_ERROR_HOOK_ICON}
            />
          ) : (
            <InfoIcon aria-hidden="true" className="size-4 shrink-0" />
          )}
          <div
            className={cn(
              "min-w-0 font-medium",
              requestConfigError ? "whitespace-normal break-words" : "truncate",
            )}
          >
            {localizedErrorMessage}
          </div>
        </div>

        {modelConfigMissing ? (
          <>
            {onOpenUpgrade ? (
              <CodingPlanEntryButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={onOpenUpgrade}
                className={cn(actionButtonClassName, "gap-1.5")}
                aria-label={intl.formatMessage({
                  id: "chat.quota.action.upgrade",
                })}
              >
                <RocketIcon className="size-3.5" />
                {intl.formatMessage({ id: "chat.quota.action.upgrade" })}
              </CodingPlanEntryButton>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onOpenModelSettings}
              className={cn(actionButtonClassName, "gap-1.5")}
              aria-label={intl.formatMessage({ id: "chat.error.setModels" })}
            >
              <SettingsIcon className="size-3.5" />
              {intl.formatMessage({ id: "chat.error.setModels" })}
            </Button>
          </>
        ) : null}

        {!modelConfigMissing && error.detail ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className={actionButtonClassName}
              data-testid={TID_CHAT_ERROR_DETAILS_BUTTON}
              onClick={() => {
                // The details were previously embedded in the banner and expanded. Long errors would raise the message area directly, and the chat scroll would also jump suddenly.
                // After changing to dialog, the banner only retains a single-line summary, and the detailed content is placed in an independent floating layer, making the structure and interaction more stable.
                setDetailsDialogOpen(true);
              }}
            >
              {intl.formatMessage({ id: "chat.error.expandDetails" })}
            </Button>
            <Dialog open={detailsDialogOpen} onOpenChange={setDetailsDialogOpen}>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle className="whitespace-pre-wrap">{localizedErrorMessage}</DialogTitle>
                  <DialogDescription>
                    {intl.formatMessage({ id: "chat.error.expandDetails" })}
                  </DialogDescription>
                </DialogHeader>
                <pre className="max-h-[60vh] overflow-auto rounded-xl border border-border bg-surface px-3 py-2 text-ui-base whitespace-pre-wrap text-foreground-subtle">
                  {error.detail}
                </pre>
              </DialogContent>
            </Dialog>
          </>
        ) : null}

        {!modelConfigMissing ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void handleCopyError();
            }}
            className={actionButtonClassName}
            aria-label={intl.formatMessage({ id: "chat.error.copyFull" })}
          >
            {intl.formatMessage({ id: "chat.error.copyFull" })}
          </Button>
        ) : null}

        {/* Bugfix: The error banner itself is an exception and can no longer pass through the Popper/Slot status chain of Radix Tooltip.
            Change it here to a normal Button to avoid the Maximum update depth loop that occurs when the banner is triggered by errors such as no available model. */}
        {!modelConfigMissing ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void handleOpenFeedback();
            }}
            // ChatErrorBanner used native buttons mixed here before, causing the button system, focus state and disabled state to bypass the design system.
            // After being unified into the Button component, all the operation buttons in the error banner can maintain the same set of interactions and theme performance.
            className={cn(actionButtonClassName)}
            aria-label={intl.formatMessage({ id: "chat.error.feedback" })}
            title={error.traceId}
          >
            {intl.formatMessage({ id: "chat.error.feedback" })}
          </Button>
        ) : null}

        {remoteConnectionFailure && onReconnect ? (
          <Button variant="secondary" size="sm" onClick={onReconnect}>
            {intl.formatMessage({ id: "remote.conversation.reconnect" })}
          </Button>
        ) : null}
        {!remoteConnectionFailure && !modelConfigMissing && onRetry ? (
          <Button variant="secondary" size="sm" onClick={onRetry} disabled={retryDisabled}>
            {retryLabel ?? intl.formatMessage({ id: "chat.error.retry" })}
          </Button>
        ) : null}

        {onDismiss ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onDismiss}
            className={cn(iconButtonClassName)}
            title={intl.formatMessage({ id: "chat.error.dismiss" })}
            aria-label={intl.formatMessage({ id: "chat.error.dismiss" })}
          >
            <X className="size-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function buildErrorCopyText({
  message,
  detail,
  traceId,
  formatMessage,
}: {
  message: string;
  detail?: string;
  traceId?: string;
  formatMessage: (id: string, values?: Record<string, string>) => string;
}) {
  return [
    formatMessage("feedback.submit.template.section.copyErrorHeading"),
    "",
    formatMessage("feedback.submit.template.section.errorSummary"),
    message,
    "",
    traceId ? formatMessage("feedback.submit.template.section.errorTraceId", { traceId }) : null,
    detail
      ? ["", formatMessage("feedback.submit.template.section.errorDetail"), detail].join("\n")
      : null,
  ]
    .filter((line): line is string => line != null)
    .join("\n");
}
