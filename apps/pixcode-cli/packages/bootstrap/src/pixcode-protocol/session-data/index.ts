// CLI execution surface for complete deletion of project data (v4/storage/sessionData/*).
// Specifications: docs/superpowers/specs/2026-10-24-project-management.md "Completely delete data".
import type { SessionId } from "@pixcode/contracts";
import {
  v4SessionDataParamsSchema,
  type V4SessionDataMeasureResult,
  type V4SessionDataParams,
  type V4SessionDataPurgeResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { deactivateSessionRecord, readSessionBusyState } from "../session-residency.js";
import { parseParams, type PixCodeProtocolAgentServerContext } from "../server-types.js";
import type { SessionDataHost } from "./contract.js";

export type { SessionDataHost } from "./contract.js";

const UNKNOWN_FAILURE_CODE = "unknown";

function failureCode(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return typeof code === "string" && code ? code : UNKNOWN_FAILURE_CODE;
}

async function trees(host: SessionDataHost, params: V4SessionDataParams) {
  const owned = await host.store.listOwnedSessionTrees(params.sessionIds as SessionId[]);
  // The root that no longer exists in the library is still processed according to its own ID: the possible remaining session files are cleaned up, and the result is that the deletion is successful according to line 0.
  return params.sessionIds.map((root) => {
    const ids = owned.get(root as SessionId) ?? [];
    return { root, ids: ids.length ? ids : [root] };
  });
}

export async function measureSessionDataWith(
  host: SessionDataHost,
  params: V4SessionDataParams,
): Promise<V4SessionDataMeasureResult> {
  const sessions = [];
  for (const { root, ids } of await trees(host, params)) {
    const sizes = await Promise.all(ids.map((id) => host.files.measureSession(id)));
    sessions.push({ sessionId: root, bytes: sizes.reduce((sum, bytes) => sum + bytes, 0) });
  }
  const memory = await Promise.all(
    params.directories.map(async (directory) => ({
      workspacePath: directory.workspacePath,
      bytes: await host.files.measureMemory(directory),
    })),
  );
  return { sessions, memory };
}

/**
 * Attachments are still retained as a whole by the tree referenced by this session that is not deleted: fork, rollback, workflow transcription copy part by value,
 * `pixcode-artifact://<source session>/...` still points at the source session's attachment directory. Keeping one tree would make it a referrer too, so iterate to a fixed point.
 */
async function referencedRoots(
  host: SessionDataHost,
  candidates: ReadonlyArray<{ root: string; ids: string[] }>,
  removable: Set<string>,
): Promise<Set<string>> {
  const referrers = await host.store.listArtifactReferrers(
    candidates.flatMap(({ ids }) => ids) as SessionId[],
  );
  const referenced = new Set<string>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const { root, ids } of candidates) {
      if (referenced.has(root)) continue;
      const outside = ids.some((id) =>
        (referrers.get(id as SessionId) ?? []).some((referrer) => !removable.has(referrer)),
      );
      if (!outside) continue;
      referenced.add(root);
      for (const id of ids) removable.delete(id);
      changed = true;
    }
  }
  return referenced;
}

export async function purgeSessionDataWith(
  host: SessionDataHost,
  params: V4SessionDataParams,
): Promise<V4SessionDataPurgeResult> {
  const result: V4SessionDataPurgeResult = { deleted: [], kept: [], failed: [], memory: [] };
  const all = await trees(host, params);
  // The running session (including its running sub-sessions) is retained entirely: deleting the session that is writing will cause turn to fail to write the library.
  const running = new Set(
    all
      .filter(({ ids }) => ids.some((id) => host.residency(id) === "busy"))
      .map(({ root }) => root),
  );
  const candidates = all.filter(({ root }) => !running.has(root));
  const referenced = await referencedRoots(
    host,
    candidates,
    new Set(candidates.flatMap(({ ids }) => ids)),
  );
  for (const { root, ids } of all) {
    if (running.has(root)) {
      result.kept.push({ sessionId: root, reason: "running" });
      continue;
    }
    if (referenced.has(root)) {
      result.kept.push({ sessionId: root, reason: "referenced" });
      continue;
    }
    try {
      for (const id of ids) if (host.residency(id) === "idle") await host.release(id);
      // Delete files first and then delete lines: When file deletion fails, the lines are still there, and the files can still be found by session if you try again.
      let bytes = 0;
      for (const id of ids) bytes += await host.files.removeSession(id);
      await host.store.purgeSessions([root as SessionId]);
      // Files and rows are removed from the list projection only after they have been deleted; on failure, sessions-index and Host image remain intact.
      for (const id of ids) host.forgetIndexed(id);
      result.deleted.push({ sessionId: root, bytes });
    } catch (error) {
      result.failed.push({ sessionId: root, code: failureCode(error) });
    }
  }
  for (const directory of params.directories) {
    try {
      result.memory.push({
        workspacePath: directory.workspacePath,
        bytes: await host.files.removeMemory(directory),
      });
    } catch (error) {
      result.failed.push({ workspacePath: directory.workspacePath, code: failureCode(error) });
    }
  }
  return result;
}

function hostFromContext(context: PixCodeProtocolAgentServerContext): SessionDataHost {
  const store = context.deps.sessionStore;
  const files = context.deps.sessionDataFiles;
  if (
    !store?.listOwnedSessionTrees ||
    !store.listArtifactReferrers ||
    !store.purgeSessions ||
    !files
  )
    throw new Error("Session data deletion is unavailable");
  return {
    store: {
      listOwnedSessionTrees: store.listOwnedSessionTrees.bind(store),
      listArtifactReferrers: store.listArtifactReferrers.bind(store),
      purgeSessions: store.purgeSessions.bind(store),
    },
    files,
    residency: (sessionId) => readSessionBusyState(context, sessionId),
    // Reason for repair: Dispose(deleted:true) was pressed in the same order as deleteSession, and session.removed was released before the file was deleted;
    // When the file deletion fails (EACCES/EBUSY), the Host has regarded the task as deletion, but the CLI line is still there. Only resident deactivation is done here.
    release: (sessionId) => deactivateSessionRecord(context, sessionId),
    forgetIndexed: (sessionId) => context.v4Gateway?.forgetIndexedSession(sessionId),
  };
}

export async function measureSessionData(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<V4SessionDataMeasureResult> {
  return measureSessionDataWith(
    hostFromContext(context),
    parseParams(v4SessionDataParamsSchema, rawParams),
  );
}

export async function purgeSessionData(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<V4SessionDataPurgeResult> {
  const params = parseParams(v4SessionDataParamsSchema, rawParams);
  const result = await purgeSessionDataWith(hostFromContext(context), params);
  context.logger?.info("Session data purged", {
    event: "pixcode_protocol.session_data.purged",
    deleted: result.deleted.length,
    kept: result.kept.length,
    failed: result.failed.length,
  });
  return result;
}

export {
  previewSessionDeletion,
  previewSessionDeletions,
  executeSessionDeletion,
} from "./permanent-deletion.js";
