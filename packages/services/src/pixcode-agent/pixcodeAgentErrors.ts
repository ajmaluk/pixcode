// The original -32602 copy comes from the old Agent schema, and the UI cannot rely on volatile string recognition capabilities after cross-RPC.
// ChannelClient will retain error.code, so use the stable code driver settings page to stop status-only polling.
export const PIXCODE_AGENT_MCP_STATUS_MODE_UNSUPPORTED_ERROR_CODE =
  "PIXCODE_AGENT_MCP_STATUS_MODE_UNSUPPORTED";

export class PixCodeAgentMcpStatusModeUnsupportedError extends Error {
  readonly code = PIXCODE_AGENT_MCP_STATUS_MODE_UNSUPPORTED_ERROR_CODE;

  constructor() {
    super("The connected PixCode Agent does not support MCP status-only refresh");
    this.name = "PixCodeAgentMcpStatusModeUnsupportedError";
  }
}

export function isPixCodeAgentMcpStatusModeUnsupportedError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  return (
    (error as { code?: unknown }).code === PIXCODE_AGENT_MCP_STATUS_MODE_UNSUPPORTED_ERROR_CODE
  );
}

export const PIXCODE_AGENT_MODEL_SELECTION_BASIS_UNSUPPORTED_ERROR_CODE =
  "PIXCODE_AGENT_MODEL_SELECTION_BASIS_UNSUPPORTED";

/** The old CLI does not support selection verification on admission; sending cannot be resumed by stripping the basis. */
export class PixCodeAgentModelSelectionBasisUnsupportedError extends Error {
  readonly code = PIXCODE_AGENT_MODEL_SELECTION_BASIS_UNSUPPORTED_ERROR_CODE;

  constructor(cause?: unknown) {
    super("The target CLI cannot safely accept this input. Upgrade the target CLI and retry.", {
      cause,
    });
    this.name = "ModelSelectionBasisUnsupportedError";
  }
}

export function isPixCodeAgentModelSelectionBasisUnsupportedError(error: unknown): boolean {
  return (
    !!error &&
    typeof error === "object" &&
    (error as { code?: unknown }).code ===
      PIXCODE_AGENT_MODEL_SELECTION_BASIS_UNSUPPORTED_ERROR_CODE
  );
}
