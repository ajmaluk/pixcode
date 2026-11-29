import type {
  ComposerMentionGroup,
  ExtensionLauncherViewItem,
  ExtensionProblem,
  ExtensionSlotEntry,
  ExtensionSlotsSources,
  ExtensionViewSidePaneTab,
  FileViewerRoute,
  NavPrimaryItem,
} from "@/extension-slots/contract.js";
import {
  findStaticView,
  isExtensionTargetKind,
  mergeSlotValues,
  workspaceScopeKey,
  type ExtensionRunStatus,
  type ExtensionSlotId,
  type ExtensionStaticTable,
  type LocalizedText,
  type ResolvedScope,
  type SlotScopeKey,
  type StaticView,
  type WorkspaceRef,
} from "@pixcode/shared/extension-host";

// Pure functions: static table ⊕ running state ⊕ dynamic value → slot entry to render (docs/plugins/extension-host.md §16.1).
// Each of the three pieces of data has a unique owner (static table: Window Host; running status and dynamic values: extended process; extended process status: Main),
// Only the latest one is merged here and no status is held.

export interface SlotRenderScope {
  workspace: WorkspaceRef | null;
  sessionId: string | null;
}

/** Scope keys to merge when rendering, from lowest to highest: App → Workspace → Session. */
export function slotScopeKeys(scope: SlotRenderScope): SlotScopeKey[] {
  const keys: SlotScopeKey[] = ["app"];
  if (scope.workspace) keys.push(workspaceScopeKey(scope.workspace));
  if (scope.sessionId) keys.push(`session:${scope.sessionId}`);
  return keys;
}

function runStatusOf(
  sources: ExtensionSlotsSources,
  pluginId: string,
): ExtensionRunStatus | undefined {
  return sources.snapshot?.extensions.find((entry) => entry.pluginId === pluginId);
}

/**
 * The entries currently to be displayed in a certain slot are sorted by order and id. Static entries are returned as usual when the extension process is stopped:
 * The target entry in the extension process (view, command) has hostStopped, and the slot component displays "Extension has stopped" and reloads.
 * Entries for extensions that fail to activate, are waiting for activation confirmation, or choose not to activate are not returned (there is another row on the startup page); entries with the dynamic value visible=false are not returned.
 */
export function selectSlotEntries(
  sources: ExtensionSlotsSources,
  slot: ExtensionSlotId,
  scope: SlotRenderScope,
): ExtensionSlotEntry[] {
  const table = sources.table;
  if (!table) return [];
  const keys = slotScopeKeys(scope);
  const hostStopped = sources.status?.state === "stopped";
  const entries: ExtensionSlotEntry[] = [];
  for (const plugin of table.plugins) {
    for (const item of plugin.slotItems) {
      if (item.slot !== slot) continue;
      const extensionTarget = isExtensionTargetKind(item.target.kind);
      if (extensionTarget && runStatusOf(sources, plugin.pluginId)?.state === "failed") continue;
      // After the store is installed, wait for activation confirmation or the user chooses not to activate (§17.7): without it in the extension process, the view/command entry cannot be opened.
      if (extensionTarget && plugin.activation) continue;
      const value = mergeSlotValues(sources.snapshot?.values[item.id], keys);
      if (value.visible === false) continue;
      entries.push({
        item,
        pluginName: plugin.name,
        value,
        hostStopped: extensionTarget && hostStopped,
      });
    }
  }
  return entries.sort((a, b) => a.item.order - b.item.order || a.item.id.localeCompare(b.item.id));
}

/** composer.status is only displayed when text is set (when the extension process stops, the dynamic value is cleared and the entry is not displayed). */
export function selectComposerStatusEntries(
  sources: ExtensionSlotsSources,
  scope: SlotRenderScope,
): ExtensionSlotEntry[] {
  return selectSlotEntries(sources, "composer.status", scope).filter(({ value }) =>
    Boolean(value.text),
  );
}

/**
 * The scope of the command in the input box: the current session (the draft is the warm-up session); when there is no session, it is the workspace; when there is neither, it is the App.
 * Clicks on composer.status are shared with queries on composer.mention.
 */
export function composerCommandScope(
  workspace: WorkspaceRef | null,
  sessionId: string | null,
): ResolvedScope {
  if (workspace && sessionId) return { kind: "session", workspace, sessionId };
  if (workspace) return { kind: "workspace", workspace };
  return { kind: "app" };
}

