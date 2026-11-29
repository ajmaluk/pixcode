/**
 * cli-session-data Standard call example: a minimal host that does not load any sessions (in the case of management plane processes).
 */
import type { SessionDataFilesPort } from "@pixcode/adapters/storage";
import type { SessionDataHost } from "./contract.js";

export function createExampleSessionDataHost(files: SessionDataFilesPort): SessionDataHost {
  return {
    store: {
      // Each session has no descendants; roots that do not exist in the library are treated as their own IDs.
      listOwnedSessionTrees: async (ids) => new Map(ids.map((id) => [id, [id]])),
      listArtifactReferrers: async () => new Map(),
      purgeSessions: async () => {},
    },
    files,
    residency: () => null,
    release: async () => {},
    forgetIndexed: () => {},
  };
}
