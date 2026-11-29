import { LoaderCircle, WifiOff } from "lucide-react";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { SettingsScopeDevice, SettingsScopeState } from "@/settings-scope/contract.js";

export type SettingsScopeBlock = "offline" | "connecting";

/**
 * When the selected device cannot be read or written, the partition does not render any lists or forms (fail-closed):
 * - The device where the selected item is located is offline → offline;
 * - "User" is selected but the device's attachment / home is not ready → connecting, failed or no "User" → offline.
 * Does not roll back to the local machine, nor does it show old writable snapshots.
 */
export function resolveSettingsScopeBlock(
  scope: Pick<SettingsScopeState, "resolution" | "user">,
  userSelected: boolean,
): SettingsScopeBlock | null {
  // When the directory is loading or the project rollback has not yet been completed, the user configuration cannot be used to replace the workspace to be resolved.
  if (scope.resolution.status === "missing") return "connecting";
  if (scope.resolution.status === "offline") return "offline";
  if (!userSelected) return null;
  if (scope.user.status === "ready") return null;
  return scope.user.status === "connecting" ? "connecting" : "offline";
}

export function SettingsScopeBlockedNotice({
  state,
  device,
}: {
  state: SettingsScopeBlock;
  device: SettingsScopeDevice;
}) {
  const { intl } = usePixCodeIntl();
  const name =
    device.kind === "local"
      ? intl.formatMessage({ id: "settings.scope.localDevice" })
      : device.name || intl.formatMessage({ id: "settings.machine.unknownRemote" });
  const Icon = state === "offline" ? WifiOff : LoaderCircle;
  return (
    <div
      data-testid="settings-scope-blocked"
      data-scope-blocked={state}
      className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-center text-ui-base text-foreground-subtle"
    >
      <Icon
        className={state === "connecting" ? "size-4 animate-spin" : "size-4"}
        aria-hidden="true"
      />
      <span>
        {intl.formatMessage(
          {
            id:
              state === "offline"
                ? "settings.scope.deviceOffline"
                : "settings.scope.deviceConnecting",
          },
          { device: name },
        )}
      </span>
    </div>
  );
}
