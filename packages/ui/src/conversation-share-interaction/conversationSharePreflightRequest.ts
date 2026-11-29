import type { ConversationSharePreflightRequest } from "@/conversation-share-interaction/contract.js";

/**
 * Preflight an effect's one-request generation. When cleaning, not only the debounce is canceled, but also the RPC callbacks that have been issued are invalidated.
 * Otherwise, if you reopen or quickly reselect the same scope after closing, the old success/failure will overwrite the new cache; the scope key cannot distinguish between these generations.
 */
export function scheduleConversationSharePreflightRequest<T>(
  options: ConversationSharePreflightRequest<T>,
): () => void {
  let active = true;
  const timer = setTimeout(() => {
    void Promise.resolve()
      .then(options.request)
      .then(
        (result) => {
          if (active) options.onResolved(result);
        },
        (error: unknown) => {
          if (active) options.onRejected(error);
        },
      )
      .catch((error: unknown) => {
        if (active) options.onError(error);
      });
  }, 150);
  return () => {
    active = false;
    clearTimeout(timer);
  };
}
