import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { FolderOpen, LoaderCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { Checkbox } from "@/components/ui/checkbox.js";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog.js";
import { Input } from "@/components/ui/input.js";
import { Label } from "@/components/ui/label.js";
import { cn } from "@/components/lib/utils.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { isImeComposingKeyEvent } from "@/lib/imeComposition.js";

/**
 * Top bar New directly opens the Add Market Source dialog box: incorporates the original AddMarketplacePopover
 * github/git/URL/local path (including drag-and-drop and directory selection) capabilities, zero backend added.
 */
export function AddMarketplaceSourceDialog({
  open,
  onOpenChange,
  onAddMarketplace,
  activeOperations,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddMarketplace: (source: string) => Promise<boolean>;
  activeOperations: ReadonlyArray<{ id: string }>;
  error?: string | null;
}) {
  const { intl } = usePixCodeIntl();
  const platform = useOptionalPlatform();
  // Only the desktop side can parse the drag-and-drop File/Directory selection box into a local absolute path accessible to the agent; the web side hides these entries.
  const canPickPath = platform?.canSelectFilePath ?? false;
  const [source, setSource] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [riskAcknowledged, setRiskAcknowledged] = useState(false);
  const riskAcknowledgementId = useId();
  const trimmedSource = source.trim();
  const adding = activeOperations.some(
    (operation) => operation.id === `marketplace:add:${trimmedSource}`,
  );
  // Local input method composition state: Some platforms will turn isComposing to false in advance, relying on ref to avoid false triggering of addition by candidate confirmation.
  const compositionActiveRef = useRef(false);
  // Anti-repeated submission: Enter and click are shared to prevent repeated additions from the same source in the window before store writeback.
  const pendingRef = useRef(false);

  useEffect(() => {
    // The risk confirmation only belongs to this pop-up box, and the last check cannot be used after closing.
    if (!open) setRiskAcknowledged(false);
  }, [open]);

  const handleAdd = async () => {
    // The button and Enter share a threshold to avoid keyboard submissions bypassing risky confirmations.
    if (!riskAcknowledged || trimmedSource.length === 0 || adding || pendingRef.current) return;
    pendingRef.current = true;
    try {
      const added = await onAddMarketplace(trimmedSource);
      // In case of failure, the input and pop-up layers are retained, allowing the user to correct the source based on the error message above and try again.
      if (added) {
        setSource("");
        onOpenChange(false);
      }
    } finally {
      pendingRef.current = false;
    }
  };

  const handleChooseDirectory = async () => {
    if (!platform) return;
    try {
      const dir = await platform.selectDirectory();
      if (dir) setSource(dir);
    } catch {
      // Silent when canceled or the dialog box is abnormal: retain the current input and do not interrupt the adding process.
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files[0];
    if (!file) return;
    const path = platform?.getPathForFile?.(file)?.trim();
    if (path) setSource(path);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="plugin-store-add-source-dialog"
        className={cn(
          "w-[min(420px,calc(100vw-2rem))] max-w-none transition-colors",
          canPickPath && dragActive ? "border-border-hover bg-surface-hover" : "",
        )}
        onDragOver={
          canPickPath
            ? (event) => {
                event.preventDefault();
                setDragActive(true);
              }
            : undefined
        }
        onDragLeave={
          canPickPath
            ? (event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDragActive(false);
                }
              }
            : undefined
        }
        onDrop={canPickPath ? handleDrop : undefined}
      >
        <DialogTitle className="text-ui-lg font-medium text-foreground">
          {intl.formatMessage({ id: "settings.plugins.marketplaces.add" })}
        </DialogTitle>
        <DialogDescription
          data-testid="plugin-store-add-source-risk-warning"
          className="rounded-xl bg-warning-surface p-3 text-ui-base text-warning-surface-foreground"
        >
          {intl.formatMessage({ id: "settings.plugins.marketplaces.riskWarning" })}
        </DialogDescription>
        {error ? (
          <div
            className="max-h-[min(240px,40vh)] min-w-0 overflow-y-auto rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-ui-base whitespace-pre-wrap break-words text-destructive"
            data-testid="plugin-store-add-source-error"
            role="alert"
          >
            {error}
          </div>
        ) : null}
        <Input
          type="text"
          data-testid="plugin-store-add-source-input"
          size="lg"
          autoFocus
          aria-label={intl.formatMessage({ id: "settings.plugins.marketplaces.source" })}
          value={source}
          onChange={(event) => setSource(event.target.value)}
          onCompositionStart={() => {
            compositionActiveRef.current = true;
          }}
          onCompositionEnd={() => {
            compositionActiveRef.current = false;
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            if (
              isImeComposingKeyEvent({
                compositionActive: compositionActiveRef.current,
                nativeEvent: event.nativeEvent,
              })
            ) {
              return;
            }
            event.preventDefault();
            void handleAdd();
          }}
          placeholder={intl.formatMessage({ id: "settings.plugins.marketplaces.source" })}
        />
        {canPickPath ? (
          <p className="text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "settings.plugins.marketplaces.dropHint" })}
          </p>
        ) : null}
        <div className="flex items-start gap-2">
          <Checkbox
            id={riskAcknowledgementId}
            data-testid="plugin-store-add-source-risk-acknowledgement"
            className="mt-0.5"
            checked={riskAcknowledged}
            onCheckedChange={(checked) => setRiskAcknowledged(checked === true)}
            disabled={adding}
          />
          <Label htmlFor={riskAcknowledgementId} className="min-w-0 font-normal leading-relaxed">
            {intl.formatMessage({ id: "settings.plugins.marketplaces.riskAcknowledgement" })}
          </Label>
        </div>
        <div className="flex justify-end gap-2">
          {canPickPath ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => void handleChooseDirectory()}
            >
              <FolderOpen data-icon="inline-start" aria-hidden="true" />
              {intl.formatMessage({ id: "settings.plugins.marketplaces.chooseDirectory" })}
            </Button>
          ) : null}
          <Button
            type="button"
            data-testid="plugin-store-add-source-submit"
            variant="default"
            size="lg"
            disabled={!riskAcknowledged || trimmedSource.length === 0 || adding}
            onClick={() => void handleAdd()}
          >
            {adding ? (
              <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden="true" />
            ) : (
              <Plus data-icon="inline-start" aria-hidden="true" />
            )}
            {intl.formatMessage({ id: "settings.plugins.marketplaces.add" })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
