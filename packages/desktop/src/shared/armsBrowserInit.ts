import armsRum from "@arms/rum-electron/browser";
import type { PixCodeRuntimeEnv } from "@pixcode/shared";
import { buildArmsBrowserInitConfig } from "./armsRumShared.js";

let bootstrapped = false;

/**
 * Initialize the Browser SDK as early as possible in the preload or renderer entry.
 * Reason: main.tsx of Vite `type="module"` is often executed after window.load, and perf-collector only calls back sendPerf in load.
 * Just placing it at the renderer entry will cause beforeReport to have long-term perf=0; it must be called at the end of preload (after the ARMS frame preload has been injected into the Bridge).
 */
export function initArmsBrowserRumOnce(runtimeEnv: PixCodeRuntimeEnv): boolean {
  if (bootstrapped) {
    return true;
  }

  const bridge =
    typeof globalThis !== "undefined" &&
    (globalThis as { ArmsEventBridge?: { send?: unknown } }).ArmsEventBridge;
  const winBridge =
    typeof window !== "undefined" &&
    (window as { ArmsEventBridge?: { send?: (payload: string) => void } }).ArmsEventBridge;
  const resolved = bridge || winBridge;
  if (!resolved || typeof resolved.send !== "function") {
    return false;
  }

  bootstrapped = true;
  try {
    // Bugfix: Vite define does not write the globalThis attribute with the same name; the running state is explicitly injected by the entry.
    // Prevent local development events in the production environment from accidentally entering ARMS prod.
    armsRum.init(buildArmsBrowserInitConfig(runtimeEnv));
  } catch (error) {
    bootstrapped = false;
    console.warn("[arms] renderer RUM init failed:", error);
    return false;
  }

  // Extreme race condition: the page is complete during init, and the reissue load triggers sendPerf.
  if (typeof document !== "undefined" && document.readyState === "complete") {
    window.dispatchEvent(new Event("load"));
  }
  return true;
}

/** ARMS frame preload in preload may be one frame later than this script, short retry to avoid Bridge is not ready yet */
export function scheduleArmsBrowserRumInit(runtimeEnv: PixCodeRuntimeEnv, maxAttempts = 50): void {
  let attempts = 0;
  const tick = (): void => {
    if (initArmsBrowserRumOnce(runtimeEnv)) {
      return;
    }
    attempts += 1;
    if (attempts < maxAttempts) {
      setTimeout(tick, 0);
    } else {
      console.warn("[arms] ArmsEventBridge is not available, skip renderer RUM initialization");
    }
  };
  tick();
}
