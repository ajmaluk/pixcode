import {
  CheckCircle2,
  CircleAlert,
  Download,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import {
  PIXCODE_VERSION,
  type UpdateCheckResultPayload,
  type UpdateStatePayload,
} from "@pixcode/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.js";
import { Progress } from "@/components/ui/progress.js";
import { useDesktopUpdateMenu } from "@/hooks/useDesktopUpdateMenu.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { formatDateTime } from "@/settings/automationFormat.js";
import { SettingsGroupCard } from "@/settings/SettingsPageParts.js";
import { UpdateStatusDialogController } from "@/UpdateStatusDialogController.js";
import { deriveUpdateStatusViewModel } from "@/updateStatusModel.js";

type SoftwareUpdateStatus =
  | "idle"
  | "checking"
  | "up-to-date"
  | "available"
  | "downloading"
  | "ready"
  | "dev"
  | "error";

function resolveLatestVersion(
  state: UpdateStatePayload | null,
  checkResult: UpdateCheckResultPayload | null,
): string | null {
  if (state?.kind === "update-available" || state?.kind === "update-downloaded") {
    return state.version;
  }
  if (state?.kind === "download-progress" && state.version) {
    return state.version;
  }
  switch (checkResult?.kind) {
    case "up-to-date":
      return checkResult.currentVersion;
    case "available":
    case "downloading":
    case "already-downloading":
    case "ready":
      return checkResult.version;
    default:
      return null;
  }
}

function resolveStatus(
  checking: boolean,
  state: UpdateStatePayload | null,
  checkResult: UpdateCheckResultPayload | null,
): SoftwareUpdateStatus {
  if (checking) return "checking";
  if (state?.kind === "update-available") return "available";
  if (state?.kind === "download-progress") return "downloading";
  if (state?.kind === "update-downloaded") return "ready";
  switch (checkResult?.kind) {
    case "error":
      return "error";
    case "up-to-date":
      return "up-to-date";
    case "available":
      return "available";
    case "downloading":
    case "already-downloading":
      return "downloading";
    case "ready":
      return "ready";
    case "dev-skipped":
      return "dev";
    default:
      return state?.enabled === false ? "dev" : "idle";
  }
}

function StatusIcon({ status }: { status: SoftwareUpdateStatus }) {
  switch (status) {
    case "checking":
    case "downloading":
      return <LoaderCircle aria-hidden className="size-4 animate-spin" />;
    case "up-to-date":
      return <CheckCircle2 aria-hidden className="size-4" />;
    case "available":
      return <Download aria-hidden className="size-4" />;
    case "ready":
      return <RotateCcw aria-hidden className="size-4" />;
    case "error":
      return <CircleAlert aria-hidden className="size-4" />;
    case "dev":
      return <XCircle aria-hidden className="size-4" />;
    default:
      return <RefreshCw aria-hidden className="size-4" />;
  }
}

const STATUS_TONE: Record<SoftwareUpdateStatus, string> = {
  idle: "text-foreground-subtle",
  checking: "text-foreground-subtle",
  "up-to-date": "text-success",
  available: "text-warning",
  downloading: "text-foreground",
  ready: "text-success",
  dev: "text-foreground-subtle",
  error: "text-destructive",
};

export function SoftwareUpdateSection({ isDesktop }: { isDesktop: boolean }) {
  const { intl } = usePixCodeIntl();
  const platform = usePlatform();
  const update = useDesktopUpdateMenu(isDesktop);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const view = deriveUpdateStatusViewModel({
    legacyReadyVersion: null,
    updateState: update.state,
  });
  const latestVersion =
    resolveLatestVersion(update.state, update.checkResult) ?? update.lastKnownVersion;
  const status = resolveStatus(update.checking, update.state, update.checkResult);
  const checkError = update.checkResult?.kind === "error" ? update.checkResult.message : null;
  const displayedError =
    actionError ?? update.checkRequestError ?? (status === "error" ? null : checkError);
  const canOpenDetails =
    update.state?.kind === "update-available" ||
    update.state?.kind === "download-progress" ||
    update.state?.kind === "update-downloaded";

  // A stale failed-download message must not outlive a later successful download started elsewhere.
  useEffect(() => {
    if (status === "downloading" || status === "ready") setActionError(null);
  }, [status]);

  const handleCheck = () => {
    setActionError(null);
    update.checkForUpdates();
  };

  const handleDownload = async () => {
    setActionError(null);
    try {
      await platform.downloadUpdate();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(message);
      logger.warn("[SoftwareUpdate] Failed to start update download", { error: message });
    }
  };

  const handleCancelDownload = async () => {
    setActionError(null);
    try {
      await platform.cancelUpdateDownload();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(message);
      logger.warn("[SoftwareUpdate] Failed to cancel update download", { error: message });
    }
  };

  let statusTitle: string;
  let statusDetail: string | null = null;
  switch (status) {
    case "checking":
      statusTitle = intl.formatMessage({ id: "settings.softwareUpdate.checking" });
      break;
    case "available":
      statusTitle = intl.formatMessage(
        { id: "settings.softwareUpdate.available" },
        { version: latestVersion ?? "" },
      );
      statusDetail = intl.formatMessage({ id: "settings.softwareUpdate.availableDetail" });
      break;
    case "downloading":
      statusTitle = intl.formatMessage({ id: "settings.softwareUpdate.downloading" });
      break;
    case "ready":
      statusTitle = intl.formatMessage(
        { id: "settings.softwareUpdate.ready" },
        { version: latestVersion ?? "" },
      );
      statusDetail = intl.formatMessage({ id: "settings.softwareUpdate.readyDetail" });
      break;
    case "up-to-date":
      statusTitle = intl.formatMessage({ id: "settings.softwareUpdate.upToDate" });
      break;
    case "dev":
      statusTitle = intl.formatMessage({ id: "settings.softwareUpdate.devBuild" });
      statusDetail = intl.formatMessage({ id: "settings.softwareUpdate.devBuildDetail" });
      break;
    case "error":
      statusTitle = intl.formatMessage({ id: "settings.softwareUpdate.checkFailed" });
      statusDetail = checkError;
      break;
    default:
      statusTitle = intl.formatMessage({ id: "settings.softwareUpdate.notChecked" });
      break;
  }

  const checkActionLabelId =
    status === "error"
      ? "settings.softwareUpdate.retry"
      : status === "up-to-date"
        ? "settings.softwareUpdate.checkAgain"
        : "settings.softwareUpdate.check";

  const primaryAction =
    status === "downloading" ? (
      <Button variant="outline" onClick={() => void handleCancelDownload()}>
        <XCircle aria-hidden />
        {intl.formatMessage({ id: "settings.softwareUpdate.cancelDownload" })}
      </Button>
    ) : status === "ready" && update.state?.kind === "update-downloaded" ? (
      <Button onClick={() => setDetailsOpen(true)}>
        <RotateCcw aria-hidden />
        {intl.formatMessage({ id: "settings.softwareUpdate.restart" })}
      </Button>
    ) : status === "available" ? (
      <Button onClick={() => void handleDownload()}>
        <Download aria-hidden />
        {intl.formatMessage({ id: "settings.softwareUpdate.download" })}
      </Button>
    ) : (
      <Button disabled={update.checking || !update.visible} onClick={handleCheck}>
        {update.checking ? (
          <LoaderCircle aria-hidden className="animate-spin" />
        ) : (
          <RefreshCw aria-hidden />
        )}
        {update.checking
          ? intl.formatMessage({ id: "settings.softwareUpdate.checking" })
          : intl.formatMessage({ id: checkActionLabelId })}
      </Button>
    );

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-ui-base leading-6 text-foreground-subtle">
        {intl.formatMessage({ id: "settings.softwareUpdate.description" })}
      </p>

      <SettingsGroupCard>
        <dl className="grid gap-4 p-4 sm:grid-cols-3 sm:p-5">
          <div className="min-w-0">
            <dt className="text-ui-xs font-medium tracking-wide text-foreground-subtle uppercase">
              {intl.formatMessage({ id: "settings.softwareUpdate.currentVersion" })}
            </dt>
            <dd className="mt-1 truncate text-ui-md font-medium tabular-nums text-foreground">
              {PIXCODE_VERSION}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ui-xs font-medium tracking-wide text-foreground-subtle uppercase">
              {intl.formatMessage({ id: "settings.softwareUpdate.latestVersion" })}
            </dt>
            <dd className="mt-1 truncate text-ui-md font-medium tabular-nums text-foreground">
              {latestVersion ? (
                latestVersion
              ) : (
                <span className="text-foreground-subtle">
                  {intl.formatMessage({ id: "settings.softwareUpdate.unknownVersion" })}
                </span>
              )}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ui-xs font-medium tracking-wide text-foreground-subtle uppercase">
              {intl.formatMessage({ id: "settings.softwareUpdate.lastChecked" })}
            </dt>
            <dd className="mt-1 truncate text-ui-md font-medium tabular-nums text-foreground">
              {update.lastCheckedAt ? (
                formatDateTime(update.lastCheckedAt)
              ) : (
                <span className="text-foreground-subtle">
                  {intl.formatMessage({ id: "settings.softwareUpdate.neverChecked" })}
                </span>
              )}
            </dd>
          </div>
        </dl>

        <div className="border-t border-border px-4 py-4 sm:px-5">
          <div className="flex items-start gap-3">
            <span className={`mt-0.5 shrink-0 ${STATUS_TONE[status]}`}>
              <StatusIcon status={status} />
            </span>
            <div className="min-w-0 flex-1" aria-live="polite">
              <p className={`text-ui-base font-medium ${STATUS_TONE[status]}`}>{statusTitle}</p>
              {statusDetail ? (
                <p className="mt-1 text-ui-sm leading-5 text-foreground-subtle">{statusDetail}</p>
              ) : null}
              {displayedError ? (
                <p className="mt-2 text-ui-sm leading-5 text-destructive" role="alert">
                  {displayedError}
                </p>
              ) : null}
            </div>
          </div>

          {update.state?.kind === "download-progress" ? (
            <div className="mt-4 space-y-2">
              <Progress
                value={view.progressValue}
                aria-label={intl.formatMessage({ id: "updateDialog.downloadProgress" })}
              />
              <div className="flex items-center justify-between gap-3 text-ui-xs tabular-nums text-foreground-subtle">
                <span>{view.progressLabel ?? `${view.progressValue}%`}</span>
                {view.progressLabel ? <span>{view.progressValue}%</span> : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border bg-surface/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-5">
          {canOpenDetails ? (
            <Button variant="ghost" onClick={() => setDetailsOpen(true)}>
              {intl.formatMessage({ id: "settings.softwareUpdate.details" })}
            </Button>
          ) : null}
          {primaryAction}
        </div>
      </SettingsGroupCard>

      <UpdateStatusDialogController
        platform={platform}
        version={null}
        updateState={update.state}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
      />
    </div>
  );
}
