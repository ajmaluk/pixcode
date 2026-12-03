import { describe, expect, it } from "vitest";
import type { SkillMetadata } from "@pixcode/contracts";
import { collectSkillsListingAttachment } from "../src/skills/listing.js";
import { formatSkillLine } from "../src/context/sections/skills.js";
import { parseSkillsListingDelta } from "../src/skills/listing-metadata.js";
import {
  cloneRuntimeMessageMetadata,
  systemReminderAttachmentEntry,
  type RuntimeMessageEntry,
} from "../src/agent/message-history.js";

const skill = (name: string, description = `${name} skill`): SkillMetadata => ({
  name,
  description,
  path: `/skills/${name}/SKILL.md`,
  directory: `/skills/${name}`,
  rootPath: "/skills",
  scope: "user",
  source: "pixcode",
  safeToAutoLoad: true,
  frontmatterKeys: ["name", "description"],
});

const collect = (
  skills: SkillMetadata[],
  entries: readonly RuntimeMessageEntry[] = [],
  options: { tools?: { name: string }[]; budget?: number } = {},
) =>
  collectSkillsListingAttachment({
    outcome: { skills, diagnostics: [], totalDiscovered: skills.length },
    entries,
    tools: options.tools ?? [{ name: "Skill" }],
    metadataBudget: options.budget,
  });

describe("skills listing delta", () => {
  it("caps a truncated description at the requested character count", () => {
    const line = formatSkillLine(skill("alpha", "x".repeat(300)), 80);
    const description = line.slice(line.indexOf(": ") + 2, line.indexOf(" (file:"));
    expect(line).toContain("...");
    expect(description.length).toBeLessThanOrEqual(80);
  });

  it("keeps the first listing byte-identical to the former full listing", () => {
    const skills = [skill("beta"), skill("alpha")];
    const entry = collect(skills)!;
    // Literal lock bytes: The complete list rendered by the builder before changing to increment is this text.
    expect(entry.content).toBe(
      "The following skills are available for use with the Skill tool:\n\n" +
        "- alpha: alpha skill (file: /skills/alpha/SKILL.md)\n" +
        "- beta: beta skill (file: /skills/beta/SKILL.md)",
    );
    expect(entry.metadata.source).toBe("skills_listing");
    expect(entry.metadata.skillsListingDelta?.names).toEqual(["alpha", "beta"]);
    expect(entry.metadata.skillsListingDelta?.fingerprints).toHaveLength(2);
    expect(collect(skills, [entry])).toBeUndefined();
    expect(collect([])).toBeUndefined();
    expect(collect(skills, [], { tools: [{ name: "Read" }] })).toBeUndefined();
  });

  it("announces only new or changed lines and nothing for a removal", () => {
    const initial = collect([skill("alpha"), skill("beta")])!;
    const added = collect([skill("alpha"), skill("beta"), skill("gamma")], [initial])!;
    expect(added.content).toBe(
      "The following skills are available for use with the Skill tool:\n\n" +
        "- gamma: gamma skill (file: /skills/gamma/SKILL.md)",
    );
    expect(added.metadata.skillsListingDelta?.names).toEqual(["gamma"]);
    // No notification will be sent when deleting; no notification will be sent when restoring with the same content.
    expect(collect([skill("alpha")], [initial, added])).toBeUndefined();
    expect(collect([skill("alpha"), skill("beta")], [initial, added])).toBeUndefined();
    const changed = collect([skill("alpha", "new text"), skill("beta")], [initial, added])!;
    expect(changed.metadata.skillsListingDelta?.names).toEqual(["alpha"]);
    expect(changed.content).toContain("- alpha: new text");
  });

  it("keeps truncated routing descriptions before falling back to names-only", () => {
    const skills = [skill("alpha", "a".repeat(250)), skill("beta", "b".repeat(250))];
    const entry = collect(skills, [], { budget: 400 })!;
    expect(entry.content.length).toBeLessThanOrEqual(400);
    expect(entry.content).toContain("- alpha: ");
    expect(entry.content).toContain("...");
    expect(entry.content).not.toContain("- alpha (file:");
    expect(collect(skills, [entry])).toBeUndefined();
  });

  it("degrades a batch over budget to names without re-announcing it later", () => {
    const skills = [skill("alpha", "x".repeat(200)), skill("beta", "y".repeat(200))];
    const entry = collect(skills, [], { budget: 200 })!;
    expect(entry.content).toContain("- alpha (file: /skills/alpha/SKILL.md)");
    expect(entry.content).not.toContain("xxx");
    // Fingerprints are calculated in complete format: the same batch of skills will not be reissued when the budget becomes larger.
    expect(collect(skills, [entry])).toBeUndefined();
  });

  it("replays only the kept history and treats legacy or malformed records as unannounced", () => {
    const initial = collect([skill("alpha")])!;
    const added = collect([skill("alpha"), skill("beta")], [initial])!;
    // Compact only retains the latter one: it replaces the missing rows and does not repeatedly retain the existing rows in the segment.
    expect(
      collect([skill("alpha"), skill("beta")], [added])?.metadata.skillsListingDelta?.names,
    ).toEqual(["alpha"]);
    const legacy = systemReminderAttachmentEntry("skills_listing", initial.content);
    expect(collect([skill("alpha")], [legacy])?.metadata.skillsListingDelta?.names).toEqual([
      "alpha",
    ]);
    const malformed: RuntimeMessageEntry = {
      ...initial,
      metadata: {
        source: "skills_listing",
        skillsListingDelta: { names: ["a"], fingerprints: [] },
      },
    };
    const cloned = cloneRuntimeMessageMetadata(malformed.metadata);
    expect(cloned?.skillsListingDelta).toBeUndefined();
    expect(parseSkillsListingDelta({ names: ["a"], fingerprints: [1] })).toBeUndefined();
    expect(parseSkillsListingDelta(initial.metadata.skillsListingDelta)).toEqual(
      initial.metadata.skillsListingDelta,
    );
  });
});
