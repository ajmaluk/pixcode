/**
 * Standard protocol-session-data invocation example: payload sent by Host and response from CLI when measuring/purging project data.
 */
import type { V4SessionDataParams, V4SessionDataPurgeResult } from "./contract.js";

/** Sessions are specified by root ID, and descendant sessions are found by CLI; directories are only used for memory. */
export const exampleSessionDataParams: V4SessionDataParams = {
  sessionIds: ["sess_1", "sess_2"],
  directories: [{ workspacePath: "/work/site" }],
};

/** sess_2 is still running so it is kept; 40 bytes of directory memory were deleted. */
export const exampleSessionDataPurgeResult: V4SessionDataPurgeResult = {
  deleted: [{ sessionId: "sess_1", bytes: 2048 }],
  kept: [
    { sessionId: "sess_2", reason: "running" },
    { sessionId: "sess_3", reason: "referenced" },
  ],
  failed: [],
  memory: [{ workspacePath: "/work/site", bytes: 40 }],
};
