import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  findStaticView,
  type ExtensionViewInput,
  type ResolvedScope,
} from "@pixcode/shared/extension-host";
import { TID_EXTENSION_VIEW } from "@pixcode/shared/test-ids";
import { usePlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  useExtensionSlotsState,
  useExtensionViewsService,
  useExtensionsService,
} from "@/extension-slots/adapters/useExtensionSlots.js";
import {
  createExtensionViewPage,
  type ExtensionViewPage,
  type ExtensionViewPageSnapshot,
} from "@/extension-slots/adapters/extensionViewPage.js";
import type { ExtensionViewPaneProps } from "@/extension-slots/contract.js";

const IDLE_SNAPSHOT: ExtensionViewPageSnapshot = {
  phase: "preparing",
  error: null,
  instanceId: null,
  gen: null,
  sandboxId: null,
};
const noopSubscribe = () => () => undefined;
const idleSnapshot = () => IDLE_SNAPSHOT;

/**
 * Extension view tab (docs/plugins/extension-host.md §8). Create an instance when mounting and close when unmounting;
 * Rebuild with new generation and scope when extended process generation change (gen change of contribution table snapshot) or sidebar target changed session.
 */
export function ExtensionViewPane({
  tab,
  visible,
  target,
  onOpenExternal,
}: ExtensionViewPaneProps) {
  const { intl, locale } = usePixCodeIntl();
  const platform = usePlatform();
  const sandbox = platform.pluginSandbox ?? null;
  const service = useExtensionsService();
  const viewsService = useExtensionViewsService();
  // View declarations come from the Window Host's static tables (§16.1); instances cannot be created until the extension process is connected (the snapshot's gen).
  const { gen, declared, appScoped } = useExtensionSlotsState(service, (state) => {
    const view = findStaticView(state.table, tab.viewId);
    return {
      gen: state.snapshot?.gen ?? null,
      declared: Boolean(view),
      appScoped: view?.scope === "app",
    };
  });
  // Instance scope: The session of the current target of the sidebar (the draft is the warm-up session), or the workspace when there is no session. Draft first handover period
  // The pane's session does not disappear (the warmup coordinator retains the promoted binding, §16.11), and the target can be derived directly.
  // Views declared with scope: "app" (§18.1 H5) are fixed to the App scope: switching sessions and starting drafts do not recreate the instance.
  const sessionId = appScoped ? null : target.sessionId;
  // Use serialized values ​​as dependencies: new objects in the same scope do not trigger reconstruction.
  const scopeKey = useMemo(() => {
    if (appScoped) return JSON.stringify({ kind: "app" } satisfies ResolvedScope);
    const workspace = {
      workspacePath: target.workspacePath,
      ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
    };
    const scope: ResolvedScope = sessionId
      ? { kind: "session", workspace, sessionId }
      : { kind: "workspace", workspace };
    return JSON.stringify(scope);
  }, [appScoped, sessionId, target.workspaceIdentity, target.workspacePath]);
  const scopeKind = appScoped ? "app" : sessionId ? "session" : "workspace";
  // The open object of file.viewer (§16.5) is also dependent on value: the label object does not rebuild the instance if its reference is changed.
  const inputKey = tab.input ? JSON.stringify(tab.input) : null;
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const openExternalRef = useRef(onOpenExternal);
  openExternalRef.current = onOpenExternal;
  const [page, setPage] = useState<ExtensionViewPage | null>(null);

  useEffect(() => {
    if (!viewsService || !sandbox || gen === null || !declared) return;
    const created = createExtensionViewPage({
      service: viewsService,
      platform: sandbox,
      viewId: tab.viewId,
      scope: JSON.parse(scopeKey) as ResolvedScope,
      ...(inputKey ? { input: JSON.parse(inputKey) as ExtensionViewInput } : {}),
      locale: localeRef.current,
      openExternal: (url) => openExternalRef.current?.(url),
    });
    setPage(created);
    return () => {
      setPage((current) => (current === created ? null : current));
      void created.dispose();
    };
  }, [declared, gen, inputKey, sandbox, scopeKey, tab.viewId, viewsService]);

  useEffect(() => {
    page?.setLocale(locale);
  }, [locale, page]);

  const snapshot = useSyncExternalStore(
    page?.subscribe ?? noopSubscribe,
    page?.getSnapshot ?? idleSnapshot,
    idleSnapshot,
  );

  const anchorRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = anchorRef.current;
    // Synchronous unbinding when the tab is hidden: the page is parked in the parking layer and the instance continues to be kept alive.
    if (!page || !node || !visible) return;
    return page.bind(node);
  }, [page, visible]);

  const message =
    !service || !viewsService
      ? null
      : !sandbox
        ? intl.formatMessage({ id: "extensions.view.unsupported" })
        : gen === null
          ? intl.formatMessage({ id: "extensions.view.hostNotRunning" })
          : !declared
            ? intl.formatMessage({ id: "extensions.view.unavailable" })
            : snapshot.phase === "error"
              ? intl.formatMessage(
                  { id: "extensions.view.failed" },
                  { reason: snapshot.error ?? "" },
                )
              : snapshot.phase === "preparing"
                ? intl.formatMessage({ id: "extensions.view.loading" })
                : null;

  return (
    <div
      ref={anchorRef}
      data-testid={TID_EXTENSION_VIEW}
      data-extension-view-id={tab.viewId}
      data-extension-view-phase={page ? snapshot.phase : "idle"}
      data-extension-view-gen={snapshot.gen ?? ""}
      data-extension-view-instance={snapshot.instanceId ?? ""}
      data-extension-view-sandbox={snapshot.sandboxId ?? ""}
      data-extension-view-scope={scopeKind}
      data-extension-view-input-path={tab.input?.path ?? ""}
      className="relative h-full min-h-0 w-full overflow-hidden"
    >
      {message ? (
        <div className="flex h-full items-center justify-center px-3 py-2 text-center text-ui-sm text-foreground-subtle">
          {message}
        </div>
      ) : null}
    </div>
  );
}
