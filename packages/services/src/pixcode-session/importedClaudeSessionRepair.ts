import type { PixCodeSessionStateSnapshot } from "@pixcode/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { repairImportedClaudeSessionSnapshot } from "#src/session/claude-native/importedClaudeHistoryRepair.js";
import type { IPixCodeAgentService } from "#src/pixcode-agent/pixcodeAgent.js";
import type {
  PixCodeSessionReadParams,
  PixCodeSessionResumeParams,
} from "#src/pixcode-session/pixcodeSession.js";

const logger = createServiceLogger("pixcode-session-service");

export async function repairEmptyImportedClaudeSessionSnapshot(params: {
  agentService: IPixCodeAgentService;
  snapshot: PixCodeSessionStateSnapshot;
  target: PixCodeSessionResumeParams | PixCodeSessionReadParams;
}): Promise<PixCodeSessionStateSnapshot> {
  const repaired = await repairImportedClaudeSessionSnapshot({
    snapshot: params.snapshot,
    target: {
      workspacePath: params.target.workspacePath,
      workspaceIdentity: params.target.workspaceIdentity,
      taskId: params.target.sessionId,
      ...("mcpServers" in params.target && params.target.mcpServers
        ? { mcpServers: params.target.mcpServers }
        : {}),
    },
    createSession: (input) => params.agentService.createSession(input),
    onRepair: (history) => {
      logger.warn(
        undefined,
        `[pixcode-session-service] Claude imports session history exception, press ${history.source} to backfill taskId=${params.target.sessionId}`,
      );
    },
  });
  return repaired ?? params.snapshot;
}
