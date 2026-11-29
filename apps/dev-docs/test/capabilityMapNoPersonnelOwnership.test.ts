import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { capabilityGroups } from "@/data/productCapabilityMap.js";

const devDocsRoot = process.cwd();
const ownershipDataPath = resolve(devDocsRoot, "src/data/productCapabilityOwnership.ts");
const capabilityMapInteractionFiles = [
  "src/capability-map/CapabilityMapView.tsx",
  "src/capability-map/CapabilityMapDetail.tsx",
  "src/capability-map/CapabilityMapFlowElements.tsx",
  "src/capability-map/capabilityMapTypes.ts",
].map((path) => resolve(devDocsRoot, path));

describe("The capability map does not carry specific personnel division of labor", () => {
  it("Only retain role-type owners and do not write specific names in the ability group data.", () => {
    // Before open source, the blacklist of real names was removed: it was changed to forward constraints, and the owner must be a role description in the form of "<Role> Owner".
    // Specific names cannot satisfy this form.
    const roleOwnerPattern = /^\S.*负责人（[A-Za-z][A-Za-z &-]* Owner）$/;

    for (const group of capabilityGroups) {
      expect(group.owner).toMatch(roleOwnerPattern);
    }
  });

  it("Does not retain personnel responsibility data or personnel selection interactions", async () => {
    await expect(access(ownershipDataPath)).rejects.toThrow();
    const interactionSources = (
      await Promise.all(capabilityMapInteractionFiles.map((path) => readFile(path, "utf8")))
    ).join("\n");

    expect(interactionSources).not.toMatch(
      /CapabilityOwnershipPanel|maintainer|responsibilityKind/,
    );
  });
});
