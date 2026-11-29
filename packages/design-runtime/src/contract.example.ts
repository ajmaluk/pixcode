import type { DesignRuntimeCommand, DesignRuntimeReply } from "./contract.js";
import {
  buildDesignRuntimeCommandScript,
  buildDesignRuntimeInstallScript,
  parseDesignRuntimeReply,
} from "./index.js";

/** Host drives the runtime through any in-page script execution hook: install first, then send fixed commands. */
export async function goToSecondSlide(
  executeJavaScript: (script: string) => Promise<unknown>,
  bridgeKey: string,
): Promise<DesignRuntimeReply> {
  await executeJavaScript(buildDesignRuntimeInstallScript(bridgeKey));
  const command: DesignRuntimeCommand = { type: "go-to-slide", index: 1 };
  return parseDesignRuntimeReply(await executeJavaScript(buildDesignRuntimeCommandScript(command)));
}
