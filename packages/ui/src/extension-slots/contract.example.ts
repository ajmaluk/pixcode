import type { ComposerStatusSlotProps } from "@/extension-slots/contract.js";

// The input box toolbar is hung on the left side of the usage ring. composer.status: Pass the current workspace and session (the draft is a warm-up session).
export const composerStatusSlotExample: ComposerStatusSlotProps = {
  workspacePath: "/Users/dev/project",
  workspaceIdentity: null,
  sessionId: "sess_00000000-0000-4000-8000-000000000000",
};
