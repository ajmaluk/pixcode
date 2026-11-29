// The selection "comment" entry is only open to the CLI that declares conversationQuoteComment: the old CLI will silently strip the reference.
// comment/agent, the user sees the comment but the model does not. When the query fails, the old host or the remote end is not implemented, it will be hidden as not supported.
import { useEffect, useState } from "react";
import { useServices } from "@/hooks/useServices.js";
import { logger } from "@/logger.js";

export function useSelectionCommentSupport(
  workspacePath: string,
  workspaceIdentity: string | undefined,
  enabled: boolean,
): boolean {
  const { pixcodeAgentService } = useServices();
  const key = `${workspaceIdentity?.trim() ?? ""}\0${workspacePath}`;
  const [state, setState] = useState<{ key: string; supported: boolean } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    const query = pixcodeAgentService.supportsConversationQuoteComment;
    if (typeof query !== "function") return;
    query
      .call(pixcodeAgentService, {
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
      })
      .then(
        (supported) => {
          if (!disposed) setState({ key, supported: supported === true });
        },
        (error: unknown) => {
          logger.warn("[selection-comment] Failed to read comments, hiding batch injection port", {
            error,
          });
          if (!disposed) setState({ key, supported: false });
        },
      );
    return () => {
      disposed = true;
    };
  }, [enabled, key, workspaceIdentity, workspacePath, pixcodeAgentService]);
  return enabled && state?.key === key && state.supported;
}