/** An entry in composer.mention: static declaration ⊕ group name ⊕ whether the extension process should be stopped. */
export type ComposerMentionEntry = Pick<
  ComposerMentionGroup,
  "itemId" | "pluginId" | "pluginName" | "title"
> & {
  target: { kind: "command" | "tool"; id: string };
  hostStopped: boolean;
};

/**
 * Entries for composer.mention (§16.6), sorted by order, id. Group name: entry title → command title (command) → plug-in name.
 * Entries with dynamic value visible=false and command entries of extensions whose activation failed are not returned (selectSlotEntries).
 */
export function selectComposerMentionEntries(
  sources: ExtensionSlotsSources,
  scope: SlotRenderScope,
): ComposerMentionEntry[] {
  return selectSlotEntries(sources, "composer.mention", scope).flatMap(
    ({ item, pluginName, hostStopped }) => {
      const kind = item.target.kind;
      if (kind !== "command" && kind !== "tool") return [];
      const extension = sources.table?.plugins.find(
        (plugin) => plugin.pluginId === item.pluginId,
      )?.extension;
      const command =
        kind === "command" && extension?.state === "ok"
          ? extension.commands.find((candidate) => candidate.id === item.target.id)
          : undefined;
      return [
        {
          itemId: item.id,
          pluginId: item.pluginId,
          pluginName,
          title: item.title ?? command?.title ?? pluginName,
          target: { kind, id: item.target.id },
          hostStopped,
        },
      ];
    },
  );
}

/** View entries on the startup page: the title and icon default to the view declaration. */
export function selectLauncherViewItems(
  sources: ExtensionSlotsSources,
  scope: SlotRenderScope,
): ExtensionLauncherViewItem[] {
  return selectSlotEntries(sources, "sidePane.launcher", scope).flatMap(
    ({ item, pluginName, value, hostStopped }) => {
      const view = findStaticView(sources.table, item.target.id);
      if (!view) return [];
      const icon = item.icon ?? view.icon;
      return [
        {
          itemId: item.id,
          viewId: view.id,
          title: item.title ?? view.title,
          ...(icon ? { icon } : {}),
          pluginName,
          ...(value.tooltip ? { tooltip: value.tooltip } : {}),
          hostStopped,
        },
      ];
    },
  );
}

/**
 * Startup page question line: Maximum of one line per plugin. Priority: The extension in the manifest is illegal/incompatible → activation failed →
 * There are unavailable slot entries (the first field path is shown). Displayed as usual when the extension process is stopped (data comes from a static table).
 */
export function selectExtensionProblems(sources: ExtensionSlotsSources): ExtensionProblem[] {
  const problems: ExtensionProblem[] = [];
  for (const plugin of sources.table?.plugins ?? []) {
    const base = {
      pluginId: plugin.pluginId,
      name: plugin.name,
      ...(plugin.version ? { version: plugin.version } : {}),
    };
    const extension = plugin.extension;
    if (extension?.state === "invalid") {
      problems.push({ ...base, state: "invalid", reason: extension.reason, path: extension.path });
      continue;
    }
    if (extension?.state === "incompatible") {
      problems.push({ ...base, state: "incompatible", reason: extension.reason });
      continue;
    }
    const run = runStatusOf(sources, plugin.pluginId);
    if (run?.state === "failed") {
      problems.push({ ...base, state: "failed", reason: run.reason ?? "" });
      continue;
    }
    const first = plugin.problems[0];
    if (first) problems.push({ ...base, state: "invalid", reason: first.reason, path: first.path });
  }
  return problems.sort((a, b) => a.name.localeCompare(b.name));
}

/** All legal and extended-compatible views in the static table. */
export function selectStaticViews(table: ExtensionStaticTable | null): StaticView[] {
  return (table?.plugins ?? []).flatMap((plugin) =>
    plugin.extension?.state === "ok" ? plugin.extension.views : [],
  );
}

/** Plug-in id comparison by code point: the sorting result has nothing to do with the language of the running environment (§16.5 "Dictionary order"). */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Entry for nav.primary (§16.4). Navigation is app-level: dynamic values ​​are only merged per app scope.
 * The title defaults to the view title (view target), and then defaults to the plug-in name; it will not be displayed if the view target cannot find the view declaration.
 */
