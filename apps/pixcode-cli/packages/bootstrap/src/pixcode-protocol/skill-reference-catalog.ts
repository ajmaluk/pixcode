// Composer Skill read-only catalog.
// Separated from the Skills Settings management interface: the sessionId here determines the authority and does not provide start, stop/delete capabilities.
import {
  pixcodeSkillsReferenceCatalogParamsSchema,
  type PixCodeSkillReferenceCatalogEntry,
  type PixCodeSkillsReferenceCatalogResult,
} from "@pixcode/shared";
import type { SkillLoadOutcome, SkillMetadata } from "@pixcode/contracts";
import { listPixCodeSkills } from "../skills.js";
import {
  parseParams,
  requireSession,
  type PixCodeProtocolAgentServerContext,
} from "./server-types.js";

export async function getSkillReferenceCatalog(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodeSkillsReferenceCatalogResult> {
  const params = parseParams(pixcodeSkillsReferenceCatalogParamsSchema, rawParams);
  if (params.sessionId) {
    const record = requireSession(context, params.sessionId);
    const outcome = await record.app.getSkillCatalog();
    return toResult("session", outcome);
  }

  // The old UI cache is only scanned when the workspace is mounted for the first time, and the user manually adds it from the file system.
  // Skill, new conversations are still stuck at the old snapshot. The draft request reuses the CLI formal discovery configuration on the Agent side,
  // Each time the reference panel is newly opened, the current workspace catalog is read.
  const outcome = await listPixCodeSkills({
    env: context.deps.env,
    includeVisualize: true,
    logger: context.logger,
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    workingDirectory: params.workspace.workspacePath,
  });
  return toResult("workspace", outcome);
}

function toResult(
  authority: PixCodeSkillsReferenceCatalogResult["authority"],
  outcome: SkillLoadOutcome,
): PixCodeSkillsReferenceCatalogResult {
  return {
    authority,
    // The built-in skills bundle (bundled-skills.ts) does not enter the reference panel: it is loaded by the built-in command (`/workflow`), not the user
    // Objects managed or referenced; the scope of the protocol is a closed enumeration, and the old client strictly verifies it, and the enumeration is not expanded here.
    skills: outcome.skills
      .filter((skill) => skill.source !== "bundled")
      .map(toReferenceCatalogEntry),
  };
}

function toReferenceCatalogEntry(skill: SkillMetadata): PixCodeSkillReferenceCatalogEntry {
  const scope =
    skill.source === "plugin" ? "plugin" : skill.scope === "project" ? "workspace" : "user";
  return {
    // `glm:` is an existing UI provider filtering contract; the path enables stable identity across different sources with the same name.
    id: `glm:${scope}:${skill.path}`,
    name: skill.name,
    description: skill.description,
    path: skill.path,
    scope,
    enabled: true,
    ...(skill.pluginName ? { pluginName: skill.pluginName } : {}),
  };
}
