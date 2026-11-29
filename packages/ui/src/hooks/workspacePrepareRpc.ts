/**
 * Workspace prepare's protocol RPC interface.
 *
 * Reason for removal: useWorkspacePrepare.ts only retains lightweight judgment entries that can be individually tested;
 * Only the workspace presentation (mode/slash commands) is read here; model selection facts are provided by the target Host View.
 */
import type { IPixCodeSessionService } from "@pixcode/services";
import { type PixCodeProvider, type PixCodeWorkspacePrepareResult } from "@pixcode/shared";
import { getChatErrorMessage } from "@/lib/chatPrepareError.js";
import { logger } from "@/logger.js";
import { pixcodeWorkspacePresentationToConfigOptions } from "@/lib/pixcodeSessionProjection.js";

export async function prepareWorkspaceWithPixCodeSessionService(params: {
  workspacePath: string;
  workspaceIdentity?: string;
  provider: PixCodeProvider;
  pixcodeSessionService: Pick<IPixCodeSessionService, "readWorkspacePresentation">;
}): Promise<PixCodeWorkspacePrepareResult> {
  const startedAt = Date.now();
  logger.info("[pixcode-workspace-presentation] workspace prepare start", {
    workspacePath: params.workspacePath,
    workspaceIdentity: params.workspaceIdentity ?? null,
    provider: params.provider,
  });

  let presentation: Awaited<ReturnType<IPixCodeSessionService["readWorkspacePresentation"]>>;
  try {
    presentation = await params.pixcodeSessionService.readWorkspacePresentation({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
    });
  } catch (error) {
    logger.warn("[pixcode-workspace-presentation] readWorkspacePresentation failed", {
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity ?? null,
      provider: params.provider,
      durationMs: Date.now() - startedAt,
      error: getChatErrorMessage(error),
    });
    throw error;
  }

  const readPresentationDurationMs = Date.now() - startedAt;
  const configOptions = pixcodeWorkspacePresentationToConfigOptions(presentation.mode);
  const totalDurationMs = Date.now() - startedAt;
  logger.info("[pixcode-workspace-presentation] readWorkspacePresentation done", {
    workspacePath: params.workspacePath,
    workspaceIdentity: params.workspaceIdentity ?? null,
    provider: params.provider,
    readPresentationDurationMs,
    totalDurationMs,
    configOptionsCount: configOptions.length,
    modeCurrent: presentation.mode,
  });

  return {
    workspacePath: params.workspacePath,
    preparedSessionId: "",
    version: "PixCode Protocol/1",
    provider: params.provider,
    configOptions,
    slashCommands: presentation.slashCommands,
  };
}
