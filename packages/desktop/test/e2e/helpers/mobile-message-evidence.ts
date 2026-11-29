/** Both ends are reconciled based on actual user lines, and cannot be counted using the entire page of text (the same prompt will also appear in the title/side column). */
export function readV4UserMessagesInBrowser(
  paneTestId: string,
): Array<{ id: string; text: string }> {
  const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
  return Array.from(pane?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
    .filter((row) => row.getClientRects().length > 0 && row.classList.contains("group/user-row"))
    .map((row) => ({
      id: row.getAttribute("data-row-id") ?? "",
      text: row.innerText.replace(/\u00a0/gu, " ").trim(),
    }));
}
