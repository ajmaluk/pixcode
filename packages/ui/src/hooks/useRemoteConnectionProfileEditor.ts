import { useCallback, useState } from "react";
import type { ConnectionProfile } from "@pixcode/shared";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";

/** The edit box only retains the form draft; when opened, the authoritative record is read according to the connection associated with the current display state. */
export function useRemoteConnectionProfileEditor() {
  const management = useBaseWorkspaceServices().sourceServerManagementService;
  const [editing, setEditing] = useState<{
    profile: ConnectionProfile;
    focusField: "host" | "auth";
  } | null>(null);
  const openEditor = useCallback(
    async (profileId: string, focusField: "host" | "auth") => {
      if (!management) return;
      const snapshot = await management.getSnapshot();
      const profile = snapshot.profiles.find(
        (candidate) => candidate.profileId === profileId && candidate.lifecycleState !== "retired",
      );
      if (!profile)
        throw Object.assign(new Error("Connection profile unavailable"), {
          code: "connection-profile-unavailable",
        });
      setEditing({ profile, focusField });
    },
    [management],
  );
  return { management, editing, openEditor, closeEditor: () => setEditing(null) };
}
