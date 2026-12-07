import {
  compareCompatibilityVersions,
  getReleaseNotes,
  PIXCODE_VERSION,
  type PostUpdateReleaseNotesPayload,
  type ReleaseNoteEntry,
  type ReleaseNoteKind,
} from "@pixcode/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { PostUpdateReleaseNotesDialog } from "@/root/PostUpdateReleaseNotesDialog.js";

const SEEN_VERSION_STORAGE_KEY = "pixcode:release-notes-seen-version";
const CHANGELOG_URL = "https://pixcode.uthakkan.in/changelog";
const STORED_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const SECTION_LABEL_IDS: Record<ReleaseNoteKind, string> = {
  features: "releaseNotes.section.features",
  improvements: "releaseNotes.section.improvements",
  fixes: "releaseNotes.section.fixes",
};

type Intl = ReturnType<typeof usePixCodeIntl>["intl"];

function readSeenVersion(): string | null {
  try {
    const value = window.localStorage.getItem(SEEN_VERSION_STORAGE_KEY);
    return value && STORED_VERSION_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function writeSeenVersion(version: string): void {
  try {
    window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, version);
  } catch (error) {
    // Restricted WebViews and private mode can reject storage; the dialog may reappear next launch.
    logger.warn("[ReleaseNotes] Failed to record the acknowledged version", { error });
  }
}

function isNewerVersion(current: string, previous: string): boolean {
  try {
    return compareCompatibilityVersions(current, previous) > 0;
  } catch {
    return false;
  }
}

/** Converts the bundled entry to the markdown the shared release-notes dialog renders. */
function buildReleaseNotesMarkdown(notes: ReleaseNoteEntry, intl: Intl): string {
  const lines = [
    `**v${notes.version} · ${notes.date}**`,
    "",
    notes.headline,
    "",
    notes.summary,
    "",
  ];
  for (const section of notes.sections) {
    lines.push(`### ${intl.formatMessage({ id: SECTION_LABEL_IDS[section.kind] })}`, "");
    for (const item of section.items) lines.push(`- ${item}`);
    lines.push("");
  }
  lines.push(`[${intl.formatMessage({ id: "releaseNotes.viewAll" })}](${CHANGELOG_URL})`);
  return lines.join("\n");
}

/**
 * Shows the bundled release notes once per version through the shared post-update dialog. The
 * running version and the stored acknowledgement fully decide visibility, so Desktop relaunches,
 * Web reloads, and updates whose feed carried no notes all behave the same.
 */
export function ReleaseNotesDialogController() {
  const { intl } = usePixCodeIntl();
  const platform = usePlatform();
  const notes = useMemo(() => getReleaseNotes(PIXCODE_VERSION), []);
  const [payload, setPayload] = useState<PostUpdateReleaseNotesPayload | null>(null);

  useEffect(() => {
    if (!notes) {
      writeSeenVersion(PIXCODE_VERSION);
      return;
    }
    const seen = readSeenVersion();
    if (!seen || !isNewerVersion(PIXCODE_VERSION, seen)) {
      writeSeenVersion(PIXCODE_VERSION);
      return;
    }
    setPayload({
      version: notes.version,
      title: intl.formatMessage({ id: "releaseNotes.title" }, { version: notes.version }),
      markdown: buildReleaseNotesMarkdown(notes, intl),
      releaseDate: notes.date,
    });
  }, [intl, notes]);

  const handleAcknowledge = useCallback(() => {
    writeSeenVersion(PIXCODE_VERSION);
    setPayload(null);
  }, []);

  const handleOpenExternalUrl = useCallback(
    (url: string) => {
      platform.openExternal(url);
    },
    [platform],
  );

  return (
    <PostUpdateReleaseNotesDialog
      payload={payload}
      onAcknowledge={handleAcknowledge}
      onOpenExternalUrl={handleOpenExternalUrl}
    />
  );
}
