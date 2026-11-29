// The memory status of renderer in editing state: only belongs to the initiating renderer, and does not enter snapshot, relay or main process;
// It will disappear naturally after refreshing.
import { create } from "zustand";
import { COMPOSER_EDIT_SCOPE_MARKER, type ComposerEditSession } from "./contract.js";

let nextEditScopeNonce = 1;

/**
 * Use a new edit scope every time you enter the editing state: the scope must change when switching the editing target, so that the draft owner will load the new prefill.
 * Instead of reusing the edited content of the previous target.
 */
export function createComposerEditScopeId(sessionId: string): string {
  return `${sessionId}${COMPOSER_EDIT_SCOPE_MARKER}${nextEditScopeNonce++}`;
}

interface ComposerEditStoreState {
  sessions: Record<string, ComposerEditSession>;
  begin: (key: string, session: Omit<ComposerEditSession, "focusRequest">) => void;
  update: (key: string, patch: Partial<ComposerEditSession>) => void;
  end: (key: string) => void;
  requestFocus: (key: string) => void;
}

export const useComposerEditStore = create<ComposerEditStoreState>((set) => ({
  sessions: {},
  begin: (key, session) =>
    set((state) => ({
      sessions: {
        ...state.sessions,
        [key]: { ...session, focusRequest: (state.sessions[key]?.focusRequest ?? 0) + 1 },
      },
    })),
  update: (key, patch) =>
    set((state) => {
      const current = state.sessions[key];
      if (!current) return state;
      return { sessions: { ...state.sessions, [key]: { ...current, ...patch } } };
    }),
  end: (key) =>
    set((state) => {
      if (!state.sessions[key]) return state;
      const { [key]: _ended, ...sessions } = state.sessions;
      return { sessions };
    }),
  requestFocus: (key) =>
    set((state) => {
      const current = state.sessions[key];
      if (!current) return state;
      return {
        sessions: {
          ...state.sessions,
          [key]: { ...current, focusRequest: current.focusRequest + 1 },
        },
      };
    }),
}));

export function getComposerEditSession(key: string): ComposerEditSession | undefined {
  return useComposerEditStore.getState().sessions[key];
}
