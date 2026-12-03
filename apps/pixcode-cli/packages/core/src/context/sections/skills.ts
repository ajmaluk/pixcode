// ============================================================
// Skills list format (used by skills_listing collector)
// ============================================================

import type { SkillMetadata } from "@pixcode/contracts";

export const DEFAULT_SKILL_METADATA_BUDGET = 20_000;
const MAX_DESCRIPTION_CHARS = 250;
// Skill descriptions are routing metadata. Truncate before dropping them entirely so a large
// catalog still tells the model which skill covers quizzes, flashcards, lessons, or visuals.
const COMPACT_DESCRIPTION_CHARS = [160, 120, 80] as const;
const SKILLS_LISTING_HEADING = "The following skills are available for use with the Skill tool:";

/** List announcement text: Try full descriptions, then bounded descriptions, then name plus path. Incremental announcements use the same rules. */
export function buildSkillsContent(skills: readonly SkillMetadata[], budget: number): string {
  const lines = [SKILLS_LISTING_HEADING, ""];

  const sortedSkills = sortSkillsForListing(skills);
  const skillLines = sortedSkills.map((skill) => formatSkillLine(skill));
  const full = [...lines, ...skillLines].join("\n");
  if (full.length <= budget) {
    return full;
  }

  for (const maxDescriptionChars of COMPACT_DESCRIPTION_CHARS) {
    const compact = [
      ...lines,
      ...sortedSkills.map((skill) => formatSkillLine(skill, maxDescriptionChars)),
    ].join("\n");
    if (compact.length <= budget) return compact;
  }

  const namesOnly = sortedSkills.map(
    (skill) => `- ${skillDisplayName(skill)}${bareAliasSuffix(skill)} (file: ${skill.path})`,
  );
  return [...lines, ...namesOnly].join("\n");
}

/** Fixed order of list: compare by display name. */
export function sortSkillsForListing(skills: readonly SkillMetadata[]): SkillMetadata[] {
  return [...skills].sort((a, b) => skillDisplayName(a).localeCompare(skillDisplayName(b)));
}

/** One line in full format; the fingerprint of incremental announcements is calculated based on this line and is not affected by budget downgrades. */
export function formatSkillLine(
  skill: SkillMetadata,
  maxDescriptionChars = MAX_DESCRIPTION_CHARS,
): string {
  const description = skill.whenToUse
    ? `${skill.description} - ${skill.whenToUse}`
    : skill.description;
  const ellipsis = "...";
  const trimmed =
    description.length > maxDescriptionChars
      ? `${description.slice(0, Math.max(0, maxDescriptionChars - ellipsis.length))}${ellipsis}`
      : description;
  return `- ${skillDisplayName(skill)}: ${trimmed}${bareAliasSuffix(skill)} (file: ${skill.path})`;
}

export function skillDisplayName(skill: SkillMetadata): string {
  return skill.qualifiedName ?? skill.name;
}

function bareAliasSuffix(skill: SkillMetadata): string {
  return skill.qualifiedName && skill.qualifiedName !== skill.name
    ? ` (also loadable as ${skill.name})`
    : "";
}
