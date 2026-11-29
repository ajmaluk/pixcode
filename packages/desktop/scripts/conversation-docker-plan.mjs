export const VERIFIED_DOCKER_TABLE_END_MARKER = "<!-- conversation-session-verified-table-end -->";

export function insertVerifiedDockerSpecRow(text, specRelFromDesktop) {
  const row = `| \`${specRelFromDesktop}\` | verified |`;
  if (text.includes(row) || text.includes(`| \`${specRelFromDesktop}\` |`)) {
    return { inserted: false, text };
  }
  if (!text.includes(VERIFIED_DOCKER_TABLE_END_MARKER)) {
    return {
      error: "Cannot find Docker suite table end marker",
      inserted: false,
      text,
    };
  }

  // Formatting will leave a blank line between the table and the closing tag; replacing the tag directly will write the new line as extra-table text.
  // Remove the trailing whitespace before the tag, allow the new line to follow the table, and retain the original line wrapping format of the document.
  const markerIndex = text.indexOf(VERIFIED_DOCKER_TABLE_END_MARKER);
  const tablePrefix = text.slice(0, markerIndex).trimEnd();
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  return {
    inserted: true,
    text: `${tablePrefix}${newline}${row}${newline}${text.slice(markerIndex)}`,
  };
}
