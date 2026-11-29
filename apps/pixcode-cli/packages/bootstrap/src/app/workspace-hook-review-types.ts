import {
  SessionEventType,
  type WorkspaceHookBundleSnapshot,
  type WorkspaceHookReasonCode,
  type WorkspaceHookTrustRecord,
  type Logger,
  type WorkspaceHookAdmissionUpdatedPayload,
} from "@pixcode/contracts";
import type { WorkspaceHookRuntimeAdmissionPort, WorkspaceHookTrustCoordinator } from "@pixcode/core";
import type { WorkspaceHookReviewRequestPayload } from "@pixcode/shared/pixcode-protocol-v4";

export type WorkspaceHookReviewLifecycleEvent =
  | {
      type: typeof SessionEventType.WorkspaceHookReviewRequested;
      payload: { request: WorkspaceHookReviewRequestPayload };
    }
  | {
      type: typeof SessionEventType.WorkspaceHookReviewSettled;
      payload: {
        interactionId: string;
        state: "resolved" | "timed_out" | "configuration_error";
        reasonCode?: string;
      };
    }
  | {
      type: typeof SessionEventType.WorkspaceHookReviewSuperseded;
      payload: { interactionId: string; supersededByInteractionId: string };
    }
  | {
      type: typeof SessionEventType.WorkspaceHookAdmissionUpdated;
      payload: WorkspaceHookAdmissionUpdatedPayload;
    };

export interface WorkspaceHookReviewHostPort {
  taskId: string;
  runId: string;
  workspaceLabel: string;
  remoteSessionId?: string;
  emit(event: WorkspaceHookReviewLifecycleEvent): Promise<void>;
}

export interface WorkspaceHookReviewMutationPort {
  toggle(
    input: {
      snapshot: WorkspaceHookBundleSnapshot;
      reviewItemId: string;
      enabled: boolean;
    },
    onWriteCommitted: () => void | Promise<void>,
  ): Promise<WorkspaceHookBundleSnapshot>;
}

export interface WorkspaceHookTrustStoreMutationPort {
  grant(
    records: readonly WorkspaceHookTrustRecord[],
  ): Promise<{ records: WorkspaceHookTrustRecord[] }>;
  revoke(input: {
    workspaceIdentity: string;
    hookDeclarationDigests?: readonly string[];
  }): Promise<{ records: WorkspaceHookTrustRecord[] }>;
}

export type WorkspaceHookReviewCommandResult =
  | { accepted: true; reviewItemIds: string[] }
  | { accepted: false; reasonCode: WorkspaceHookReasonCode };

export interface WorkspaceHookReviewControllerOptions {
  admission: WorkspaceHookRuntimeAdmissionPort;
  appVersion?: string;
  coordinator: WorkspaceHookTrustCoordinator;
  host: WorkspaceHookReviewHostPort;
  logger?: Logger;
  mutation: WorkspaceHookReviewMutationPort;
  sessionId: string;
  store: Promise<WorkspaceHookTrustStoreMutationPort>;
  now?: () => number;
  createId?: () => string;
  /**
   * Resolve the workspaceIdentity of the command target (workspaceKey on the UI side: local path or remote identity) as
   * Hook Trust identity (D23) and compare with snapshot. Default is returned unchanged (equivalent in unmanaged worktree scenarios).
   */
  resolveTargetTrustIdentity?: (workspaceIdentity: string) => Promise<string>;
  /**
   * The workspaceKey of the session itself (local = workspacePath, remote = identity). External fields (audit request,
   * AdmissionUpdated); snapshot.workspaceIdentity is a Trust identity and is only used internally (D23).
   * The default falls back to snapshot.workspaceIdentity (the same for unmanaged worktrees).
   */
  workspaceKey?: string;
}
