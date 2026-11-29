import type { RemoteConnectionOpenPreference } from "@/app-shell/types.js";
import type { RemoteConnectionPresentation } from "@/lib/remoteConnectionPresentation.js";
import { resolveRemoteConnectionPresentation } from "@/lib/remoteConnectionPresentation.js";
import type { ReconnectRemoteWorkspaceOptions } from "@/root/reconnectRemoteWorkspaceHistoryEntry.js";
import { getErrorMessage } from "@/lib/errorMessage.js";
import {
  getSourceServerUpdateTarget,
  hostRemoteWorkspaceConnectFailedResponseSchema,
} from "@pixcode/shared";

/** Only user intent is dispatched; connection status, failure and logs still belong to Root/Host, and the wizard only takes over processes that require interaction. */
export async function requestRemoteProjectConnection({
  preference,
  presentation,
  failure,
  reconnect,
  openWizard,
  isCurrent = () => true,
}: {
  preference: RemoteConnectionOpenPreference;
  presentation: RemoteConnectionPresentation;
  failure?: RemoteConnectionOpenPreference["initialFailure"];
  reconnect: (options: ReconnectRemoteWorkspaceOptions) => Promise<void>;
  openWizard: (preference: RemoteConnectionOpenPreference) => void;
  isCurrent?: () => boolean;
}) {
  if (!isCurrent()) return;
  const target = preference.preferredTarget;
  // While the original project is waiting for reconnect, the Profile can be edited; the handover must carry the target before waiting and cannot be re-selected.
  const failedTarget =
    target &&
    target.kind !== "server" &&
    (target.kind !== "wsl" || (target.distro?.trim() && target.user?.trim()))
      ? getSourceServerUpdateTarget(target)
      : undefined;
  if (presentation.status === "failed" || presentation.status === "pending") {
    const waitingCode: Partial<Record<RemoteConnectionPresentation["primaryAction"], string>> = {
      install: "source-server-install-required",
      "update-server": "source-server-upgrade-required",
      "update-desktop": "source-server-upgrade-required",
      "confirm-identity": "source-server-identity-change-pending",
      credentials: "credentials-required",
    };
    const code = failure?.code ?? waitingCode[presentation.primaryAction];
    openWizard({
      ...preference,
      initialFailure: {
        message: failure?.message ?? "",
        ...(code === "source-server-upgrade-required" && failedTarget ? { failedTarget } : {}),
        ...failure,
        code,
      },
    });
    return;
  }
  try {
    await reconnect({
      activateWorkspaceAfterReconnect: false,
      showErrorToast: false,
      throwOnFailure: true,
      requireStoredCredentials: true,
    });
  } catch (error) {
    if (!isCurrent()) return;
    const code =
      error && typeof error === "object" && "code" in error ? String(error.code) : undefined;
    if (
      resolveRemoteConnectionPresentation({ errorCode: code, error: getErrorMessage(error) })
        .status === "pending"
    ) {
      const profileId =
        error &&
        typeof error === "object" &&
        "profileId" in error &&
        typeof error.profileId === "string"
          ? error.profileId
          : undefined;
      const resolvedWslTarget =
        hostRemoteWorkspaceConnectFailedResponseSchema.shape.resolvedWslTarget.safeParse(
          (code === "source-server-install-required" ||
            code === "source-server-upgrade-required") &&
            error &&
            typeof error === "object" &&
            "resolvedWslTarget" in error
            ? error.resolvedWslTarget
            : undefined,
        );
      openWizard({
        ...preference,
        // Bug reason (Defect A, ZCT-2113085028132474880): When the migrated SSH Profile does not yet have a sourceServerId,
        // The entrance cannot find the line and only hands over the target without credentials; after the wizard confirms the installation and dials with empty authentication, "SSH authentication failed" is reported.
        // The profileId of the Host waiting point is the actual operation line. After handing over the exact profile according to the specifications, the wizard will first load its credentials.
        // The WSL/Docker target does not contain credentials and the original target is used for handover.
        ...(profileId && target?.kind === "ssh" ? { preferredProfileId: profileId } : {}),
        initialFailure: {
          code,
          message: getErrorMessage(error),
          ...(profileId ? { profileId } : {}),
          ...(code === "source-server-upgrade-required" && failedTarget ? { failedTarget } : {}),
          ...(resolvedWslTarget.success && resolvedWslTarget.data
            ? {
                resolvedWslTarget: resolvedWslTarget.data,
                ...(code === "source-server-upgrade-required"
                  ? { failedTarget: getSourceServerUpdateTarget(resolvedWslTarget.data) }
                  : {}),
              }
            : {}),
        },
      });
    }
    // Ordinary failures have been written back to the project line by the reconnection owner; no window will pop up before the user views it, and no request will be initiated.
  }
}
