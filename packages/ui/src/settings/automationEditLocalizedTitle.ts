/**
 * Only the automatically populated default title of the created page will be synced.
 *
 * The default title only read the locale when the form was initialized. After switching the language, other copywriting was updated, but the input box retained the old language.
 * User input, template drafts, and saved task titles are business data and cannot be overwritten by switching interface languages.
 */
export function resolveLocalizedAutomationCreateTitle({
  currentTitle,
  hasInitialDraft,
  isEditing,
  nextDefaultTitle,
  previousDefaultTitle,
  titleTouched,
}: {
  currentTitle: string;
  hasInitialDraft: boolean;
  isEditing: boolean;
  nextDefaultTitle: string;
  previousDefaultTitle: string;
  titleTouched: boolean;
}): string {
  if (isEditing || hasInitialDraft || titleTouched || currentTitle !== previousDefaultTitle) {
    return currentTitle;
  }
  return nextDefaultTitle;
}
