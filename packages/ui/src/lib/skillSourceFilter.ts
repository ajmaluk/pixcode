import type { PixCodeProvider } from "@pixcode/shared";

type SkillSourceType = "glm" | "unknown";

export function resolveSkillSourceType(skillPath: string): SkillSourceType {
  const normalized = skillPath.replaceAll("\\", "/").toLowerCase();
  if (normalized.includes("/.pixcode/skills/")) {
    return "glm";
  }
  if (normalized.includes("/.pixcode/cli/plugins/cache/")) {
    return "glm";
  }
  return "unknown";
}

const SKILL_ID_PROVIDER_RE = /^glm:/;

function isPixCodeSkill(skill: { id?: string; path: string; scope?: string }): boolean {
  return (
    // The real path of the plugin skill is under the CLI plugin cache, not `.pixcode/skills`.
    // The service layer has used scope to mark the source, which must be allowed during front-end filtering, otherwise the `/` and `$` panels will miss the plug-in skills.
    skill.scope === "plugin" ||
    (typeof skill.id === "string" && SKILL_ID_PROVIDER_RE.test(skill.id)) ||
    resolveSkillSourceType(skill.path) === "glm"
  );
}

export function filterSkillsForProvider<T extends { path: string; id?: string; scope?: string }>(
  skills: T[],
  _legacyProvider: PixCodeProvider,
): T[] {
  return skills.filter(isPixCodeSkill);
}
