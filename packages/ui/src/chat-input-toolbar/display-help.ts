import type { PixCodeProvider } from "@pixcode/shared";

export const PIXCODE_MODE_OPTION_LABEL_IDS: Record<PixCodeProvider, Record<string, string>> = {
  glm: {
    default: "mode.label.glm.default",
    build: "mode.label.glm.build",
    edit: "mode.label.glm.edit",
    plan: "mode.label.glm.plan",
    yolo: "mode.label.glm.yolo",
    guarded: "mode.label.glm.guarded",
  },
};

export const PIXCODE_MODE_OPTION_DESCRIPTION_IDS: Record<
  PixCodeProvider,
  Record<string, string>
> = {
  glm: {
    default: "mode.description.glm.default",
    build: "mode.description.glm.build",
    edit: "mode.description.glm.edit",
    plan: "mode.description.glm.plan",
    yolo: "mode.description.glm.yolo",
    guarded: "mode.description.glm.guarded",
  },
};

/** The approval box and the input box share the permission color, and the light/dark theme is determined by the semantic token. */
export function modeTriggerColor(mode: string) {
  if (mode === "guarded") return "text-icon-blue hover:text-icon-blue aria-expanded:text-icon-blue";
  // The decorative warning accent is only 3:1 on the light surface; use the high-contrast warning text role.
  if (mode === "yolo")
    return "text-[var(--color-warning-surface-foreground)] hover:text-[var(--color-warning-surface-foreground)] aria-expanded:text-[var(--color-warning-surface-foreground)]";
  return undefined;
}
