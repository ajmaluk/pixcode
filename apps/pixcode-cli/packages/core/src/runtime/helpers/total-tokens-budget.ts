import { TOTAL_TOKENS_BUDGET } from "../../context/total-tokens.js";

/**
 * A budget count of one copy per runtime (one for the main session, one for each child agent). Only in memory, restart when resume.
 * Context = the latest input + output of the assistant with usage.
 */
export interface TotalTokensBudgetState {
  /** Context accumulation before auto/reactive compaction in this runtime. */
  rolledOver: number;
  /** rolledOver + context for the most recent restart. */
  anchor: number;
  /** The used amount only increases but does not decrease; it will be reset to zero when restarting. */
  maxUsed: number;
}

/** Enter the reason for collection of attachments, record it at the location where the collection is requested, and do not push back from the end of the history. */
export type InputAttachmentCollectionReason = "turn_input" | "tool_batch" | "text_guide";

export function createTotalTokensBudgetState(): TotalTokensBudgetState {
  return { rolledOver: 0, anchor: 0, maxUsed: 0 };
}

export function reanchorTotalTokensBudget(
  state: TotalTokensBudgetState,
  context: number,
): TotalTokensBudgetState {
  return { ...state, anchor: state.rolledOver + context, maxUsed: 0 };
}

export function rollOverTotalTokensBudget(
  state: TotalTokensBudgetState,
  context: number,
): TotalTokensBudgetState {
  return { ...state, rolledOver: state.rolledOver + context };
}

export function consumeTotalTokensBudget(
  state: TotalTokensBudgetState,
  context: number,
): { remaining: number; state: TotalTokensBudgetState } {
  const used = Math.max(state.maxUsed, state.rolledOver + context - state.anchor);
  return {
    remaining: Math.max(0, TOTAL_TOKENS_BUDGET - used),
    state: { ...state, maxUsed: used },
  };
}

/**
 * Only the input from the user in the main session is recalculated: the first round is the real user prompt, or the guide taken out after the plain text reply
 * There are some steered by users themselves. Guides such as mailboxes and tool follow-up will remind you as usual, but the countdown will not be reset to full.
 * The tool will always remind you after batching; it will not remind you at the beginning of rounds with non-real inputs such as goal continuation and sub-agent tasks.
 */
export function decideTotalTokensReminder(input: {
  reason: InputAttachmentCollectionReason;
  mainSession: boolean;
  /** The input that triggered this collection came from the user himself; `tool_batch` does not look at it. */
  fromUser: boolean;
}): { emit: boolean; reanchor: boolean } {
  const userInMainSession = input.mainSession && input.fromUser;
  switch (input.reason) {
    case "turn_input":
      return { emit: userInMainSession, reanchor: userInMainSession };
    case "tool_batch":
      return { emit: true, reanchor: false };
    case "text_guide":
      return { emit: true, reanchor: userInMainSession };
  }
}
