/* eslint-disable max-lines -- The store details page organizes hero/sample prompt words/component partition/information area/advanced folding into a coherent page, aligned 1:1 with the screenshot. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Anchor,
  ArrowRight,
  Bot,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  MessagesSquare,
  RefreshCw,
  Server,
  Terminal,
  TriangleAlert,
  WandSparkles,
  Maximize2,
  RotateCcw,
} from "lucide-react";
import type {
  GitHubConnectionStatus,
  GitLabConnectionStatus,
  PixCodePluginComponentKind,
  PixCodePluginsDescribeResult,
} from "@pixcode/shared";
import type { IMcpSyncService } from "@pixcode/services";
import {
  EXTENSION_GRANTS,
  normalizeGrants,
  type ExtensionGrant,
} from "@pixcode/shared/extension-host";
import { Button } from "@/components/ui/button.js";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog.js";
import { resolvePluginUiSurfaceTitle } from "@/plugin-ui/index.js";
import { ExtensionPermissionsSection } from "@/extension-slots/index.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useOptionalServices } from "@/hooks/useServices.js";
import { invalidateDeferredDraftSessionForRuntimeChange } from "@/lib/pixcodeDraftSkillInvalidation.js";
import { useMcpStore } from "@/store/mcpStore.js";
import { PluginStoreAvatar } from "@/settings/PluginStoreAvatar.js";
import { ThemeHeroVisual } from "@/openWorkspacePageThemeHero.js";
import documentsIconUrl from "@/assets/document-skill-icons/documents@2x.png";
import pdfIconUrl from "@/assets/document-skill-icons/pdf@2x.png";
import spreadsheetsIconUrl from "@/assets/document-skill-icons/spreadsheets@2x.png";
import {
  PluginStoreInstallButton,
  PluginStoreItemMenu,
  PluginStorePaidPlanBadge,
  PluginStoreOpenUiButton,
  PluginStoreTrustButton,
  PluginStoreTrustPendingBadge,
  PluginStoreUpdateButton,
  type PluginStoreActions,
} from "@/settings/PluginStoreCard.js";
import {
  isItemBusy,
  isStoreItemInstallBlocked,
  isTrustedImageUrl,
  isUiPluginItem,
  KNOWN_CATEGORY_LABEL_IDS,
  resolveItemDescription,
  resolveStoreCategory,
  resolveItemDisplayName,
  resolveLocalizedList,
  type StorePluginItem,
} from "@/settings/pluginStoreListing.js";
import {
  buildInstalledPluginDisplayGroups,
  describeResultToDisplayGroups,
} from "@/settings/pluginManagedResourceGroups.js";
import type { PluginComponentDisplayGroup } from "@/settings/PluginComponentGroups.js";
import type { PluginDescribeEntry } from "@/store/pluginManagementStore.js";

// The order of component partitions is consistent with the screenshot: MCP Server → Skill → Command → Subagent → Hooks.
const SECTION_ORDER: PixCodePluginComponentKind[] = ["mcp", "skill", "command", "agent", "hook"];

const SECTION_TITLE_IDS: Record<PixCodePluginComponentKind, string> = {
  mcp: "settings.plugins.store.section.mcp",
  skill: "settings.plugins.store.section.skills",
  command: "settings.plugins.store.section.commands",
  agent: "settings.plugins.store.section.agents",
  hook: "settings.plugins.store.section.hooks",
};

// Share the same icon semantics with each resource setting list to avoid inconsistent recognition caused by similar icons on the details page.
const SECTION_ICONS: Record<PixCodePluginComponentKind, typeof Server> = {
  mcp: Server,
  skill: WandSparkles,
  command: Terminal,
  agent: Bot,
  hook: Anchor,
};

type ExamplePromptDocumentIcon = "documents" | "pdf" | "spreadsheets";

const EXAMPLE_PROMPT_DOCUMENT_ICON_URLS: Record<ExamplePromptDocumentIcon, string> = {
  documents: documentsIconUrl,
  pdf: pdfIconUrl,
  spreadsheets: spreadsheetsIconUrl,
};

export function resolveExamplePromptDocumentIcon(prompt: string): ExamplePromptDocumentIcon {
  if (/\bpdf\b/iu.test(prompt)) {
    return "pdf";
  }
  if (/\b(?:csv|xlsx|excel)\b/iu.test(prompt)) {
    return "spreadsheets";
  }
  return "documents";
}

export function PluginStoreDetailView({
  item,
  actions,
  describeEntry,
  workspacePath,
  workspaceIdentity,
  mcpSyncService,
  onRetryDescribe,
  onUsePrompt,
  advanced,
}: {
  item: StorePluginItem;
  actions: PluginStoreActions;
  describeEntry?: PluginDescribeEntry;
  workspacePath?: string | null;
  workspaceIdentity?: string;
  mcpSyncService?: IMcpSyncService;
  onRetryDescribe: () => void;
  /** Trial: Standard new task and pre-filled canonical Plugin reference + sample prompt words (not automatically sent); if not installed, first guide the installation. */
  onUsePrompt: (item: StorePluginItem, prompt: string) => void;
  /** Advanced folding area (rootPath/Hook details/configuration items), only injected by the parent if it is installed and has runtime information. */
  advanced?: ReactNode;
}) {
  const { intl, locale } = usePixCodeIntl();
  const displayName = resolveItemDisplayName(item, locale);
  const description = resolveItemDescription(item, locale);
  const heroImage = item.listing?.heroImage;
  const examplePrompts =
    resolveLocalizedList(locale, item.listing?.examplePrompts, item.listing?.examplePromptsI18n) ??
    [];
  const describeMetadata =
    describeEntry?.status === "loaded" ? describeEntry.data?.metadata : undefined;
  const connection = usePluginConnectionController({
    item,
    actions,
    workspacePath,
    workspaceIdentity,
    mcpSyncService,
  });

  const componentGroups: PluginComponentDisplayGroup[] = item.info
    ? buildInstalledPluginDisplayGroups(item.info)
    : describeEntry?.status === "loaded" && describeEntry.data
      ? describeResultToDisplayGroups(describeEntry.data)
      : [];
  const orderedGroups = SECTION_ORDER.map((kind) =>
    componentGroups.find((group) => group.kind === kind),
  ).filter((group): group is PluginComponentDisplayGroup => group !== undefined);
  const componentsLoading = !item.info && (describeEntry?.status ?? "loading") === "loading";
  const componentsFailed = !item.info && describeEntry?.status === "error";

  return (
    <div className="space-y-8" data-testid="plugin-store-detail" data-plugin-id={item.id}>
      {/* Header: After the large icon, the display name is in the same row as the menu/main button; the introduction and source prompts are on a separate line. */}
      <div className="space-y-3">
        <PluginStoreAvatar item={item} className="size-16 rounded-2xl" iconClassName="size-6" />
        <div
          className="flex min-w-0 flex-wrap items-center justify-between gap-3"
          data-testid="plugin-store-title-actions"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="min-w-0 break-words text-ui-xl font-medium text-foreground">
              {displayName}
            </h1>
            <PluginStorePaidPlanBadge item={item} />
            <PluginStoreTrustPendingBadge item={item} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PluginStoreTrustButton item={item} actions={actions} size="lg" />
            <PluginStoreUpdateButton item={item} actions={actions} size="lg" />
            {item.installed ? (
              <>
                <PluginStoreItemMenu
                  item={item}
                  actions={actions}
                  triggerVariant="outline"
                  triggerSize="icon-lg"
                />
                {/* The connected plug-in only displays Connect/Cancel before it is connected, and displays Try now and Disconnect side by side after it is connected. */}
                {connection.supported ? (
                  connection.connected ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        data-testid="plugin-store-disconnect"
                        data-plugin-id={item.id}
                        disabled={connection.busy}
                        onClick={() => void connection.disconnect()}
                      >
                        {intl.formatMessage({ id: "settings.plugins.store.disconnect" })}
                      </Button>
                      <Button
                        type="button"
                        variant="default"
                        size="lg"
                        data-testid="plugin-store-try-now"
                        data-plugin-id={item.id}
                        onClick={() => onUsePrompt(item, "")}
                      >
                        <MessagesSquare className="size-3.5" aria-hidden="true" />
                        {intl.formatMessage({ id: "settings.plugins.store.tryNow" })}
                      </Button>
                    </>
                  ) : connection.connecting ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      data-testid="plugin-store-connect-cancel"
                      data-plugin-id={item.id}
                      onClick={() => void connection.cancel()}
                    >
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                      {intl.formatMessage({ id: "common.cancel" })}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="default"
                      size="lg"
                      data-testid="plugin-store-connect"
                      data-plugin-id={item.id}
                      disabled={connection.busy}
                      onClick={() => void connection.connect()}
                    >
                      {intl.formatMessage({ id: "settings.plugins.store.connect" })}
                    </Button>
                  )
                ) : isUiPluginItem(item) && actions.onOpenUi ? (
                  <PluginStoreOpenUiButton item={item} actions={actions} size="lg" />
                ) : (
                  <Button
                    type="button"
                    variant="default"
                    size="lg"
                    data-testid="plugin-store-try-now"
                    data-plugin-id={item.id}
                    onClick={() => onUsePrompt(item, "")}
                  >
                    <MessagesSquare className="size-3.5" aria-hidden="true" />
                    {intl.formatMessage({ id: "settings.plugins.store.tryNow" })}
                  </Button>
                )}
              </>
            ) : (
              <>
                <PluginStoreInstallButton item={item} actions={actions} size="lg" />
              </>
            )}
          </div>
        </div>
        {description ? (
          <p data-testid="plugin-store-description" className="text-ui-base text-foreground-subtle">
            {description}
          </p>
        ) : null}
        {item.orphaned ? (
          <p
            data-testid="plugin-store-source-degraded"
            data-plugin-id={item.id}
            className="flex items-center gap-1.5 text-ui-base text-warning"
          >
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
            {intl.formatMessage({ id: "settings.plugins.store.sourceMissing" })}
          </p>
        ) : null}
        {isStoreItemInstallBlocked(item) ? (
          <p
            data-testid="plugin-store-extension-incompatible"
            data-plugin-id={item.id}
            className="flex items-center gap-1.5 text-ui-base text-warning"
          >
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
            {intl.formatMessage({ id: "settings.plugins.store.extension.incompatibleHint" })}
          </p>
        ) : null}
      </div>

      {/* Hero area: Vertically stacked example prompt word capsules on the banner image; no image but prompt words → pure capsule list; neither → no rendering. */}
      {isTrustedImageUrl(heroImage) || examplePrompts.length > 0 ? (
        <HeroSection
          item={item}
          displayName={displayName}
          examplePrompts={examplePrompts}
          heroImage={heroImage}
          onUsePrompt={onUsePrompt}
        />
      ) : null}

      {/* Component partition: The installed authoritative enumeration (PixCodePluginInfo.components), candidate plugins/describe is pulled on demand. */}
      {componentsLoading ? (
        <div
          className="flex items-center gap-2 py-2 text-ui-base text-foreground-subtle"
          data-testid="plugin-store-components-loading"
        >
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          <span>
            {intl.formatMessage({ id: "settings.plugins.marketplace.componentsLoading" })}
          </span>
        </div>
      ) : componentsFailed ? (
        <div
          className="flex items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-ui-base text-foreground-subtle"
          data-testid="plugin-store-components-error"
        >
          <span>{intl.formatMessage({ id: "settings.plugins.marketplace.componentsError" })}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="plugin-store-components-retry"
            onClick={onRetryDescribe}
          >
            <RefreshCw className="size-3" aria-hidden="true" />
            {intl.formatMessage({ id: "settings.plugins.marketplace.componentsRetry" })}
          </Button>
        </div>
      ) : (
        orderedGroups.map((group) => <ComponentSection key={group.kind} group={group} />)
      )}

      {/* Information area: listing takes priority, manifest (runtime/describe) falls back; entire lines with no value are omitted (ADR-0001). */}
      <InfoSection item={item} describeMetadata={describeMetadata} />

      {item.name === "github" || item.name === "gitlab" || item.name === "canva"
        ? connection.statusSection
        : null}

      {/* Extended session permissions (§17.7): Rendered only if manifest declared or granted; only available on desktop native Host with authorization facade.
          When not installed, the same location is the pre-installation extension description (plugin-publishing.md §4.4), and only the extension summary of the directory is visible. */}
      {item.installed ? (
        <ExtensionPermissionsSection pluginId={item.id} />
      ) : (
        <PluginStoreExtensionNotice item={item} />
      )}

      {isUiPluginItem(item) ? (
        <section data-testid="plugin-store-ui-capability" className="space-y-2">
          <h2 className="text-ui-lg font-semibold">
            {intl.formatMessage({ id: "settings.plugins.store.ui.capability" })}
          </h2>
          {item.info?.uiSurfaces?.map((surface) => (
            <p key={surface.id} className="text-ui-base text-foreground-subtle">
              {resolvePluginUiSurfaceTitle(surface.title, locale)}
            </p>
          ))}
        </section>
      ) : null}
      {actions.onResetConfig ? (
        <Button
          variant="outline"
          data-testid="plugin-store-reset-config"
          disabled={isItemBusy(item, actions)}
          onClick={() => actions.onResetConfig?.(item.id)}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {intl.formatMessage({ id: "settings.plugins.scope.restoreUserDefault" })}
        </Button>
      ) : null}

      {advanced}
    </div>
  );
}

