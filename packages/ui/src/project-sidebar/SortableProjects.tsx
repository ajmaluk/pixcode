import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { VirtualProject } from "@/project-sidebar/contract.js";
import { projectKey } from "@/project-sidebar/view.js";

// Bug root cause: Inline options will cause useSensor to rebuild activators/listeners every time the directory is updated.
// Penetrate the project memo by dragging the Context. The configuration does not change with task activities, just keep the same object.
const pointerOptions = { activationConstraint: { distance: 6 } };
const keyboardOptions = { coordinateGetter: sortableKeyboardCoordinates };

/** Reason: Native HTML drag and drop only changes the order after drop, and lacks the adjacent row displacement animation of the old project tree. */
export function SortableProjects({
  projects,
  renderProject,
  onReorder,
}: {
  projects: VirtualProject[];
  renderProject(project: VirtualProject): ReactNode;
  onReorder(active: string, over: string): void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, pointerOptions),
    useSensor(KeyboardSensor, keyboardOptions),
  );
  // The new items array is passed through the row memo via the SortableContext; only membership or order changes are published.
  const selectItemIds = useShallow((items: VirtualProject[]) => items.map(projectKey));
  const itemIds = selectItemIds(projects);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) onReorder(String(active.id), String(over.id));
      }}
    >
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        {projects.map(renderProject)}
      </SortableContext>
    </DndContext>
  );
}
