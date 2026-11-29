interface ConversationMessageEvidence {
  role: "user" | "assistant";
  text: string;
}

/** Only accept replies after this unique user line and before the next user line, excluding historical identical copywriting. */
export function hasAssistantReplyForUserTurn(
  rows: readonly ConversationMessageEvidence[],
  userMarker: string,
  replyMarker: string,
): boolean {
  const matches = rows.flatMap((row, index) =>
    row.role === "user" && row.text.includes(userMarker) ? [index] : [],
  );
  if (matches.length !== 1) return false;
  for (const row of rows.slice(matches[0]! + 1)) {
    if (row.role === "user") return false;
    if (row.text.includes(replyMarker)) return true;
  }
  return false;
}
