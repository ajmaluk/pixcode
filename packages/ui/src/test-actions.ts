import type { TaskChatMessage as ChatMessage } from "@/lib/taskChatMessageTypes.js";
import { shouldExposeE2EStoreBridge } from "@/lib/e2eStoreBridge.js";
import type { IBotsService, IPixCodeAgentService, IPixCodeTaskService } from "@pixcode/services";
import type { TaskListE2EActions } from "@/lib/taskListE2EActions.js";
import { useEffect } from "react";
import type { Locale } from "@pixcode/shared";

// Vite injected import.meta.env type declaration
declare global {
  interface ImportMeta {
    env: { PROD: boolean; DEV: boolean; [key: string]: unknown };
  }
}

/**
 * E2E tests the collection of actions that can be called through window.__testActions.
 * Only register in non-production environments to avoid leaking to production.
 */
export interface TestActions extends TaskListE2EActions {
  /** Controlled E2E input uses real Host Bot services and CLI admission, without forging queue projections. */
  sendBotMessage: IBotsService["handleInboundMessage"];
  /** Controlled material fixtures use real task services, uploads and CLI queues, without injecting UI rows. */
  submitBotGroupInput: NonNullable<IPixCodeTaskService["submitBotGroupInput"]>;
  /** Get the current topic */
  getTheme: () => string;
  /** Set theme */
  setTheme: (theme: "light" | "dark" | "pixcode-light" | "pixcode-dark" | "system") => void;
  /** Get the current language, only for cross-language display E2E */
  getLocale: () => Locale;
  /** Set the current language, only for cross-language display E2E */
  setLocale: (locale: Locale) => void;
  /** Inject mock messages for chat display */
  setChatMessages: (messages: ChatMessage[]) => void;
  /** Get the current number of mock messages */
  getChatMessageCount: () => number;
  /** E2E pulls the plug-in overview through the real pixcodeAgentService */
  getPluginsOverview: IPixCodeAgentService["getPluginsOverview"];
  /** E2E adds marketplace via real pixcodeAgentService */
  addPluginMarketplace: IPixCodeAgentService["addPluginMarketplace"];
  /** E2E refreshes marketplace via real pixcodeAgentService */
  updatePluginMarketplace: IPixCodeAgentService["updatePluginMarketplace"];
  /** E2E install marketplace plugin via real pixcodeAgentService */
  installPlugin: IPixCodeAgentService["installPlugin"];
  /** E2E triggers plug-in discover through real pixcodeAgentService */
  listPlugins: IPixCodeAgentService["listPlugins"];
  /** E2E queries the Workspace/Session Plugin catalog through the real pixcodeAgentService */
  getPluginReferenceCatalog: IPixCodeAgentService["getPluginReferenceCatalog"];
}

declare global {
  interface Window {
    __testActions?: TestActions;
  }
}

/**
 * Register test actions to window.__testActions.
 * Skip registration only if import.meta.env.PROD is true (Vite environment).
 */
export function useTestActions(actions: TestActions) {
  useEffect(() => {
    // E2E's production renderer also requires a service entrance; it can only be opened by a dedicated bridge switch to avoid leakage of ordinary production packages.
    if (import.meta.env.PROD && !shouldExposeE2EStoreBridge()) return;
    window.__testActions = actions;
    return () => {
      actions.releaseTaskMembershipRefreshHold();
      delete window.__testActions;
    };
  }, [actions]);
}
