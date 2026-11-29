import { createHash } from "node:crypto";
import type { SkillLoadOutcome } from "@pixcode/contracts";
import type { SkillsListingDelta } from "./listing-metadata.js";
import type { RuntimeAttachmentEntry, RuntimeMessageEntry } from "../agent/message-history.js";
import {
  buildSkillsContent,
  DEFAULT_SKILL_METADATA_BUDGET,
  formatSkillLine,
  skillDisplayName,
  sortSkillsForListing,
} from "../context/sections/skills.js";

const SKILL_TOOL_NAME = "Skill";
const FINGERPRINT_LENGTH = 16;

/**
 * The skill list only appends increments (docs/skills-live-catalog.md): play back the entire line of announced fingerprints from the effective history,
 * Rows in the current directory whose fingerprints have not been announced will be included in this announcement. No notification will be given for deletion; content changes will generate new fingerprints and will be resent under the same header.
 * Before the repair, the list was only sent once, and the cold recovery was rewritten in the current directory. The new skill could not be seen in the opened session, and the rewriting also invalidated the prompt cache.
 */
export function collectSkillsListingAttachment(input: {
  outcome: SkillLoadOutcome | undefined;
  entries: readonly RuntimeMessageEntry[];
  tools: readonly { name: string }[];
  metadataBudget?: number;
}): RuntimeAttachmentEntry | undefined {
  if (!input.outcome || input.outcome.skills.length === 0) return undefined;
  if (!input.tools.some((tool) => tool.name === SKILL_TOOL_NAME)) return undefined;
  const announced = new Set<string>();
  for (const entry of input.entries) {
    if (entry.kind !== "attachment" || entry.metadata.source !== "skills_listing") continue;
    // The write and recovery boundaries have been verified and the delta is copied; old records without delta are not counted, and the complete list will be added after the upgrade.
    for (const fingerprint of entry.metadata.skillsListingDelta?.fingerprints ?? [])
      announced.add(fingerprint);
  }
  const pending = sortSkillsForListing(input.outcome.skills)
    .map((skill) => ({ skill, fingerprint: fingerprintOf(formatSkillLine(skill)) }))
    .filter(({ fingerprint }) => !announced.has(fingerprint));
  if (pending.length === 0) return undefined;
  // Recovery requires unique fingerprints; when two rows are exactly the same, they will only be announced once, otherwise this record will be deemed illegal and reissued repeatedly when it is restored.
  const batch = [...new Map(pending.map((item) => [item.fingerprint, item])).values()];
  const delta: SkillsListingDelta = {
    names: batch.map(({ skill }) => skillDisplayName(skill)),
    fingerprints: batch.map(({ fingerprint }) => fingerprint),
  };
  return {
    kind: "attachment",
    content: buildSkillsContent(
      batch.map(({ skill }) => skill),
      input.metadataBudget ?? DEFAULT_SKILL_METADATA_BUDGET,
    ),
    metadata: { source: "skills_listing", skillsListingDelta: delta },
  };
}

function fingerprintOf(line: string): string {
  return createHash("sha256").update(line).digest("hex").slice(0, FINGERPRINT_LENGTH);
}
