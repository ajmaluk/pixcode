import { sortByCompleteIndex, type ToolPart } from "@pixcode/contracts";

export function selectToolPartsForHistory(parts: ToolPart[]): ToolPart[] {
  // If the early execution fails or the recovery is interrupted, another part will be created; the same statement will only restore the last newly created record, and the late update of the old part will not affect the selection.
  // The physical order of the selected records is preserved, and the original parts are still available for UI and file read state recovery.
  const latestByCallId = new Map(parts.map((part) => [part.callID, part]));
  const latestParts = parts.filter((part) => latestByCallId.get(part.callID) === part);
  // Read-only tools may be flushed first; provider calls/results share the same ordering and do not change the original parts of the UI.
  // Sort by blockIndex (new record) and declarationIndex (old record); if the entire group is missing a serial number, the original order will be retained.
  // Whether the serial number is legal is determined by isBlockIndex in the same way as for libraries and request projections: null, negative numbers, and decimals are treated as missing and do not participate in sorting.
  return (
    sortByCompleteIndex(latestParts, (part) => part.blockIndex) ??
    sortByCompleteIndex(latestParts, (part) => part.declarationIndex) ??
    latestParts
  );
}
