import { create } from "zustand";
import type { EmbeddedBrowserPermissionPromptEvent } from "@pixcode/shared";

/**
 * Built-in browser permission pop-up queue: main pushes the request via IPC. After the user operates, the component returns the decision and dequeues it.
 * The main side has done the same origin+permission deduplication and 10s timeout, and is only responsible for queuing during the rendering period.
 */
interface EmbeddedBrowserPermissionState {
  prompts: EmbeddedBrowserPermissionPromptEvent[];
  receivePrompt: (event: EmbeddedBrowserPermissionPromptEvent) => void;
  /** After the same requestId is settled by main timeout, the renderer side will be dequeued synchronously (the next push will not be affected). */
  dropPrompt: (requestId: string) => void;
}

export const useEmbeddedBrowserPermissionStore = create<EmbeddedBrowserPermissionState>((set) => ({
  prompts: [],
  // The push with the same requestId is a list hot update (Bluetooth scanning/USB enumeration continuous fire), replacing rather than appending.
  receivePrompt: (event) =>
    set((state) => ({
      prompts: state.prompts.some((prompt) => prompt.requestId === event.requestId)
        ? state.prompts.map((prompt) => (prompt.requestId === event.requestId ? event : prompt))
        : [...state.prompts, event],
    })),
  dropPrompt: (requestId) =>
    set((state) => ({ prompts: state.prompts.filter((prompt) => prompt.requestId !== requestId) })),
}));
