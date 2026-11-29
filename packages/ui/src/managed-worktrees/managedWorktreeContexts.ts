// worktree related SessionPane → row component channel (docs/git/worktree.md §3.6).
// Use context instead of transparently transmitting props layer by layer: the fork destination only exists in the main workspace on the desktop, and is unavailable by default on mobile phones and old shells.
import { createContext, useContext } from "react";
import type { ConversationRowTarget } from "@pixcode/shared/pixcode-protocol-v4";

/**
 * Fork destination. When forkToWorktree is null, only the one-click behavior of "forking in the current directory" is retained;
 * available=false means that the entrance is visible but not supported by the Agent and is displayed as disabled;
 * inWorktree means that the parent task runs in the managed worktree, and the first item is "Fork in the current worktree".
 * value must be provided by memo, maintaining stable reference optimization of row components.
 */
export interface ForkDestinationValue {
  forkToWorktree: ((target: ConversationRowTarget) => void) | null;
  available: boolean;
  inWorktree: boolean;
}

export const ForkDestinationContext = createContext<ForkDestinationValue>({
  forkToWorktree: null,
  available: false,
  inWorktree: false,
});

export function useForkDestination(): ForkDestinationValue {
  return useContext(ForkDestinationContext);
}
