import { initArmsBrowserRumOnce } from "../../shared/armsBrowserInit.js";

/** The renderer entry is fully understood (the main path has been init in preload to avoid module script being later than load) */
export function bootstrapArmsBrowserRum(): void {
  initArmsBrowserRumOnce(import.meta.env.DEV ? "development" : "production");
}
