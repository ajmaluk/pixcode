import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useShallow } from "zustand/react/shallow";
import {
  isSessionGrant,
  type ExtensionAuditEntry,
  type ExtensionGrant,
  type ExtensionGrantState,
} from "@pixcode/shared/extension-host";
import type { IExtensionGrantsService } from "@pixcode/services";
import {
  TID_EXTENSION_ACTIVATION_DIALOG,
  TID_EXTENSION_ENABLE_CONFIRM_DIALOG,
  TID_EXTENSION_GRANT_DIALOG,
} from "@pixcode/shared/test-ids";
import { toast } from "@/components/ui/toast.js";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { useConfirmDialogStore } from "@/store/confirmDialogStore.js";
import {
  getExtensionGrantsStore,
  type ExtensionGrantsState,
} from "@/extension-slots/app/extensionGrantsStore.js";

// Renderer entry for extension authorization (docs/plugins/extension-host.md §17.7): latest copy of authorization status, authorization dialog, revocation,
// Enable confirmations and "recent actions". The facade is only registered with the local host on the desktop; without it in the web and mobile remote control, these entrances will not be displayed.
// The two dialog boxes reuse the global ConfirmDialog (same set of styles and keyboard behaviors) without creating separate pop-up components.

const EMPTY_STORE = createStore<ExtensionGrantsState>(() => ({ snapshot: null }));

export function useExtensionGrantsService(): IExtensionGrantsService | null {
  return useOptionalBaseWorkspaceServices()?.extensionGrantsService ?? null;
}

/** Subscription authorization status, get value by selector (shallow comparison). */
export function useExtensionGrantsState<T>(selector: (state: ExtensionGrantsState) => T): T {
  const service = useExtensionGrantsService();
  const entry = service ? getExtensionGrantsStore(service) : null;
  useEffect(() => entry?.retain(), [entry]);
  return useStore(entry?.store ?? EMPTY_STORE, useShallow(selector));
}

/** The authorization status of a plug-in; null when no file is declared or recorded. */
export function useExtensionGrantState(pluginId: string): ExtensionGrantState | null {
  return useExtensionGrantsState(
    (state) => state.snapshot?.plugins.find((plugin) => plugin.pluginId === pluginId) ?? null,
  );
}

/** Display text of stall:`Read session`,`read-write session`. */
export function useFormatGrants(): (grants: readonly ExtensionGrant[]) => string {
  const { intl, locale } = usePixCodeIntl();
  return useCallback(
    (grants) =>
      new Intl.ListFormat(locale, { type: "conjunction" }).format(
        grants.map((grant) => intl.formatMessage({ id: `extensions.grants.tier.${grant}` })),
      ),
    [intl, locale],
  );
}

/**
 * Opens the grant dialog (original text of §17.7), confirms and grants the currently declared grant to the manifest via IExtensionGrantsService.grant.
 * Returns whether it has been granted.
 */
