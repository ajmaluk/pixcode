import type { Locale, PostUpdateReleaseNotesPayload } from "@pixcode/shared";

export type LocalizedUpdateReleaseNotes = {
  title: string;
  markdown: string;
};

export function getLocalizedUpdateReleaseNotes(
  payload: PostUpdateReleaseNotesPayload | undefined,
  locale: Locale,
): LocalizedUpdateReleaseNotes | null {
  if (!payload) {
    return null;
  }

  const defaultReleaseNotes = {
    title: payload.title,
    markdown: payload.markdown,
  };

  return (
    payload.releaseNotesByLocale?.[locale] ??
    // There are only two sets of release notes, Chinese and English; ja-JP/ru-RU/ko-KR use English first, and cannot directly drop to Chinese.
    (locale !== "zh-CN" ? payload.releaseNotesByLocale?.["en-US"] : undefined) ??
    (locale === "zh-CN"
      ? defaultReleaseNotes
      : (payload.releaseNotesByLocale?.["zh-CN"] ?? defaultReleaseNotes))
  );
}

export function formatUpdateReleaseDate(
  releaseDate: string | undefined,
  locale: Locale,
): string | null {
  if (!releaseDate) {
    return null;
  }

  const date = new Date(releaseDate);
  if (Number.isNaN(date.getTime())) {
    return releaseDate;
  }

  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    // The update feed's releaseDate is usually UTC zero. Formatting in the user's local time zone will make
    // Time zones such as America are displayed as the previous day. When only the release date is displayed in hover, the feed date should be kept stable.
    timeZone: "UTC",
  }).format(date);
}