const CANVA_MCP_SERVER_NAME = "plugin:canva:canva";
const CANVA_POLL_INTERVAL_MS = 1_500;
const CANVA_POLL_TIMEOUT_MS = 5 * 60_000;

interface PluginConnectionController {
  supported: boolean;
  connected: boolean;
  connecting: boolean;
  busy: boolean;
  connect: () => Promise<void>;
  cancel: () => Promise<void>;
  disconnect: () => Promise<void>;
  statusSection: ReactNode;
}

function usePluginConnectionController({
  item,
  actions,
  workspacePath,
  workspaceIdentity,
  mcpSyncService,
}: {
  item: StorePluginItem;
  actions: PluginStoreActions;
  workspacePath?: string | null;
  workspaceIdentity?: string;
  mcpSyncService?: IMcpSyncService;
}): PluginConnectionController {
  const github = useGitHubConnection(item.name === "github" && item.installed);
  const gitlab = useGitLabConnection(item.name === "gitlab" && item.installed);
  const canva = useCanvaConnection({
    active: item.name === "canva" && item.installed,
    item,
    actions,
    workspacePath,
    workspaceIdentity,
    mcpSyncService,
  });

  if (item.name === "github") return github;
  if (item.name === "gitlab") return gitlab;
  if (item.name === "canva") return canva;
  return {
    supported: false,
    connected: false,
    connecting: false,
    busy: false,
    connect: async () => {},
    cancel: async () => {},
    disconnect: async () => {},
    statusSection: null,
  };
}

