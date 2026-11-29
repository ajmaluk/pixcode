import { useEffect, useState } from "react";

/** The entry method of the Highspeed input box: activation plays the activation effect, and restore directly presents the stable state. */
export type HighspeedComposerEntrance = "activation" | "restore";

function resolveEntrance(
  cardId: string | null,
  activationCardId: string | null,
): HighspeedComposerEntrance {
  return cardId !== null && cardId === activationCardId ? "activation" : "restore";
}

/**
 * Lock the entry method by cardId: only when the one-time activation request registered by the host hits the current card, the activation effect will be played.
 * Switching back to Task, snapshot recovery and component remounting will all restore (spec §9.2).
 * The consumption request is called back immediately after locking. Subsequent remounts cannot read the request, so they will not be replayed.
 */
export function useHighspeedComposerEntrance({
  cardId,
  activationCardId,
  onActivationApplied,
}: {
  cardId: string | null;
  activationCardId: string | null;
  onActivationApplied?: (cardId: string) => void;
}): HighspeedComposerEntrance {
  const [latch, setLatch] = useState(() => ({
    cardId,
    entrance: resolveEntrance(cardId, activationCardId),
  }));
  let current = latch;
  if (latch.cardId !== cardId) {
    // When the card identity changes, it is re-locked during the rendering period to prevent the new card from rendering one frame in the old admission method first.
    current = { cardId, entrance: resolveEntrance(cardId, activationCardId) };
    setLatch(current);
  }
  const appliedActivationCardId = current.entrance === "activation" ? current.cardId : null;
  useEffect(() => {
    if (appliedActivationCardId !== null) onActivationApplied?.(appliedActivationCardId);
  }, [appliedActivationCardId, onActivationApplied]);
  return current.entrance;
}
