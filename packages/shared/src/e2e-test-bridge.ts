export interface E2ETestBridgeEnvironment {
  VITE_PIXCODE_E2E_STORE_BRIDGE?: string;
  PIXCODE_E2E_RUN_ID?: string;
}

/**
 * Main/preload E2E capabilities must match both the dedicated build flag and a real runner run id.
 * PIXCODE_ENV=test is only a product environment and cannot be used to expand renderer readability.
 */
export function shouldEnableE2ETestBridge(env: E2ETestBridgeEnvironment): boolean {
  return env.VITE_PIXCODE_E2E_STORE_BRIDGE === "1" && Boolean(env.PIXCODE_E2E_RUN_ID?.trim());
}