export function selectNavPrimaryItems(sources: ExtensionSlotsSources): NavPrimaryItem[] {
  return selectSlotEntries(sources, "nav.primary", { workspace: null, sessionId: null }).flatMap(
    ({ item, pluginName, value, hostStopped }) => {
      const kind = item.target.kind;
      if (kind !== "view" && kind !== "surface") return [];
      const view = kind === "view" ? findStaticView(sources.table, item.target.id) : undefined;
      if (kind === "view" && !view) return [];
      const icon = item.icon ?? view?.icon;
      return [
        {
          itemId: item.id,
          pluginId: item.pluginId,
          pluginName,
          title: item.title ?? view?.title ?? pluginName,
          ...(icon ? { icon } : {}),
          ...(value.tooltip ? { tooltip: value.tooltip } : {}),
          // Unread mark (§18.1 H11): When the extension process stops, the snapshot is cleared and the mark disappears.
          ...(value.badge !== undefined ? { badge: value.badge } : {}),
          target: { kind, id: item.target.id },
          hostStopped,
        },
      ];
    },
  );
}

/** Sort by parsing the title according to the current language; if the titles are the same, sort them by plug-in id. */
export function sortNavPrimaryItems(
  items: readonly NavPrimaryItem[],
  locale: string,
): Array<NavPrimaryItem & { label: string }> {
  return items
    .map((item) => ({
      ...item,
      label: resolveLocalizedText(item.title, locale) || item.pluginName,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, locale) || compareIds(a.pluginId, b.pluginId));
}

/**
 * Search for file.viewer (§16.5): A match occurs if the filename (lowercase) ends with one of the entry's extensions. Take the first one for each plug-in
 * Matching entries (selectSlotEntries have been sorted by order, id); when there are multiple plug-ins, take the first plug-in id in dictionary order.
 * `others` is the failed plugin id (used for conflict logs). When the extension process is stopped, the view item cannot be opened and does not participate in selection.
 */
export function selectFileViewer(
  sources: ExtensionSlotsSources,
  fileName: string,
  workspace: WorkspaceRef | null,
): { route: FileViewerRoute; others: string[] } | null {
  const name = fileName.toLowerCase();
  const byPlugin = new Map<string, FileViewerRoute>();
  for (const { item, hostStopped } of selectSlotEntries(sources, "file.viewer", {
    workspace,
    sessionId: null,
  })) {
    if (byPlugin.has(item.pluginId) || hostStopped) continue;
    const kind = item.target.kind;
    if (kind !== "view" && kind !== "surface") continue;
    const matches = (item.fileExtensions ?? []).some(
      (extension) => name.length > extension.length && name.endsWith(extension),
    );
    if (!matches) continue;
    const view = kind === "view" ? findStaticView(sources.table, item.target.id) : undefined;
    if (kind === "view" && !view) continue;
    byPlugin.set(item.pluginId, {
      itemId: item.id,
      pluginId: item.pluginId,
      target: { kind, id: item.target.id },
      ...(view ? { view } : {}),
    });
  }
  const [winner, ...others] = [...byPlugin.keys()].sort(compareIds);
  if (!winner) return null;
  return { route: byPlugin.get(winner)!, others };
}

/**
 * view viewer tag of file.viewer (§16.5): one per file, id with workspace relative path, focus on the same file when it is opened again;
 * The title is the filename; input is passed to view.input of the view instance. path is a posix path relative to the workspace.
 */
export function buildFileViewerTab(
  view: StaticView,
  file: { path: string; workspace: WorkspaceRef },
): ExtensionViewSidePaneTab {
  return {
    id: `extension-view:${view.id}:file:${file.path}`,
    type: "extension-view",
    viewId: view.id,
    title: file.path.split("/").pop() || file.path,
    ...(view.icon ? { icon: view.icon } : {}),
    input: { kind: "file", path: file.path, workspace: file.workspace },
  };
}

/** Title is a string or a mapping by language: exact language → co-host language → en-US → first item. */
export function resolveLocalizedText(text: LocalizedText | undefined, locale: string): string {
  if (!text) return "";
  if (typeof text === "string") return text;
  const language = locale.split("-")[0];
  return (
    text[locale] ??
    Object.entries(text).find(([key]) => key.split("-")[0] === language)?.[1] ??
    text["en-US"] ??
    Object.values(text)[0] ??
    ""
  );
}
