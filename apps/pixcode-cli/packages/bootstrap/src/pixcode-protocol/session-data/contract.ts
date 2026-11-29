// cli-session-data External contract: v4/storage/sessionData/* The narrow host interface that the execution surface depends on.
// Specifications: docs/superpowers/specs/2026-10-24-project-management.md "Completely delete data".
import type { SessionStorePort } from "@pixcode/contracts";
import type { SessionDataFilesPort } from "@pixcode/adapters/storage";

export interface SessionDataHost {
  store: Required<
    Pick<SessionStorePort, "listOwnedSessionTrees" | "listArtifactReferrers" | "purgeSessions">
  >;
  files: SessionDataFilesPort;
  /** Whether the loaded session of this process is busy; if not loaded, return null. */
  residency(sessionId: string): "busy" | "idle" | null;
  /** Release the running state of the loaded idle session; do not publish session.removed (the session is still alive before the deletion is successful). */
  release(sessionId: string): Promise<void>;
  /** Remove from all sessions-index projections of this process; also do it when the session is not loaded to prevent the next snapshot from being resurrected. */
  forgetIndexed(sessionId: string): void;
}