function useGitHubConnection(active: boolean): PluginConnectionController {
  const platform = useOptionalPlatform();
  const { intl } = usePixCodeIntl();
  const [status, setStatus] = useState<GitHubConnectionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const actionSeqRef = useRef(0);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    void platform
      ?.getGitHubConnectionStatus?.()
      .then((next) => {
        if (alive) setStatus(next);
      })
      .catch(() => {});
    const unsubscribe = platform?.onGitHubConnectionStatusChanged?.((next) => {
      setStatus(next);
      if (next.state === "connected" || next.state === "not-connected" || next.state === "error") {
        setBusy(false);
      }
    });
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, [active, platform]);

  const supported = Boolean(platform?.connectGitHub && platform?.disconnectGitHub);
  const connecting = busy || status?.state === "connecting";
  const connected = status?.state === "connected";

  const connect = useCallback(async () => {
    if (!platform?.connectGitHub) return;
    // Record request generation: old connect Promise trailing resolve after cancellation/disconnect must not overwrite new status or clear busy early.
    const seq = ++actionSeqRef.current;
    setBusy(true);
    setStatus({ state: "connecting" });
    try {
      const next = await platform.connectGitHub();
      if (actionSeqRef.current === seq) setStatus(next);
    } catch {
      if (actionSeqRef.current === seq) {
        setStatus({
          state: "error",
          message: "GitHub authorization did not complete. Please try connecting again.",
        });
      }
    } finally {
      if (actionSeqRef.current === seq) setBusy(false);
    }
  }, [platform]);

  const disconnect = useCallback(async () => {
    if (!platform?.disconnectGitHub) return;
    const seq = ++actionSeqRef.current;
    setBusy(true);
    try {
      const next = await platform.disconnectGitHub();
      if (actionSeqRef.current === seq) setStatus(next);
    } catch {
      if (actionSeqRef.current === seq) {
        setStatus({
          state: "error",
          message: "Could not disconnect GitHub. Please try again.",
        });
      }
    } finally {
      if (actionSeqRef.current === seq) setBusy(false);
    }
  }, [platform]);

  const statusSection = supported ? (
    <section data-testid="plugin-store-github-connect" className="space-y-2">
      <h2 className="text-ui-lg font-semibold">
        {intl.formatMessage({ id: "settings.plugins.github.connect.title" })}
      </h2>
      <p className="text-ui-base text-foreground-subtle">
        {intl.formatMessage({ id: "settings.plugins.github.connect.description" })}
      </p>
      {status?.state === "connected" ? (
        <p className="text-ui-base text-foreground" data-testid="github-connected-account">
          {intl.formatMessage(
            { id: "settings.plugins.github.connect.connected" },
            { login: status.login ?? "" },
          )}
        </p>
      ) : status?.state === "error" ? (
        <p className="flex items-center gap-1.5 text-ui-base text-warning" role="alert">
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {status.message}
        </p>
      ) : connecting ? null : (
        <p className="text-ui-base text-foreground-subtle">
          {intl.formatMessage({ id: "settings.plugins.github.connect.notConnected" })}
        </p>
      )}
      {connecting ? (
        <div className="space-y-1" data-testid="github-connecting">
          <p className="flex items-center gap-2 text-ui-base text-foreground-subtle">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            {status?.message
              ? intl.formatMessage({ id: "settings.plugins.github.connect.preparing" })
              : intl.formatMessage({ id: "settings.plugins.github.connect.connecting" })}
          </p>
          {status?.userCode ? (
            <p className="text-ui-base text-foreground">
              {intl.formatMessage({ id: "settings.plugins.github.connect.code" })}{" "}
              <span className="font-mono font-semibold" data-testid="github-user-code">
                {status.userCode}
              </span>
            </p>
          ) : null}
          {status?.verificationUrl ? (
            <p className="text-ui-base">
              <a
                href={status.verificationUrl}
                target="_blank"
                rel="noreferrer"
                className="text-foreground underline"
              >
                {status.verificationUrl}
              </a>
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  ) : null;

  return {
    supported,
    connected,
    connecting,
    busy,
    connect,
    cancel: disconnect,
    disconnect,
    statusSection,
  };
}

function useGitLabConnection(active: boolean): PluginConnectionController {
  const platform = useOptionalPlatform();
  const { intl } = usePixCodeIntl();
  const [status, setStatus] = useState<GitLabConnectionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const actionSeqRef = useRef(0);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    void platform
      ?.getGitLabConnectionStatus?.()
      .then((next) => {
        if (alive) setStatus(next);
      })
      .catch(() => {});
    const unsubscribe = platform?.onGitLabConnectionStatusChanged?.((next) => {
      setStatus(next);
      if (next.state === "connected" || next.state === "not-connected" || next.state === "error") {
        setBusy(false);
      }
    });
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, [active, platform]);

  const supported = Boolean(platform?.connectGitLab && platform?.disconnectGitLab);
  const connecting = busy || status?.state === "connecting";
  const connected = status?.state === "connected";

  const connect = useCallback(async () => {
    if (!platform?.connectGitLab) return;
    // Record request generation: old connect Promise trailing resolve after cancellation/disconnect must not overwrite new status or clear busy early.
    const seq = ++actionSeqRef.current;
    setBusy(true);
    setStatus({ state: "connecting" });
    try {
      const next = await platform.connectGitLab();
      if (actionSeqRef.current === seq) setStatus(next);
    } catch {
      if (actionSeqRef.current === seq) {
        setStatus({
          state: "error",
          message: "GitLab authorization did not complete. Please try connecting again.",
        });
      }
    } finally {
      if (actionSeqRef.current === seq) setBusy(false);
    }
  }, [platform]);

  const disconnect = useCallback(async () => {
    if (!platform?.disconnectGitLab) return;
    const seq = ++actionSeqRef.current;
    setBusy(true);
    try {
      const next = await platform.disconnectGitLab();
      if (actionSeqRef.current === seq) setStatus(next);
    } catch {
      if (actionSeqRef.current === seq) {
        setStatus({
          state: "error",
          message: "Could not disconnect GitLab. Please try again.",
        });
      }
    } finally {
      if (actionSeqRef.current === seq) setBusy(false);
    }
  }, [platform]);

  const statusSection = supported ? (
    <section data-testid="plugin-store-gitlab-connect" className="space-y-2">
      <h2 className="text-ui-lg font-semibold">
        {intl.formatMessage({ id: "settings.plugins.gitlab.connect.title" })}
      </h2>
      <p className="text-ui-base text-foreground-subtle">
        {intl.formatMessage({ id: "settings.plugins.gitlab.connect.description" })}
      </p>
      {status?.state === "connected" ? (
        <p className="text-ui-base text-foreground" data-testid="gitlab-connected-account">
          {intl.formatMessage(
            { id: "settings.plugins.gitlab.connect.connected" },
            { username: status.username ?? "" },
          )}
        </p>
      ) : status?.state === "error" ? (
        <p className="flex items-center gap-1.5 text-ui-base text-warning" role="alert">
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {status.message}
        </p>
      ) : connecting ? null : (
        <p className="text-ui-base text-foreground-subtle">
          {intl.formatMessage({ id: "settings.plugins.gitlab.connect.notConnected" })}
        </p>
      )}
      {connecting ? (
        <div className="space-y-1" data-testid="gitlab-connecting">
          <p className="flex items-center gap-2 text-ui-base text-foreground-subtle">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            {status?.message
              ? intl.formatMessage({ id: "settings.plugins.gitlab.connect.preparing" })
              : intl.formatMessage({ id: "settings.plugins.gitlab.connect.connecting" })}
          </p>
        </div>
      ) : null}
    </section>
  ) : null;

  return {
    supported,
    connected,
    connecting,
    busy,
    connect,
    cancel: disconnect,
    disconnect,
    statusSection,
  };
}

function useCanvaConnection({
  active,
  item,
  actions,
  workspacePath,
  workspaceIdentity,
  mcpSyncService: mcpSyncServiceOverride,
}: {
  active: boolean;
  item: StorePluginItem;
  actions: PluginStoreActions;
  workspacePath?: string | null;
  workspaceIdentity?: string;
  mcpSyncService?: IMcpSyncService;
}): PluginConnectionController {
  const services = useOptionalServices();
  const platform = useOptionalPlatform();
  const { intl } = usePixCodeIntl();
  const snapshot = useMcpStore((state) => state.statusSnapshots[CANVA_MCP_SERVER_NAME]);
  const beginServerStatusListRefresh = useMcpStore((state) => state.beginServerStatusListRefresh);
  const mergeServerStatusSnapshots = useMcpStore((state) => state.mergeServerStatusSnapshots);
  const updateServerStatus = useMcpStore((state) => state.updateServerStatus);

  // When switching Scope on the settings page or entering plug-in details for the first time, mcpStore may not have switched to the workspace;
  // Keep a local snapshot synchronized according to the current workspace to ensure that the Canva status does not depend on whether the MCP settings page is mounted first.
  const [localSnapshot, setLocalSnapshot] = useState<typeof snapshot>(undefined);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const actionSeqRef = useRef(0);
  const openedAuthUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setLocalSnapshot(undefined);
  }, [workspacePath, workspaceIdentity]);

  const mcpSyncService = mcpSyncServiceOverride ?? services?.mcpSyncService;
  const supported = Boolean(workspacePath && mcpSyncService && platform?.openExternal);
  const effectiveSnapshot = localSnapshot ?? snapshot;
  const connected = effectiveSnapshot?.status === "connected";
  const authorizationUrl = effectiveSnapshot?.authorization?.authorizationUrl;
  const itemEnabled = item.info?.enabled ?? false;

  const queryCanvaStatuses = useCallback(
    async (mode: "connect" | "status") => {
      if (!workspacePath || !mcpSyncService) return undefined;
      const mcpStore = useMcpStore.getState();
      const targetMatchesWorkspace =
        mcpStore.currentProjectPath === workspacePath &&
        mcpStore.currentWorkspaceIdentity === workspaceIdentity;
      const requestEpoch = targetMatchesWorkspace ? beginServerStatusListRefresh(mode) : -1;
      const result = await mcpSyncService.listWorkspaceMcpServerStatuses({
        workspacePath,
        workspaceIdentity,
        mode,
        ...(targetMatchesWorkspace
          ? { mcpServers: mcpStore.getEnabledMcpServersForPixCode("pixcode") }
          : {}),
      });
      if (targetMatchesWorkspace && requestEpoch >= 0) {
        mergeServerStatusSnapshots(result.statuses, requestEpoch, mode);
      }
      const next = result.statuses[CANVA_MCP_SERVER_NAME];
      if (next) {
        setLocalSnapshot(next);
      }
      return next;
    },
    [
      beginServerStatusListRefresh,
      mergeServerStatusSnapshots,
      mcpSyncService,
      workspaceIdentity,
      workspacePath,
    ],
  );

  // When opening the Canva details page, first detect the read-only status once to ensure that the authorized status can be displayed immediately. Try now + Disconnect.
  useEffect(() => {
    if (!active || !workspacePath || !mcpSyncService || !itemEnabled) return;
    const seq = actionSeqRef.current;
    void queryCanvaStatuses("status")
      .then((next) => {
        if (actionSeqRef.current !== seq) return;
        if (next?.status === "connected") {
          setConnecting(false);
          setErrorMessage(null);
        }
      })
      .catch(() => {});
  }, [active, itemEnabled, mcpSyncService, queryCanvaStatuses, workspacePath]);

  // Canva OAuth browser authorization is in progress: status-only polling and focus return, and the authorization is completed and it switches to the connected state.
  useEffect(() => {
    if (!active || !connecting || !workspacePath || !mcpSyncService) return;
    let cancelled = false;
    const deadline = Date.now() + CANVA_POLL_TIMEOUT_MS;

    const checkOnce = async () => {
      if (cancelled || Date.now() > deadline) {
        if (!cancelled) {
          setConnecting(false);
          setErrorMessage("Canva authorization timed out. Please try connecting again.");
        }
        return;
      }
      try {
        const next = await queryCanvaStatuses("status");
        if (cancelled) return;
        if (next?.status === "connected") {
          openedAuthUrlRef.current = null;
          setConnecting(false);
          setErrorMessage(null);
          void invalidateDeferredDraftSessionForRuntimeChange({
            logScope: "plugins",
            reason: "canva-oauth-connected",
            workspacePath,
            workspaceIdentity,
          });
        } else if (next?.status === "failed") {
          openedAuthUrlRef.current = null;
          setConnecting(false);
          setErrorMessage(
            next.error?.trim() || "Canva authorization did not complete. Please try again.",
          );
        } else {
          // Bug reason: If OAuth discovery has not generated authorizationUrl when the first connect returns,
          // After subsequent polling to get the URL, openExternal is not triggered, and the interface will always stop at Connecting.
          // Fix: Automatically open the browser once when a new authorizationUrl first appears during polling.
          const polledAuthUrl = next?.authorization?.authorizationUrl;
          if (polledAuthUrl && openedAuthUrlRef.current !== polledAuthUrl) {
            openedAuthUrlRef.current = polledAuthUrl;
            platform?.openExternal?.(polledAuthUrl);
          }
        }
      } catch {
        // Ignore transient polling failures and wait for the next cycle or user cancellation.
      }
    };

    const timer = window.setInterval(() => {
      void checkOnce();
    }, CANVA_POLL_INTERVAL_MS);
    const onFocus = () => {
      void checkOnce();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [
    active,
    connecting,
    mcpSyncService,
    platform,
    queryCanvaStatuses,
    workspaceIdentity,
    workspacePath,
  ]);

  const connect = useCallback(async () => {
    if (!workspacePath || !mcpSyncService || !platform?.openExternal) return;
    const seq = ++actionSeqRef.current;
    setErrorMessage(null);
    openedAuthUrlRef.current = null;
    setBusy(true);
    setConnecting(true);
    try {
      if (item.info && !item.info.enabled) {
        await actions.onSetEnabled?.(item.id, true);
      }
      const next = await queryCanvaStatuses("connect");
      if (actionSeqRef.current !== seq) return;
      if (next?.status === "connected") {
        setConnecting(false);
        void invalidateDeferredDraftSessionForRuntimeChange({
          logScope: "plugins",
          reason: "canva-connected",
          workspacePath,
          workspaceIdentity,
        });
        return;
      }
      const authUrl = next?.authorization?.authorizationUrl;
      if (authUrl) {
        openedAuthUrlRef.current = authUrl;
        platform.openExternal(authUrl);
        return;
      }
      if (next?.status === "failed") {
        setConnecting(false);
        setErrorMessage(
          next.error?.trim() || "Canva authorization did not complete. Please try again.",
        );
        return;
      }
      // Wait for the background OAuth handshake to generate authorizationUrl and continue polling.
      const refreshed = await queryCanvaStatuses("status");
      if (actionSeqRef.current !== seq) return;
      if (refreshed?.status === "connected") {
        setConnecting(false);
        void invalidateDeferredDraftSessionForRuntimeChange({
          logScope: "plugins",
          reason: "canva-connected",
          workspacePath,
          workspaceIdentity,
        });
      } else if (refreshed?.authorization?.authorizationUrl) {
        openedAuthUrlRef.current = refreshed.authorization.authorizationUrl;
        platform.openExternal(refreshed.authorization.authorizationUrl);
      }
    } catch (error) {
      if (actionSeqRef.current === seq) {
        setConnecting(false);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Canva authorization did not complete. Please try connecting again.",
        );
      }
    } finally {
      if (actionSeqRef.current === seq) setBusy(false);
    }
  }, [
    actions,
    item.id,
    item.info,
    mcpSyncService,
    platform,
    queryCanvaStatuses,
    workspaceIdentity,
    workspacePath,
  ]);

  const applyDisconnectedSnapshot = useCallback(() => {
    const disconnectedSnapshot = {
      status: "disconnected" as const,
      transport: "http" as const,
      toolCount: 0,
      updatedAt: new Date().toISOString(),
    };
    setLocalSnapshot(disconnectedSnapshot);
    if (!workspacePath) return;
    const mcpStore = useMcpStore.getState();
    if (
      mcpStore.currentProjectPath === workspacePath &&
      mcpStore.currentWorkspaceIdentity === workspaceIdentity
    ) {
      updateServerStatus(CANVA_MCP_SERVER_NAME, "disconnected", undefined, {
        invalidateStatusListRequests: false,
      });
      mergeServerStatusSnapshots(
        {
          [CANVA_MCP_SERVER_NAME]: disconnectedSnapshot,
        },
        mcpStore.beginServerStatusListRefresh("status"),
        "status",
      );
    }
  }, [mergeServerStatusSnapshots, updateServerStatus, workspaceIdentity, workspacePath]);

  const cancel = useCallback(async () => {
    actionSeqRef.current += 1;
    openedAuthUrlRef.current = null;
    setBusy(false);
    setConnecting(false);
    setErrorMessage(null);
    // When canceling, the backend's pending Canva OAuth attempts are synchronously disconnected (preserving existing credentials) to avoid the remaining 300s of listening leases.
    if (workspacePath && mcpSyncService?.disconnectWorkspaceMcpServer) {
      void mcpSyncService
        .disconnectWorkspaceMcpServer({
          workspacePath,
          workspaceIdentity,
          serverName: CANVA_MCP_SERVER_NAME,
          clearOAuthCredentials: false,
        })
        .catch(() => {});
    }
    if (workspacePath) {
      // The warm-up draft session may hold the Canva cross-process OAuth lock as the leader; idle drafts will also be recycled when authorization is cancelled.
      void invalidateDeferredDraftSessionForRuntimeChange({
        logScope: "plugins",
        reason: "canva-oauth-cancelled",
        workspacePath,
        workspaceIdentity,
      });
    }
    applyDisconnectedSnapshot();
  }, [applyDisconnectedSnapshot, mcpSyncService, workspaceIdentity, workspacePath]);

  const disconnect = useCallback(async () => {
    if (!workspacePath || !mcpSyncService) return;
    const seq = ++actionSeqRef.current;
    setBusy(true);
    setConnecting(false);
    setErrorMessage(null);
    try {
      if (mcpSyncService.disconnectWorkspaceMcpServer) {
        await mcpSyncService.disconnectWorkspaceMcpServer({
          workspacePath,
          workspaceIdentity,
          serverName: CANVA_MCP_SERVER_NAME,
          clearOAuthCredentials: true,
        });
      }
      if (actionSeqRef.current !== seq) return;
      applyDisconnectedSnapshot();
      void invalidateDeferredDraftSessionForRuntimeChange({
        logScope: "plugins",
        reason: "canva-disconnected",
        workspacePath,
        workspaceIdentity,
      });
    } catch (error) {
      if (actionSeqRef.current === seq) {
        setErrorMessage(
          error instanceof Error ? error.message : "Could not disconnect Canva. Please try again.",
        );
      }
    } finally {
      if (actionSeqRef.current === seq) setBusy(false);
    }
  }, [applyDisconnectedSnapshot, mcpSyncService, workspaceIdentity, workspacePath]);

  const openAuthLabel = intl.formatMessage({ id: "settings.mcp.oauth.openAuthorization" });
  const statusSection = supported ? (
    <section data-testid="plugin-store-canva-connect" className="space-y-2">
      <h2 className="text-ui-lg font-semibold">
        {intl.formatMessage({ id: "settings.plugins.canva.connect.title" })}
      </h2>
      <p className="text-ui-base text-foreground-subtle">
        {intl.formatMessage({ id: "settings.plugins.canva.connect.description" })}
      </p>
      {connected ? (
        <p className="text-ui-base text-foreground" data-testid="canva-connected">
          {intl.formatMessage({ id: "settings.plugins.canva.connect.connected" })}
        </p>
      ) : errorMessage ? (
        <p className="flex items-center gap-1.5 text-ui-base text-warning" role="alert">
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {errorMessage}
        </p>
      ) : connecting ? (
        <div className="space-y-1" data-testid="canva-connecting">
          <p className="flex items-center gap-2 text-ui-base text-foreground-subtle">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            {busy
              ? intl.formatMessage({ id: "settings.plugins.canva.connect.preparing" })
              : intl.formatMessage({ id: "settings.plugins.canva.connect.connecting" })}
          </p>
          {authorizationUrl ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto px-0 text-ui-base text-sky-500 hover:text-sky-600 dark:text-sky-400"
              onClick={() => platform?.openExternal(authorizationUrl)}
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              {openAuthLabel}
            </Button>
          ) : null}
        </div>
      ) : snapshot?.status === "failed" && snapshot.error ? (
        <p className="flex items-center gap-1.5 text-ui-base text-warning" role="alert">
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {snapshot.error}
        </p>
      ) : (
        <p className="text-ui-base text-foreground-subtle">
          {intl.formatMessage({ id: "settings.plugins.canva.connect.notConnected" })}
        </p>
      )}
    </section>
  ) : null;

  return {
    supported,
    connected,
    connecting: connecting || busy,
    busy,
    connect,
    cancel,
    disconnect,
    statusSection,
  };
}

