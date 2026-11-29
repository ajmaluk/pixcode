// @pixcode-dev/plugin-api/sessions (docs/plugins/extension-host.md §17.9): session projection v1, session action inputs/results, and read events.
export type {
  // Session actions: SessionActionInput<"createSession">, etc.
  SessionAction,
  SessionActionInput,
  SessionActionResult,
  // Session references (passed verbatim from reads to write actions)
  AppProjectRef,
  AppSessionRef,
  AppWorkspaceRef,
  // Read connections (§17.5)
  SessionConversationEvent,
  SessionListEvent,
  SessionListRow,
  SessionReadRowsInput,
  SessionReadRowsResult,
  SessionRow,
  SessionRowsEvent,
  SessionTargetInput,
  // Answering approvals/questions and switching permission mode (§17.12)
  ExtensionAnswerableInteractionKind,
  ExtensionPermissionMode,
  SessionInteractionsEvent,
  SessionResolveInteractionInput,
  SessionResolveInteractionResult,
  SessionSetPermissionModeInput,
  SessionSetPermissionModeResult,
} from "@pixcode/shared/extension-host";
