import type { ProjectSidebarView } from "@/project-sidebar/contract.js";
import { getSafeLocalStorage } from "@/lib/browserEnvironment.js";
export function readProjectSidebarView(
  storage: Pick<Storage, "getItem"> | null = getSafeLocalStorage(),
): ProjectSidebarView {
  const read = (key: string): Record<string, unknown> => {
    try {
      return JSON.parse(storage?.getItem(key) ?? "null") ?? {};
    } catch {
      return {};
    }
  };
  const current = read("pixcode-project-sidebar-preferences").view;
  if (
    current === "projects" ||
    current === "grouped" ||
    current === "timeline" ||
    current === "unread"
  )
    return current;
  // Reason: Refactoring changed the preference key; ignoring the old organizeBy will cause users who originally selected the group to jump back to the project after upgrading.
  // Migrate only if there are no valid new choices and cannot overwrite the user's new choices on subsequent restarts.
  const legacy = read("pixcode-sidebar-task-preferences").organizeBy;
  return legacy === "grouped" ? "grouped" : legacy === "chronological" ? "timeline" : "projects";
}
