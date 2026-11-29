import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import type { DataSyncDialogRequest } from "@/data-sync/contract.js";
import {
  DataSyncDialogContainer,
  isDataSyncDeviceOnline,
  recordDataSyncResult,
  toDataSyncDeviceSummary,
} from "@/data-sync/ui/DataSyncDialogContainer.js";
import { useRemoteDevicePresentationInput } from "@/hooks/useSourceServerStatuses.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";

const OpenContext = createContext<((request: DataSyncDialogRequest) => void) | null>(null);
const ResultVersionContext = createContext(0);

/** Window-level mounting: Page switching cannot uninstall the push owner; minimizing only changes the display state. */
export function DataSyncDialogProvider({ children }: { children: ReactNode }) {
  const [resultVersion, setResultVersion] = useState(0);
  const [current, setCurrent] = useState<{
    request: DataSyncDialogRequest;
    minimized: boolean;
  } | null>(null);
  const open = useCallback((request: DataSyncDialogRequest) => {
    // Only restore if there is an existing instance; replacement requests will lose the in-flight push and its device identity.
    setCurrent((previous) =>
      previous ? { ...previous, minimized: false } : { request, minimized: false },
    );
  }, []);
  return (
    <OpenContext value={open}>
      <ResultVersionContext value={resultVersion}>
        {children}
        {current ? (
          <DataSyncSession
            request={current.request}
            minimized={current.minimized}
            onMinimizedChange={(minimized) =>
              setCurrent((previous) => (previous ? { ...previous, minimized } : null))
            }
            onClose={() => setCurrent(null)}
            onResultRecorded={() => setResultVersion((version) => version + 1)}
          />
        ) : null}
      </ResultVersionContext>
    </OpenContext>
  );
}

export function useOpenDataSyncDialog() {
  return useContext(OpenContext);
}

/**
 * The only signal for page refresh after the push is completed: the device results are incremented after being placed on the market. Click on the data synchronization page and settings page entry to re-read.
 * Device results are still read from deviceSyncStateService.
 */
export function useDataSyncResultVersion() {
  return useContext(ResultVersionContext);
}

function DataSyncSession({
  request,
  onResultRecorded,
  ...presentation
}: {
  request: DataSyncDialogRequest;
  onResultRecorded(): void;
  minimized: boolean;
  onMinimizedChange(minimized: boolean): void;
  onClose(): void;
}) {
  const base = useBaseWorkspaceServices();
  const platform = useOptionalPlatform();
  const input = useRemoteDevicePresentationInput(request.sourceServerId);
  return (
    <DataSyncDialogContainer
      {...presentation}
      device={toDataSyncDeviceSummary(request.sourceServerId, input ?? {})}
      online={input ? isDataSyncDeviceOnline(input) : false}
      sourceServices={base}
      requestSourceSettingsAttachment={platform?.requestSourceSettingsAttachment}
      initialCategory={request.category}
      workspace={request.workspace}
      workspaceHistory={request.workspaceHistory}
      onPushFinished={async (result) => {
        await recordDataSyncResult(base.deviceSyncStateService, request.sourceServerId, result);
        onResultRecorded();
      }}
    />
  );
}
