import type {
  ConversationRow,
  TurnHeaderRow,
  UserInputRow,
  WorkflowLaunchMeta,
} from "@pixcode/shared/pixcode-protocol-v4";

/**
 * The hub directly activates the rules of the wheel in transcription.
 *
 * Start metadata turnHeader first (live projection authority), fall back to the same copy on user-visible lines (cold recovery hydration is also written in
 * userInput line). The workflowLaunch user row for that round is not a visible input when metadata is present - its body is model-oriented
 * Standard English sentence, the wheel is represented by the run card; both are absent
 * That is, return to normal rendering (that sentence becomes a bubble).
 */
export function resolveWorkflowLaunchMeta(
  header: TurnHeaderRow | undefined,
  userInputs: readonly UserInputRow[],
): WorkflowLaunchMeta | undefined {
  if (header?.origin !== "workflowLaunch") return undefined;
  return (
    header.workflowLaunch ??
    userInputs.find((row) => row.workflowLaunch !== undefined)?.workflowLaunch
  );
}

/** User line that starts the wheel: Metadata is represented by the run card when present, with no visible input or streams. */
export function isWorkflowLaunchUserInputRow(row: ConversationRow): boolean {
  return row.kind === "userInput" && row.origin === "workflowLaunch";
}