export function useRequestExtensionGrant():
  | ((state: ExtensionGrantState) => Promise<boolean>)
  | null {
  const service = useExtensionGrantsService();
  const { intl } = usePixCodeIntl();
  const requestConfirmation = useConfirmDialogStore((store) => store.requestConfirmation);
  const request = useCallback(
    async (state: ExtensionGrantState): Promise<boolean> => {
      if (!service || state.declared.length === 0) return false;
      const fullAccess = state.declared.includes("sessions.fullAccess");
      const writes = fullAccess || state.declared.includes("sessions.write");
      const sessions = state.declared.some(isSessionGrant);
      const notifications = state.declared.includes("notifications");
      // The title is based on the session level; the notification title is used only when applying for notifications. Text: The original text of the session file, write a separate line when applying for full access (§17.12),
      // When applying for a notification, add a notification description (§18.1 H8).
      const description = [
        ...(sessions ? [intl.formatMessage({ id: "extensions.grants.dialog.body" })] : []),
        ...(fullAccess
          ? [intl.formatMessage({ id: "extensions.grants.dialog.fullAccessBody" })]
          : []),
        ...(notifications
          ? [intl.formatMessage({ id: "extensions.grants.dialog.notificationsBody" })]
          : []),
      ].join("\n\n");
      const confirmed = await requestConfirmation({
        title: intl.formatMessage(
          {
            id: writes
              ? "extensions.grants.dialog.titleWrite"
              : sessions
                ? "extensions.grants.dialog.titleRead"
                : "extensions.grants.dialog.titleNotifications",
          },
          { plugin: state.name },
        ),
        description,
        confirmLabel: intl.formatMessage({ id: "extensions.grants.grant" }),
        testId: TID_EXTENSION_GRANT_DIALOG,
        intent: "extension-grant",
        scrollableDescription: true,
        showKeyboardHints: false,
      });
      if (!confirmed) return false;
      try {
        await service.grant({ pluginId: state.pluginId, grants: [...state.declared] });
        logger.lifecycle.info("[extension-slots] grant", {
          pluginId: state.pluginId,
          grants: state.declared,
        });
        toast(intl.formatMessage({ id: "extensions.grants.grantedToast" }, { plugin: state.name }));
        return true;
      } catch (error) {
        // The manifest changed while the dialog was open (request expired) or writing to the file failed: the original error text is not shown.
        logger.lifecycle.warn("[extension-slots] grant failed", {
          pluginId: state.pluginId,
          name: error instanceof Error ? error.name : typeof error,
        });
        toast(intl.formatMessage({ id: "extensions.grants.failedToast" }), { variant: "warning" });
        return false;
      }
    },
    [intl, requestConfirmation, service],
  );
  return service ? request : null;
}

/**
 * Capability grants.request (§18.1 H12): Window Host requests this window to pop up the authorization dialog. Use the same dialog box with "Authorization Required" on the startup page
 * (useRequestExtensionGrant); the receipt will not be returned until the dialog box ends and the grant call ends. The authorization status read by Window Host at this time already contains this result.
 * User cancellation is not a failure (ok is true); ok is false only if the window fails to pop up the dialog box. Only hang one place (ExtensionViewsProvider).
 */
export function useExtensionGrantRequests(): void {
  const service = useExtensionGrantsService();
  const requestGrant = useRequestExtensionGrant();
  const requestGrantRef = useRef(requestGrant);
  requestGrantRef.current = requestGrant;
  useEffect(() => {
    if (!service) return;
    const entry = getExtensionGrantsStore(service);
    const release = entry.retain();
    const subscription = service.onDynamicGrantRequests(undefined)((request) => {
      void (async () => {
        const state = entry.store
          .getState()
          .snapshot?.plugins.find((plugin) => plugin.pluginId === request.pluginId);
        const ask = requestGrantRef.current;
        const shown = Boolean(state && ask && state.status === "needs-consent");
        let granted = false;
        if (state && ask && shown) granted = await ask(state);
        logger.lifecycle.info("[extension-slots] grants.request", {
          pluginId: request.pluginId,
          shown,
          granted,
        });
        await service.ackGrantRequest({
          requestId: request.requestId,
          // If the authorization status has not reached this window (or authorization is no longer required), it will not pop up and the receipt will be received as usual: Window Host reads its own authorization status.
          ok: Boolean(ask),
          ...(ask ? {} : { error: "this window cannot ask for permissions" }),
        });
      })().catch((error: unknown) => {
        logger.lifecycle.warn("[extension-slots] grants.request ack failed", {
          name: error instanceof Error ? error.name : typeof error,
        });
      });
    });
    return () => {
      subscription.dispose();
      release();
    };
  }, [service]);
}

/** "System Notification" switch on the details page (§18.1 H8): After the change is made via IExtensionGrantsService, the switch will change after the new authorization status is reached. */
export function useSetExtensionNotifications():
  | ((state: ExtensionGrantState, enabled: boolean) => Promise<void>)
  | null {
  const service = useExtensionGrantsService();
  const { intl } = usePixCodeIntl();
  const set = useCallback(
    async (state: ExtensionGrantState, enabled: boolean) => {
      if (!service) return;
      try {
        await service.setNotificationsEnabled({ pluginId: state.pluginId, enabled });
        logger.lifecycle.info("[extension-slots] notifications switch", {
          pluginId: state.pluginId,
          enabled,
        });
      } catch (error) {
        logger.lifecycle.warn("[extension-slots] notifications switch failed", {
          pluginId: state.pluginId,
          name: error instanceof Error ? error.name : typeof error,
        });
        toast(intl.formatMessage({ id: "extensions.grants.failedToast" }), { variant: "warning" });
      }
    },
    [intl, service],
  );
  return service ? set : null;
}

