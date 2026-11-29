import { useSyncExternalStore } from "react";
import type { WebRemoteControlTerminalTransportState } from "@/root/types.js";

let currentState: WebRemoteControlTerminalTransportState = "idle";
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): WebRemoteControlTerminalTransportState {
  return currentState;
}

export function setWebRemoteControlTerminalTransportState(
  state: WebRemoteControlTerminalTransportState,
): void {
  if (currentState === state) {
    return;
  }

  currentState = state;
  for (const listener of listeners) {
    listener();
  }
}

export function useWebRemoteControlTerminalTransportState(
  serverSnapshot: WebRemoteControlTerminalTransportState = currentState,
): WebRemoteControlTerminalTransportState {
  // Bugfix: The mobile phone remote control transport state may change rapidly when the relay jitters.
  // Here, a lightweight external subscription is used to only update the reconnection prompt to avoid repeatedly re-rendering the entire Root/App for toast.
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
}