function HeroSection({
  item,
  displayName,
  examplePrompts,
  heroImage,
  onUsePrompt,
}: {
  item: StorePluginItem;
  displayName: string;
  examplePrompts: string[];
  heroImage: string | undefined;
  onUsePrompt: (item: StorePluginItem, prompt: string) => void;
}) {
  const { intl } = usePixCodeIntl();
  const [heroFailed, setHeroFailed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const showHeroImage = isTrustedImageUrl(heroImage) && !heroFailed;
  const prompts = examplePrompts.map((prompt) => {
    const documentIcon = resolveExamplePromptDocumentIcon(prompt);
    return (
      <button
        key={prompt}
        type="button"
        data-testid="plugin-store-example-prompt"
        data-plugin-id={item.id}
        // The dark translucent capsule of the reference image is uniformly used on the colored Hero, and does not switch to ordinary cards depending on whether the base image is present or not.
        className="group/prompt flex w-fit max-w-2xl items-center gap-2.5 rounded-3xl bg-black/75 px-3.5 py-2.5 text-left text-ui-base text-white shadow-lg backdrop-blur-md transition-colors hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        onClick={() => onUsePrompt(item, prompt)}
      >
        <img
          src={EXAMPLE_PROMPT_DOCUMENT_ICON_URLS[documentIcon]}
          alt=""
          aria-hidden="true"
          className="size-7 shrink-0 object-contain"
        />
        <span className="shrink-0 font-medium text-white/70">{displayName}</span>
        <span className="min-w-0 whitespace-normal">{prompt}</span>
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 transition-colors group-hover/prompt:bg-white/25"
        >
          <ArrowRight className="size-4" />
        </span>
      </button>
    );
  });

  if (!showHeroImage && prompts.length === 0) return null;

  return (
    <Dialog open={previewOpen && showHeroImage} onOpenChange={setPreviewOpen}>
      <div
        className="relative min-h-72 overflow-hidden rounded-xl sm:aspect-[3/1] sm:min-h-0"
        data-testid="plugin-store-hero"
      >
        <ThemeHeroVisual className="pointer-events-none absolute inset-0" />
        {showHeroImage ? (
          <img
            src={heroImage}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute inset-0 size-full select-none object-cover opacity-80"
            onError={() => setHeroFailed(true)}
          />
        ) : null}
        <div
          className="absolute inset-0 bg-black/15"
          data-testid="plugin-store-hero-overlay"
          aria-hidden="true"
        />
        {prompts.length > 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-5 sm:p-8">
            {prompts}
          </div>
        ) : null}
        {showHeroImage ? (
          <DialogTrigger asChild>
            <Button
              variant="secondary"
              className="absolute right-3 top-3"
              size="icon-md"
              data-testid="plugin-store-preview-open"
              aria-label={intl.formatMessage({ id: "settings.plugins.store.ui.preview" })}
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </Button>
          </DialogTrigger>
        ) : null}
      </div>
      <DialogContent className="max-w-5xl" aria-describedby={undefined}>
        <DialogTitle>{displayName}</DialogTitle>
        <img src={heroImage} alt={displayName} className="max-h-[80vh] w-full object-contain" />
      </DialogContent>
    </Dialog>
  );
}