/** Revoke all authorizations for this plug-in. */
export function useRevokeExtensionGrant(): ((state: ExtensionGrantState) => Promise<void>) | null {
  const service = useExtensionGrantsService();
  const { intl } = usePixCodeIntl();
  const revoke = useCallback(
    async (state: ExtensionGrantState) => {
      if (!service) return;
      try {
        await service.revoke({ pluginId: state.pluginId });
        logger.lifecycle.info("[extension-slots] revoke", { pluginId: state.pluginId });
        toast(intl.formatMessage({ id: "extensions.grants.revokedToast" }, { plugin: state.name }));
      } catch (error) {
        logger.lifecycle.warn("[extension-slots] revoke failed", {
          pluginId: state.pluginId,
          name: error instanceof Error ? error.name : typeof error,
        });
        toast(intl.formatMessage({ id: "extensions.grants.failedToast" }), { variant: "warning" });
      }
    },
    [intl, service],
  );
  return service ? revoke : null;
}

/**
 * Enablement confirmation (§17.7, User decision): When an extension already holds session permissions, you must confirm once to enable any plug-in with extension code.
 * Return whether to continue enabling. Continue directly when there is no authorization facade (web, mobile, remote target).
 */
export function useConfirmExtensionEnable(): (
  pluginId: string,
  pluginName: string,
) => Promise<boolean> {
  const service = useExtensionGrantsService();
  const { intl, locale } = usePixCodeIntl();
  const formatGrants = useFormatGrants();
  const requestConfirmation = useConfirmDialogStore((store) => store.requestConfirmation);
  return useCallback(
    async (pluginId, pluginName) => {
      if (!service) return true;
      let impact;
      try {
        impact = await service.describeEnable({ pluginId });
      } catch (error) {
        // If you cannot read the evidence, confirm and handle it as needed: It is better to ask one more time than to miss a question.
        logger.lifecycle.warn("[extension-slots] describe enable failed", {
          pluginId,
          name: error instanceof Error ? error.name : typeof error,
        });
        impact = null;
      }
      if (impact && !impact.confirm) return true;
      const holders = new Intl.ListFormat(locale, { type: "conjunction" }).format(
        (impact?.holders ?? []).map((holder) =>
          intl.formatMessage(
            { id: "extensions.grants.holder" },
            { plugin: holder.name, tiers: formatGrants(holder.granted) },
          ),
        ),
      );
      logger.lifecycle.info("[extension-slots] enable confirmation", {
        pluginId,
        holders: impact?.holders.length ?? null,
      });
      return requestConfirmation({
        title: intl.formatMessage({ id: "extensions.grants.enable.title" }, { plugin: pluginName }),
        description: intl.formatMessage(
          { id: impact ? "extensions.grants.enable.body" : "extensions.grants.enable.bodyUnknown" },
          { plugin: pluginName, holders },
        ),
        confirmLabel: intl.formatMessage({ id: "extensions.grants.enable.confirm" }),
        testId: TID_EXTENSION_ENABLE_CONFIRM_DIALOG,
        intent: "extension-enable",
        showKeyboardHints: false,
      });
    },
    [formatGrants, intl, locale, requestConfirmation, service],
  );
}

/**
 * Confirmation after installation from the plug-in store and before activation (§17.7, P3b): the same basis as the activation confirmation on the settings page (the holder of describeEnable),
 * Confirm → activate; "Inactivate" → mark as inactive; close the dialog box → still waiting. The owner of the state is Window Host (grants.json → static table).
 * It is null when there is no authorized facade (web, mobile).
 */
