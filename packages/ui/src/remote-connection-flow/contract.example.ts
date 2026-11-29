import type { RemoteConnectionFlowOptions } from "@/remote-connection-flow/contract.js";
/** The project wizard takes over the selected directory after the device is connected; the session will not be prepared until the save is successful. */
export function projectConnectionOptions(
  ports: Pick<RemoteConnectionFlowOptions, "onConnect" | "onCancelSession" | "onSelectProject">,
  chooseAndSaveProject: (connectionId: string) => Promise<void>,
): RemoteConnectionFlowOptions {
  return { ...ports, onConnectionReady: chooseAndSaveProject };
}
