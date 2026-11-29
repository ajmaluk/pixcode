import type { PixCodeSessionStateSnapshot } from "@pixcode/shared";
import type {
  PixCodeSessionWorkspaceTarget,
  PixCodeTaskTarget,
} from "#src/pixcode-session/pixcodeSession.js";

function getWorkspaceKey(target: PixCodeSessionWorkspaceTarget): string {
  return target.workspaceIdentity?.trim() || target.workspacePath;
}

function getSessionScopedKey(target: PixCodeTaskTarget): string {
  return `${getWorkspaceKey(target)}\0${target.sessionId}`;
}

export function createPixCodeDeferredDraftRegistry() {
  const sessionKeys = new Set<string>();

  return {
    remember(params: PixCodeSessionWorkspaceTarget, snapshot: PixCodeSessionStateSnapshot): void {
      sessionKeys.add(
        getSessionScopedKey({
          workspacePath: snapshot.session.workspace.workspacePath,
          workspaceIdentity:
            snapshot.session.workspace.workspaceIdentity ?? params.workspaceIdentity,
          sessionId: snapshot.session.sessionId,
        }),
      );
    },

    has(target: PixCodeTaskTarget): boolean {
      return sessionKeys.has(getSessionScopedKey(target));
    },

    forget(target: PixCodeTaskTarget): void {
      sessionKeys.delete(getSessionScopedKey(target));
    },
  };
}
