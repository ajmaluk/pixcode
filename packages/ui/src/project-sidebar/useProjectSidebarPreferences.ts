import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ProjectAvailability,
  ProjectSidebarView,
  VirtualProject,
} from "@/project-sidebar/contract.js";
import { projectKey } from "@/project-sidebar/view.js";
import { getSafeLocalStorage } from "@/lib/browserEnvironment.js";
import { readWorkspaceExpansionState } from "@/lib/workspaceExpansionPreference.js";

import { reconcileProjectOrder, moveProjectOrder } from "@/project-sidebar/projectOrder.js";

import { readProjectSidebarView } from "@/project-sidebar/view-preference.js";

const KEY = "pixcode-project-sidebar-preferences";
const EMPTY_AVAILABILITY: ReadonlyMap<string, ProjectAvailability> = new Map();
interface Preferences {
  order: string[];
  view: ProjectSidebarView;
  expanded: Record<string, boolean>;
}
function read(key: string): Record<string, unknown> {
  try {
    return JSON.parse(getSafeLocalStorage()?.getItem(key) ?? "{}") ?? {};
  } catch {
    return {};
  }
}
function write(key: string, value: unknown) {
  try {
    getSafeLocalStorage()?.setItem(key, JSON.stringify(value));
  } catch {
    /* When the browser disables storage, it still maintains the current window preference and does not affect the Host command. */
  }
}
export function useProjectSidebarPreferences(
  projects: VirtualProject[],
  loading: boolean,
  availability: ReadonlyMap<string, ProjectAvailability> = EMPTY_AVAILABILITY,
) {
  const upgradeKeys = useMemo(
    () =>
      new Map(
        [...availability].flatMap(([key, value]) =>
          value.upgradeEntryId ? [[`legacy:${value.upgradeEntryId}`, key] as const] : [],
        ),
      ),
    [availability],
  );
  const [legacyExpansion] = useState(readWorkspaceExpansionState);
  const [preferences, setPreferences] = useState<Preferences>(() => {
    const saved = read(KEY);
    return {
      order: reconcileProjectOrder(
        Array.isArray(saved.order)
          ? saved.order.filter((key): key is string => typeof key === "string")
          : [],
        loading ? [] : projects.map(projectKey),
        upgradeKeys,
      ),
      // Views are compatible with the old selection; projects/timelines retain their respective ordering, and groups use the Host's manual ordering.
      view: readProjectSidebarView(),
      expanded:
        saved.expanded && typeof saved.expanded === "object"
          ? Object.fromEntries(
              Object.entries(saved.expanded).filter(([, v]) => typeof v === "boolean"),
            )
          : {},
    };
  });
  useEffect(() => {
    const receive = (event: StorageEvent) => {
      if (event.key !== KEY || !event.newValue) return;
      try {
        const value = JSON.parse(event.newValue) as Partial<Preferences>;
        if (!Array.isArray(value.order) || !value.order.every((key) => typeof key === "string"))
          return;
        // Storage events come from other windows on the same console; they are not written back when received to avoid overwriting each other's new order.
        setPreferences((previous) => ({
          ...previous,
          order: [...new Set(value.order)],
          view:
            value.view === "timeline" || value.view === "grouped" || value.view === "unread"
              ? value.view
              : "projects",
          expanded:
            value.expanded && typeof value.expanded === "object"
              ? Object.fromEntries(
                  Object.entries(value.expanded).filter(
                    ([, expanded]) => typeof expanded === "boolean",
                  ),
                )
              : previous.expanded,
        }));
      } catch {
        /* Corrupted preferences do not affect the current project directory. */
      }
    };
    window.addEventListener("storage", receive);
    return () => window.removeEventListener("storage", receive);
  }, []);
  const currentKeys = JSON.stringify(projects.map(projectKey));
  useEffect(() => {
    if (loading) return;
    setPreferences((previous) => {
      const order = reconcileProjectOrder(
        previous.order,
        JSON.parse(currentKeys) as string[],
        upgradeKeys,
      );
      if (
        order.length === previous.order.length &&
        order.every((key, index) => key === previous.order[index])
      )
        return previous;
      const next = { ...previous, order };
      write(KEY, next);
      return next;
    });
  }, [currentKeys, loading, upgradeKeys]);
  const changeOrder = useCallback(
    (change: (order: string[]) => string[]) => {
      setPreferences((previous) => {
        const next = {
          ...previous,
          order: change(reconcileProjectOrder(previous.order, [], upgradeKeys)),
        };
        write(KEY, next);
        return next;
      });
    },
    [upgradeKeys],
  );
  const update = useCallback(
    (patch: Partial<Preferences>) =>
      setPreferences((previous) => {
        const next = { ...previous, ...patch };
        write(KEY, next);
        return next;
      }),
    [],
  );
  const setView = useCallback((view: ProjectSidebarView) => update({ view }), [update]);
  // Reason: Rebuilding the expansion callback when the preference changes will penetrate the memo of all items and block the first frame of the folding animation.
  // Commands remain stable, functional updates read the latest preferences, and continuous switching and cross-window updates do not overwrite other projects.
  const setExpanded = useCallback((project: VirtualProject, expanded: boolean) => {
    setPreferences((previous) => {
      const next = {
        ...previous,
        expanded: { ...previous.expanded, [projectKey(project)]: expanded },
      };
      write(KEY, next);
      return next;
    });
  }, []);
  return useMemo(
    () => ({
      order: preferences.order,
      prepend: (project: VirtualProject) =>
        changeOrder((order) => [
          projectKey(project),
          ...order.filter((key) => key !== projectKey(project)),
        ]),
      sort: (items: VirtualProject[]) => {
        // Deleting only removes rows from the authoritative directory; clearing the sort key in advance will append the old rows before the refresh to the end, causing jumps.
        const order = reconcileProjectOrder(preferences.order, items.map(projectKey), upgradeKeys);
        const positions = new Map(order.map((key, index) => [key, index]));
        return [...items].sort(
          (a, b) => positions.get(projectKey(a))! - positions.get(projectKey(b))!,
        );
      },
      reorder: (section: VirtualProject[], active: string, over: string) =>
        changeOrder((order) => moveProjectOrder(order, section.map(projectKey), active, over)),
      view: preferences.view,
      setView,
      isExpanded: (project: VirtualProject) =>
        preferences.expanded[projectKey(project)] ??
        // Refactoring cannot discard the collapse preference of the old single directory; remote and multi-root do not guess the identity based on the local path.
        (project.hostId === "local" && project.roots.length === 1
          ? legacyExpansion[project.roots[0]!.rootPath] !== false
          : true),
      setAllExpanded: (items: VirtualProject[], expanded: boolean) =>
        setPreferences((previous) => {
          // Batch operations still write the same preference object to avoid item-by-item updates covering other items in the same batch.
          const next = {
            ...previous,
            expanded: {
              ...previous.expanded,
              ...Object.fromEntries(items.map((project) => [projectKey(project), expanded])),
            },
          };
          write(KEY, next);
          return next;
        }),
      setExpanded,
    }),
    [preferences, changeOrder, setView, setExpanded, legacyExpansion, upgradeKeys],
  );
}
