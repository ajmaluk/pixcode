import type { IPlatformService } from "@pixcode/shared";
import { initializeDesktopLocalTtft } from "./contract.js";

/** The platform provides logging and native telemetry capabilities through dependency injection. */
export function installLocalTtft(platform: IPlatformService): () => void {
  return initializeDesktopLocalTtft(platform);
}
