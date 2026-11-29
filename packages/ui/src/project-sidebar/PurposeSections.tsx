import { useState, type ReactNode } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Plus, MessageCirclePlus, ListChevronsDownUp, ListChevronsUpDown } from "lucide-react";
import { WorkspacePurposeSection } from "@/WorkspaceSidebar/WorkspacePurposeSection.js";
import {
  readSidebarPurposeSectionPreferences,
  persistSidebarPurposeSectionPreferences,
  reorderSidebarPurposeSections,
} from "@/lib/sidebarPurposeSectionPreferences.js";
import { Button } from "@/components/ui/button.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

// Reason: Horizontal dragging will widen the sidebar of overflow-y:auto and trigger horizontal automatic scrolling; fix the vertical axis before collision calculation.
const sectionDragModifiers: Modifier[] = [({ transform }) => ({ ...transform, x: 0 })];

/** Folding and partitioning order continue to use old preferences; project/task data is always provided by the Host. */
export function PurposeSections({
  projects,
  tasks,
  onAdd,
  onCreate,
  hasExpandedProjects,
  canToggleProjects,
  onToggleProjects,
}: {
  projects: ReactNode;
  tasks: ReactNode;
  onAdd(): void;
  onCreate(): void;
  hasExpandedProjects: boolean;
  canToggleProjects: boolean;
  onToggleProjects(): void;
}) {
  const { intl } = usePixCodeIntl();
  const msg = (id: string) => intl.formatMessage({ id: `project.${id}` });
  const [preferences, setPreferences] = useState(readSidebarPurposeSectionPreferences);
  const update = (next: typeof preferences) => {
    setPreferences(next);
    persistSidebarPurposeSectionPreferences(next);
  };
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={sectionDragModifiers}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          update({
            ...preferences,
            sectionOrder: reorderSidebarPurposeSections(
              preferences.sectionOrder,
              String(active.id),
              String(over.id),
            ),
          });
      }}
    >
      <SortableContext items={preferences.sectionOrder} strategy={verticalListSortingStrategy}>
        {/* Reason: The auto column is stretched by the scrolling copy of the long title, and the overflow detection repeatedly adds and deletes copies, causing the entire column to flash;
            Use minmax(0, 1fr) for a single column, and only the sidebar determines the width, so that the paging button can be stably centered. */}
        <div className="grid grid-cols-1 gap-3" data-purpose-section-list="true">
          {preferences.sectionOrder.map((id) => {
            const isProject = id === "projects";
            const title = msg(isProject ? "projects" : "tasks");
            const section = (
              <WorkspacePurposeSection
                sortableId={id}
                title={title}
                dragHandleLabel={intl.formatMessage(
                  { id: "workspaceSidebar.reorderSection" },
                  { section: title },
                )}
                testId={isProject ? "project-section" : "conversation-section"}
                open={isProject ? preferences.projectsExpanded : preferences.conversationsExpanded}
                onOpenChange={(open) =>
                  update({
                    ...preferences,
                    [isProject ? "projectsExpanded" : "conversationsExpanded"]: open,
                  })
                }
                action={
                  <>
                    {isProject && (
                      <ControlHintTooltip
                        title={msg(hasExpandedProjects ? "collapseAll" : "expandAll")}
                      >
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-foreground-subtle hover:text-foreground"
                          data-testid="virtual-project-toggle-all"
                          aria-label={msg(hasExpandedProjects ? "collapseAll" : "expandAll")}
                          disabled={!canToggleProjects}
                          onClick={onToggleProjects}
                        >
                          {hasExpandedProjects ? (
                            <ListChevronsDownUp className="size-3.5" />
                          ) : (
                            <ListChevronsUpDown className="size-3.5" />
                          )}
                        </Button>
                      </ControlHintTooltip>
                    )}
                    <ControlHintTooltip title={msg(isProject ? "new" : "createTask")}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-foreground-subtle hover:text-foreground"
                        data-testid={isProject ? "virtual-project-add" : "virtual-project-new-task"}
                        aria-label={msg(isProject ? "new" : "createTask")}
                        onClick={isProject ? onAdd : onCreate}
                      >
                        {isProject ? (
                          <Plus className="size-3.5" />
                        ) : (
                          <MessageCirclePlus className="size-3.5" />
                        )}
                      </Button>
                    </ControlHintTooltip>
                  </>
                }
              >
                {isProject ? projects : tasks}
              </WorkspacePurposeSection>
            );
            return <div key={id}>{section}</div>;
          })}
        </div>
      </SortableContext>
    </DndContext>
  );
}
