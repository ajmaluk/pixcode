// Display form of dialogue pane (spec: docs/ui/side-pane-full-view.md).
// When the Side Pane full view turns the same SessionPane instance into a floating window, floating is provided by the shell host;
// In other locations (normal view, auxiliary conversations in sidebar tabs), the default value is docked, and the behavior remains unchanged.
import { createContext, useContext } from "react";
import type { ConversationPanePresentationValue } from "@/side-pane-full-view/contract.js";

const noop = () => {};

const DOCKED_PRESENTATION: ConversationPanePresentationValue = {
  presentation: "docked",
  reportFloatingStatus: noop,
  reportComposerDockHeight: noop,
};

export const ConversationPanePresentationContext =
  createContext<ConversationPanePresentationValue>(DOCKED_PRESENTATION);

export function useConversationPanePresentation(): ConversationPanePresentationValue {
  return useContext(ConversationPanePresentationContext);
}
