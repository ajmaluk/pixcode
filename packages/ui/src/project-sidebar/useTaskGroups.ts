import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import type {
  GroupTaskRef,
  MoveGroupNode,
  ProjectTree,
  TaskGroup,
  TaskGroupStructure,
} from "@/project-sidebar/contract.js";
import { groupTaskRef } from "@/project-sidebar/grouped-view.js";
import { logger } from "@/logger.js";
const EMPTY: TaskGroupStructure = { groups: [], members: [], order: [] };
/** Control-side only subscription; the three filter views and all task menus share the same accepted structure. */
export function useTaskGroups(tree: ProjectTree) {
  const services = useBaseWorkspaceServices();
  const service = services.taskGroupService;
  const [structure, setStructure] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const serial = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++serial.current;
    if (!service) {
      setStructure(EMPTY);
      return;
    }
    try {
      const next = await service.read();
      if (request === serial.current) {
        setStructure(next);
        setError(null);
      }
    } catch (cause) {
      if (request === serial.current) {
        setError(String(cause));
        logger.error("[task-groups] Failed to read groups", cause);
      }
    }
  }, [service]);
  useEffect(() => {
    void refresh();
    const subscription = services.broadcastService.onMessage((event) => {
      if (event.channel === "state:task-groups") void refresh();
    });
    return () => {
      serial.current++;
      subscription.dispose();
    };
  }, [services.broadcastService, refresh]);
  // Active times/streams do not trigger registration; only first-time identification, system marking, and explicit deletion have organized semantics.
  const signature = useMemo(() => {
    // It turns out that every activity render is sorted and serialized over and over again in the comparator; the keys are only calculated once when the fact input changes.
    const entries = [
      ...tree.tasks.map((task) => [groupTaskRef(task), task.cronAutomationId, task.offPeakTaskId]),
      ...(tree.deletedTasks ?? []).map((task) => [task, "deleted"]),
    ].map((entry) => JSON.stringify(entry));
    entries.sort((a, b) => a.localeCompare(b));
    return `[${entries.join(",")}]`;
  }, [tree.tasks, tree.deletedTasks]);
  useEffect(() => {
    if (!service) return;
    const entries = JSON.parse(signature) as Array<[GroupTaskRef]>;
    const byHost = new Map<string, GroupTaskRef[]>();
    for (const [task] of entries) {
      const refs = byHost.get(task.hostId) ?? [];
      refs.push(task);
      byHost.set(task.hostId, refs);
    }
    let active = true;
    void Promise.allSettled(
      [...byHost.values()].map(async (tasks) => {
        // The same Host is batched sequentially to prevent the large database from exceeding the command limit; the failure of one device will not overwrite the organization status of other devices.
        for (let start = 0; start < tasks.length; start += 5000)
          await service.admit({ tasks: tasks.slice(start, start + 5000) });
      }),
    ).then((results) => {
      for (const result of results)
        if (result.status === "rejected")
          logger.warn(
            "[task-groups] Task registration is not completed and the original structure is retained.",
            result.reason,
          );
      if (active) void refresh();
    });
    return () => {
      active = false;
    };
  }, [service, signature, refresh]);
  const required = useCallback(() => {
    if (!service) throw new Error("task-group.service-unavailable");
    return service;
  }, [service]);
  const save = useCallback(
    async (input: { id?: string; title?: string; color?: TaskGroup["color"] }) => {
      const result = await required().save(input);
      await refresh();
      return result;
    },
    [required, refresh],
  );
  const move = useCallback(
    async (input: MoveGroupNode) => {
      await required().move(input);
      await refresh();
    },
    [required, refresh],
  );
  const ungroup = useCallback(
    async (id: string) => {
      await required().ungroup(id);
      await refresh();
    },
    [required, refresh],
  );
  const parents = useMemo(
    () =>
      new Map(
        structure.members.map((member) => [
          JSON.stringify([member.workspaceKey, member.taskId]),
          member.groupId,
        ]),
      ),
    [structure],
  );
  return useMemo(
    () => ({
      structure,
      parents,
      error,
      refresh,
      save,
      move,
      ungroup,
      available: Boolean(service),
    }),
    [structure, parents, error, refresh, save, move, ungroup, service],
  );
}