function ComponentSection({ group }: { group: PluginComponentDisplayGroup }) {
  const { intl } = usePixCodeIntl();
  const Icon = SECTION_ICONS[group.kind];
  return (
    <section data-testid="plugin-store-component-section" data-component-kind={group.kind}>
      <div className="flex items-baseline gap-2 border-b border-border pb-2">
        <h2 className="text-ui-lg font-semibold text-foreground">
          {intl.formatMessage({ id: SECTION_TITLE_IDS[group.kind] })}
        </h2>
        <span className="text-ui-base text-foreground-subtle">{group.count}</span>
      </div>
      <ul className="mt-1 divide-y divide-border/60">
        {group.items.map((componentItem) => (
          <li key={componentItem.name} className="flex min-w-0 items-center gap-3 py-2.5">
            <span
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface text-foreground-subtle"
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-ui-base font-medium text-foreground">
                {componentItem.name}
              </div>
              {componentItem.description ? (
                <div className="mt-0.5 line-clamp-1 text-ui-base text-foreground-subtle">
                  {componentItem.description}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function InfoSection({
  item,
  describeMetadata,
}: {
  item: StorePluginItem;
  describeMetadata: PixCodePluginsDescribeResult["metadata"];
}) {
  const { intl } = usePixCodeIntl();
  const platform = useOptionalPlatform();
  const listing = item.listing;
  const developer = listing?.author ?? item.info?.author ?? describeMetadata?.author;
  const category = resolveStoreCategory(listing?.category);
  const categoryLabelId = category ? KNOWN_CATEGORY_LABEL_IDS[category] : undefined;
  const categoryLabel = category
    ? categoryLabelId
      ? intl.formatMessage({ id: categoryLabelId })
      : category
    : undefined;
  const version =
    item.info?.version ??
    item.installedMeta?.version ??
    item.summary?.version ??
    describeMetadata?.version;
  const website = pickHttpsUrl(listing?.homepage, item.info?.homepage, describeMetadata?.homepage);
  const privacyPolicy = pickHttpsUrl(listing?.privacyPolicy);
  const termsOfService = pickHttpsUrl(listing?.termsOfService);

  const rows: Array<{ key: string; label: string; value: ReactNode }> = [];
  if (developer) {
    rows.push({
      key: "developer",
      label: intl.formatMessage({ id: "settings.plugins.store.info.developer" }),
      value: developer,
    });
  }
  if (categoryLabel) {
    rows.push({
      key: "category",
      label: intl.formatMessage({ id: "settings.plugins.store.info.category" }),
      value: categoryLabel,
    });
  }
  if (version) {
    rows.push({
      key: "version",
      label: intl.formatMessage({ id: "settings.plugins.store.info.version" }),
      value: version,
    });
  }
  const linkRows: Array<{ key: string; label: string; url: string }> = [];
  if (website) {
    linkRows.push({
      key: "website",
      label: intl.formatMessage({ id: "settings.plugins.store.info.website" }),
      url: website,
    });
  }
  if (privacyPolicy) {
    linkRows.push({
      key: "privacyPolicy",
      label: intl.formatMessage({ id: "settings.plugins.store.info.privacyPolicy" }),
      url: privacyPolicy,
    });
  }
  if (termsOfService) {
    linkRows.push({
      key: "termsOfService",
      label: intl.formatMessage({ id: "settings.plugins.store.info.termsOfService" }),
      url: termsOfService,
    });
  }
  if (rows.length === 0 && linkRows.length === 0) return null;

  return (
    <section>
      <div className="border-b border-border pb-2">
        <h2 className="text-ui-lg font-semibold text-foreground">
          {intl.formatMessage({ id: "settings.plugins.store.info.title" })}
        </h2>
      </div>
      <dl className="mt-3 space-y-2.5">
        {rows.map((row) => (
          <div key={row.key} className="grid grid-cols-[8rem_minmax(0,1fr)] items-baseline gap-3">
            <dt className="text-ui-base text-foreground-subtle">{row.label}</dt>
            <dd className="min-w-0 truncate text-ui-base text-foreground">{row.value}</dd>
          </div>
        ))}
        {linkRows.map((row) => (
          <div key={row.key} className="grid grid-cols-[8rem_minmax(0,1fr)] items-baseline gap-3">
            <dt className="text-ui-base text-foreground-subtle">{row.label}</dt>
            <dd className="min-w-0">
              <button
                type="button"
                title={row.url}
                aria-label={`${row.label}: ${row.url}`}
                className="inline-flex items-center gap-1 rounded-md text-ui-base text-foreground transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-input-border-focused"
                onClick={() => platform?.openExternal(row.url)}
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </button>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Only https is allowed for external links (the rendering layer of the information area is uniformly closed, and the schema is not verified). */
function pickHttpsUrl(...candidates: Array<string | undefined>): string | undefined {
  return candidates.find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.startsWith("https://"),
  );
}

/** Advanced folding area shell: "More details" at the bottom of the details page, the content is injected from the parent (rootPath/Hook details/configuration). */
export function PluginStoreAdvancedSection({ children }: { children: ReactNode }) {
  const { intl } = usePixCodeIntl();
  return (
    <details
      className="group/advanced border-t border-border pt-4"
      data-testid="plugin-store-advanced"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 text-ui-base font-medium text-foreground-subtle transition-colors hover:text-foreground">
        <ChevronRight
          className="size-3.5 transition-transform group-open/advanced:rotate-90"
          aria-hidden="true"
        />
        {intl.formatMessage({ id: "settings.plugins.detail.moreDetails" })}
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

const KNOWN_GRANTS: readonly string[] = EXTENSION_GRANTS;

function isKnownGrant(grant: string): grant is ExtensionGrant {
  return KNOWN_GRANTS.includes(grant);
}

/**
 * Extension description before installation (docs/plugins/plugin-publishing.md §4.4): Only view the extension summary of the directory, both compatible and incompatible are displayed.
 * The stalls are first narrowed according to the session stall chain, using the stall name of the authorization facade; for full access, start a new line and use the original text of the authorization dialog box.
 * Files that the App does not recognize will display the original text instead of hiding it. Installed plug-ins display the "Permissions" section and do not display this area.
 */
function PluginStoreExtensionNotice({ item }: { item: StorePluginItem }) {
  const { intl } = usePixCodeIntl();
  const summary = item.listing?.extensionSummary;
  if (item.installed || !summary) return null;
  const known = summary.grants.filter(isKnownGrant);
  const grants: string[] = [
    ...normalizeGrants(known),
    ...new Set(summary.grants.filter((grant) => !isKnownGrant(grant))),
  ];
  const fullAccess = known.includes("sessions.fullAccess");
  return (
    <section data-testid="plugin-store-extension-notice" data-plugin-id={item.id}>
      <div className="border-b border-border pb-2">
        <h2 className="text-ui-lg font-semibold text-foreground">
          {intl.formatMessage({ id: "settings.plugins.store.extension.title" })}
        </h2>
      </div>
      <p className="mt-3 text-ui-base text-foreground">
        {intl.formatMessage({ id: "settings.plugins.store.extension.description" })}
      </p>
      <h3 className="mt-3 text-ui-base font-medium text-foreground">
        {intl.formatMessage({ id: "settings.plugins.store.extension.grantsTitle" })}
      </h3>
      {grants.length === 0 ? (
        <p
          data-testid="plugin-store-extension-no-grants"
          className="mt-1 text-ui-base text-foreground-subtle"
        >
          {intl.formatMessage({ id: "settings.plugins.store.extension.noGrants" })}
        </p>
      ) : (
        <ul className="mt-1 space-y-1">
          {grants.map((grant) => (
            <li
              key={grant}
              data-testid="plugin-store-extension-grant"
              data-grant={grant}
              className="text-ui-base text-foreground-subtle"
            >
              {isKnownGrant(grant)
                ? intl.formatMessage({ id: `extensions.grants.tier.${grant}` })
                : grant}
            </li>
          ))}
        </ul>
      )}
      {fullAccess ? (
        <p
          data-testid="plugin-store-extension-full-access"
          className="mt-3 rounded-lg bg-warning-surface px-3 py-2 text-ui-base text-warning-surface-foreground"
        >
          {intl.formatMessage({ id: "extensions.grants.dialog.fullAccessBody" })}
        </p>
      ) : null}
      <p className="mt-2 text-ui-sm text-foreground-subtle">
        {intl.formatMessage({ id: "settings.plugins.store.extension.consentNote" })}
      </p>
    </section>
  );
}
