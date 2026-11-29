import type { ReactNode } from "react";
import type { FileApplicationInfo } from "@pixcode/shared";
import { ExternalLinkIcon } from "lucide-react";
import { FileApplicationIcon } from "@/file-menu/FileApplicationIcon.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/** Only known default applications reveal their identity; neutral system actions cannot borrow icons from the first candidate or historical selections. */
export function DefaultFileApplicationLabel({
  application,
  children,
}: {
  application?: FileApplicationInfo | null;
  children?: ReactNode;
}) {
  const { intl } = usePixCodeIntl();
  const label =
    children ??
    intl.formatMessage(
      { id: application ? "fileActions.openInApplication" : "chat.previewCards.openDefaultApp" },
      application ? { application: application.name } : undefined,
    );
  return (
    <>
      {application ? (
        <FileApplicationIcon applicationId={application.id} iconDataUrl={application.iconDataUrl} />
      ) : (
        <ExternalLinkIcon aria-hidden="true" className="size-4" />
      )}
      {/* When the application name is long, keep it on a single line to avoid a Chinese character being squeezed into the second line; the complete action can still be viewed through the title. */}
      <span
        className="min-w-0 flex-1 truncate"
        title={typeof label === "string" ? label : undefined}
      >
        {label}
      </span>
    </>
  );
}
