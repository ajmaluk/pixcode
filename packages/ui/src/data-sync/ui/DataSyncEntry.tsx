import { useCallback, useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { BlocksIcon, CableIcon, ChevronDown, UploadCloud, WandIcon } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useRemoteDevicePresentationInput } from "@/hooks/useSourceServerStatuses.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { DataSyncCategoryId, DataSyncDialogRequest } from "@/data-sync/contract.js";
import { isDataSyncDeviceOnline } from "@/data-sync/ui/DataSyncDialogContainer.js";
import {
  useDataSyncResultVersion,
  useOpenDataSyncDialog,
} from "@/data-sync/ui/DataSyncDialogProvider.js";

/** Categories that can be located by the old entrance: skills, MCP, plug-ins. */
export type DataSyncEntryCategory = Extract<DataSyncCategoryId, "skills" | "mcp" | "plugins">;

export type DataSyncEntryRequest = DataSyncDialogRequest;

/** The device online judgment is consistent with the data synchronization page: taken from the same display input of the management snapshot; no connection will be established for this. */
export function useDataSyncDeviceOnline(sourceServerId: string | null | undefined): boolean {
  const input = useRemoteDevicePresentationInput(sourceServerId ?? undefined);
  return input ? isDataSyncDeviceOnline(input) : false;
}

/**
 * The old synchronization portal opens the data synchronization pop-up window in a unified manner.
 * available: The platform can apply for the source-settings attachment of the device (only on the desktop); Web and mobile remote control do not display the entrance.
 * onPushFinished: After any pushed device result is written, the mounted page is refreshed once, regardless of which entrance the pop-up window is opened from.
 */
export function useDataSyncEntry(options: { onPushFinished?(): void | Promise<void> } = {}): {
  available: boolean;
  open(request: DataSyncEntryRequest): void;
  dialog: ReactNode;
} {
  const request = useOptionalPlatform()?.requestSourceSettingsAttachment;
  const openDialog = useOpenDataSyncDialog();
  const resultVersion = useDataSyncResultVersion();
  const available = Boolean(request && openDialog);
  const onPushFinishedRef = useRef(options.onPushFinished);
  const seenResultVersionRef = useRef(resultVersion);
  useEffect(() => {
    onPushFinishedRef.current = options.onPushFinished;
  }, [options.onPushFinished]);
  // Reason for fix: The refresh callback was originally bound to the entry instance that opened the pop-up window. After minimizing, unmount and then mount the page, or from the data synchronization page,
  // When the status bar restores the pop-up window, only the expired old callback is called after the push is completed, and the settings page list stops before the push. Subscribe to a window-level version of results instead:
  // After the device results are written, the entry pages that have been mounted at that time will be refreshed once each; when the page is newly mounted, it will load itself and will not be refreshed repeatedly.
  useEffect(() => {
    if (seenResultVersionRef.current === resultVersion) return;
    seenResultVersionRef.current = resultVersion;
    void onPushFinishedRef.current?.();
  }, [resultVersion]);
  const open = useCallback(
    (next: DataSyncEntryRequest) => {
      if (available && openDialog) openDialog(next);
    },
    [available, openDialog],
  );
  return { available, open, dialog: null };
}

const ENTRY_ITEMS: ReadonlyArray<{
  category: DataSyncEntryCategory;
  messageId: string;
  icon: typeof WandIcon;
}> = [
  { category: "skills", messageId: "remote.syncSkills", icon: WandIcon },
  { category: "mcp", messageId: "remote.syncMcp", icon: CableIcon },
  { category: "plugins", messageId: "remote.syncPlugins", icon: BlocksIcon },
];

/** Three synchronization items shared by the Header More menu and the Connection Wizard drop-down; disabled when the device is offline. */
export function DataSyncEntryMenuItems(props: {
  disabled?: boolean;
  stopMouseDownPropagation?: boolean;
  onSelect(category: DataSyncEntryCategory): void;
}) {
  const { intl } = usePixCodeIntl();
  const handleMouseDown = props.stopMouseDownPropagation
    ? (event: MouseEvent) => event.stopPropagation()
    : undefined;
  return (
    <>
      {ENTRY_ITEMS.map(({ category, messageId, icon: Icon }) => (
        <DropdownMenuItem
          key={category}
          data-testid={`data-sync-entry-${category}`}
          disabled={props.disabled}
          onMouseDown={handleMouseDown}
          onSelect={() => props.onSelect(category)}
        >
          <Icon className="size-3.5" />
          {intl.formatMessage({ id: messageId })}
        </DropdownMenuItem>
      ))}
    </>
  );
}

/** Connection wizard "One-click synchronization" drop-down. */
export function DataSyncEntryDropdownButton(props: {
  disabled?: boolean;
  onSelect(category: DataSyncEntryCategory): void;
}) {
  const { intl } = usePixCodeIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="gap-1"
          data-testid="data-sync-entry-trigger"
        >
          <UploadCloud className="size-3.5" aria-hidden="true" />
          {intl.formatMessage({ id: "remote.syncAll" })}
          <ChevronDown className="size-3.5 text-foreground-subtle" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DataSyncEntryMenuItems disabled={props.disabled} onSelect={props.onSelect} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