export function useDecideExtensionActivation():
  | ((plugin: { pluginId: string; name: string }) => Promise<void>)
  | null {
  const service = useExtensionGrantsService();
  const { intl, locale } = usePixCodeIntl();
  const formatGrants = useFormatGrants();
  const requestChoice = useConfirmDialogStore((store) => store.requestChoice);
  const decide = useCallback(
    async ({ pluginId, name }: { pluginId: string; name: string }) => {
      if (!service) return;
      let impact;
      try {
        impact = await service.describeEnable({ pluginId });
      } catch (error) {
        logger.lifecycle.warn("[extension-slots] describe activation failed", {
          pluginId,
          name: error instanceof Error ? error.name : typeof error,
        });
        impact = null;
      }
      const holders = new Intl.ListFormat(locale, { type: "conjunction" }).format(
        (impact?.holders ?? []).map((holder) =>
          intl.formatMessage(
            { id: "extensions.grants.holder" },
            { plugin: holder.name, tiers: formatGrants(holder.granted) },
          ),
        ),
      );
      const choice = await requestChoice({
        title: intl.formatMessage({ id: "extensions.activation.dialog.title" }, { plugin: name }),
        description: intl.formatMessage(
          {
            id: impact
              ? "extensions.activation.dialog.body"
              : "extensions.activation.dialog.bodyUnknown",
          },
          { plugin: name, holders },
        ),
        confirmLabel: intl.formatMessage({ id: "extensions.activation.allow" }),
        cancelLabel: intl.formatMessage({ id: "extensions.activation.decline" }),
        testId: TID_EXTENSION_ACTIVATION_DIALOG,
        intent: "extension-activation",
        scrollableDescription: true,
        showKeyboardHints: false,
      });
      // Closing the dialog box (Esc, mask) does not count as a decision: still waiting, the "Confirmation required" line remains. Only the "Inactivate" button is recorded as inactive.
      if (choice === "dismiss") return;
      const allow = choice === "confirm";
      try {
        await service.decideActivation({ pluginId, allow });
        logger.lifecycle.info("[extension-slots] activation decided", { pluginId, allow });
        toast(
          intl.formatMessage(
            {
              id: allow
                ? "extensions.activation.allowedToast"
                : "extensions.activation.declinedToast",
            },
            { plugin: name },
          ),
        );
      } catch (error) {
        // The plugin is no longer waiting (e.g. a decision was made elsewhere elsewhere) or writing to the file failed: the original error text is not displayed.
        logger.lifecycle.warn("[extension-slots] activation decision failed", {
          pluginId,
          allow,
          name: error instanceof Error ? error.name : typeof error,
        });
        toast(intl.formatMessage({ id: "extensions.activation.failedToast" }), {
          variant: "warning",
        });
      }
    },
    [formatGrants, intl, locale, requestChoice, service],
  );
  return service ? decide : null;
}

/**
 * "Recent Operations": Read the most recent audit lines of the plug-in. Reread when the authorization status (rev) changes: The audit row of P3a only has authorization and revocation.
 * Will change the authorization status, so no polling is needed.
 */
export function useExtensionRecentActions(pluginId: string): ExtensionAuditEntry[] | null {
  const service = useExtensionGrantsService();
  const rev = useExtensionGrantsState((state) => state.snapshot?.rev ?? null);
  const [result, setResult] = useState<{
    pluginId: string;
    entries: ExtensionAuditEntry[];
  } | null>(null);
  useEffect(() => {
    if (!service || rev === null) return;
    let cancelled = false;
    void service.getRecentActions({ pluginId, limit: 10 }).then(
      ({ entries }) => {
        if (!cancelled) setResult({ pluginId, entries });
      },
      (error: unknown) => {
        logger.lifecycle.warn("[extension-slots] recent actions failed", {
          pluginId,
          name: error instanceof Error ? error.name : typeof error,
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [pluginId, rev, service]);
  // If rev is changed and the new result has not yet arrived, the previous version of the same plug-in will be used to avoid the list becoming empty; if the plug-in is changed, it will not be used.
  return result?.pluginId === pluginId ? result.entries : null;
}
