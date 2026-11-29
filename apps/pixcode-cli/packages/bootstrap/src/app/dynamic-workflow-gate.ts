import { join } from "node:path";
import type { SkillRoot } from "@pixcode/contracts";
import { DYNAMIC_WORKFLOW_SKILL_NAME } from "./bundled-skills.js";

/**
 * Skill subtraction of dynamic workflow grayscale gate in App assembly layer (docs/dynamic-workflow/launch.md "Gray release").
 * The subtraction of tool surface is in registerBuiltInTools of core, and the subtraction of `/` directory and `/workflow` expansion are respectively in
 * pixcode-protocol/slash-commands.ts and builtin-prompt-command.ts; only skills that require bootstrap side path derivation are included here to eliminate them.
 */

const SKILL_MANIFEST_FILE_NAME = "SKILL.md";

/**
 * Absolute path to SKILL.md to be excluded from skill discovery when dynamic workflow is closed.
 *
 * Why filter by path instead of root: NodeSkillAdapter only provides a culling mechanism of `disabledPaths`
 * (`skill.<path>.enable=false` in config.json also uses this). What is passed in is the root of the built-in skill package
 * (bundled-skills.ts), when the path does not exist, it is just a Set member that will never hit, with no side effects; the skill package will be released later.
 * When using skills that have nothing to do with grayscale, they will not be linked together.
 */
export function collectDynamicWorkflowDisabledSkillPaths(
  bundledSkillRoots: readonly SkillRoot[],
): string[] {
  return bundledSkillRoots.map((root) =>
    join(root.path, DYNAMIC_WORKFLOW_SKILL_NAME, SKILL_MANIFEST_FILE_NAME),
  );
}
