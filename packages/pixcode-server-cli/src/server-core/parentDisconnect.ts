export interface ParentDisconnectSource {
  once(event: "disconnect", listener: () => void): unknown;
  off(event: "disconnect", listener: () => void): unknown;
}

/**
 * Registers Core's cleanup hook for Supervisor IPC disconnection.
 *
 * When Supervisor is force-killed it can no longer send a shutdown command, yet Core must still actively
 * close its HTTP/WebSocket and Agent resources, otherwise it becomes an orphan bypassing the data-root lock.
 */
export function installParentDisconnectHandler(
  onDisconnect: () => void | Promise<void>,
  source: ParentDisconnectSource = process,
): () => void {
  const handler = (): void => {
    void onDisconnect();
  };
  source.once("disconnect", handler);
  return () => source.off("disconnect", handler);
}
