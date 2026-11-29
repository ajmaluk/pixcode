import type { PostUpdateReleaseNotesPayload } from "@pixcode/shared";
import { MessageResponse } from "@/components/ai-elements/message.js";
import { Button } from "@/components/ui/button.js";
import { cn } from "@/components/lib/utils.js";
import { PixCodeAppLogo } from "@/components/mobile-ui/PixCodeAppLogo.js";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { usePixCodeStoreWithDefault } from "@/store/StoreProvider.js";
import { DEFAULT_CODE_PREVIEW_SETTINGS } from "@/lib/codePreviewSettings.js";

interface PostUpdateReleaseNotesDialogProps {
  payload: PostUpdateReleaseNotesPayload | null;
  onAcknowledge: () => void;
  onOpenExternalUrl?: (url: string) => void;
}

export function PostUpdateReleaseNotesDialog({
  payload,
  onAcknowledge,
  onOpenExternalUrl,
}: PostUpdateReleaseNotesDialogProps) {
  const { intl } = usePixCodeIntl();
  // M5②.5 store coupling stripping: MessageResponse no longer takes the store itself, and theme/code preview settings are passed in by the caller.
  const theme = usePixCodeStoreWithDefault((state) => state.theme, "system");
  const codePreviewSettings = usePixCodeStoreWithDefault(
    (state) => state.codePreviewSettings,
    DEFAULT_CODE_PREVIEW_SETTINGS,
  );
  const dialogHeading =
    payload?.title?.trim() || intl.formatMessage({ id: "postUpdateReleaseNotes.title" });

  return (
    <Dialog
      open={Boolean(payload)}
      onOpenChange={(open) => {
        if (!open && payload) {
          onAcknowledge();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex w-full max-w-2xl max-h-[min(90vh,42rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0"
        data-testid="post-update-release-notes-dialog"
      >
        <div className="flex flex-col px-8 py-6">
          <div className="flex min-w-0 shrink-0 items-center gap-2.5">
            <PixCodeAppLogo className="size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg leading-snug tracking-tight text-foreground">
                {dialogHeading}
              </DialogTitle>
            </div>
          </div>

          <div className="py-4">
            <div className="max-h-[min(52vh,26rem)] overflow-y-auto rounded-xl border border-border bg-surface px-4 py-4">
              {payload ? (
                <MessageResponse
                  className={cn(
                    "prose prose-sm max-w-none text-foreground dark:prose-invert",
                    // The default title of Typography is too large; use prose-h* to reduce it step by step to avoid # / ## grabbing the visual attention in the changelog
                    "prose-headings:font-semibold prose-headings:tracking-tight",
                    "prose-h1:text-lg prose-h2:text-ui-lg prose-h3:text-ui-base prose-h4:text-ui-base prose-h5:text-ui-base prose-h6:text-ui-base",
                  )}
                  theme={theme}
                  codePreviewSettings={codePreviewSettings}
                  onOpenExternalUrl={onOpenExternalUrl}
                >
                  {payload.markdown}
                </MessageResponse>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 justify-end pt-2">
            <Button type="button" size="lg" className="h-10 min-w-0 px-5" onClick={onAcknowledge}>
              {intl.formatMessage({ id: "postUpdateReleaseNotes.acknowledge" })}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
