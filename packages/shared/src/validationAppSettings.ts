/* oxlint-disable eslint(max-lines) -- AppSettings schema aggregates historical migrations, default values, and patch verification. Splitting will weaken the single entry point for settings migration. */
import { z } from "zod";
import {
  appToolSearchModeSchema,
  DEFAULT_APP_TOOL_SEARCH_MODE,
} from "./app-runtime-preferences.js";
import { SUPPORTED_LOCALES, type AppSettings } from "./protocol.js";
import { resolvePersistedUiLocale, resolvePersistedUiLocalePreference } from "./locale.js";
import { REMOTE_ASSET_INSTALL_MODES } from "./remoteAssetInstallMode.js";
import { isKnownRemoteResourcePackageId } from "./remoteResourcePackages.js";
import { wslUserSchema } from "./wslUserValidation.js";
import { PIXCODE_ENABLED_AGENT_PROVIDERS } from "./pixcode-agent-policy.js";
import { DYNAMIC_WORKFLOW_MODES } from "./dynamic-workflow-feature.js";
import { normalizePixCodeEndpointOrigin } from "./pixcodeEndpoint.js";
import {
  DEFAULT_EMBEDDED_BROWSER_VIEWPORT_PREFERENCE,
  embeddedBrowserViewportPreferenceSchema,
} from "./browser-use/command-metadata.js";
import { providerFamilyConnectionSelectionSettingsSchema } from "./provider-family-connection-selection.js";
import {
  connectionProfileSchema,
  sourceServerRecordSchema,
  sourceServerWorkspaceHistoryEntrySchema,
} from "./source-server/contracts.js";

/** Boot occupation enumeration; export it separately for onboarding records to be narrowed down when backfilling settings. */
const appSettingsOccupationSchema = z.enum([
  "office",
  "developer",
  "independent",
  "infrastructure",
  "product",
  "design",
  "student",
  "creator",
  "operations",
  "marketing",
  "finance",
  "accounting",
  "legal",
  "other",
]);
export const appSettingsOccupationEnum = appSettingsOccupationSchema;

const nonEmptyStringSchema = z.string().trim().min(1);

export const localeSchema = z.enum(SUPPORTED_LOCALES);
export const localePreferenceSchema = z.enum(["system", ...SUPPORTED_LOCALES]);
/** Agent reply language: The language name freely input by the user, see docs/i18n/agent-reply-language.md. */
export const REPLY_LANGUAGE_MAX_LENGTH = 256;
export const replyLanguageSchema = z.string().trim().min(1).max(REPLY_LANGUAGE_MAX_LENGTH);
const pixcodeInteractionBehaviorSchema = z.enum(["queue", "guide"]);
// launch.md "The user's choice": The unknown value when reading the file (the value written by the new version is read after downgrading) is processed by "Follow".
// You can't let one preference field corrupt the entire set of settings.
const dynamicWorkflowModeSettingSchema = z.enum(DYNAMIC_WORKFLOW_MODES).optional().catch(undefined);
const electronReleaseChannelSchema = z.enum(["stable", "preview"]);
const desktopZoomLevelSchema = z.number().int().min(-3).max(5);
const desktopWindowSizeSchema = z.object({
  width: z.number().int().min(480),
  height: z.number().int().min(640),
  maximized: z.boolean(),
});
export const integratedTerminalShellSelectionSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("auto"),
  }),
  z.object({
    mode: z.literal("shell"),
    dialect: z.enum(["cmd", "git-bash"]),
    id: nonEmptyStringSchema,
    label: nonEmptyStringSchema,
    path: nonEmptyStringSchema,
  }),
]);
const enabledBuiltinAgentCliProvidersSchema = z
  // Compatible with old settings: There may be remaining third-party CLI providers in the history list, which will be unified into PixCode Agent after parsing.
  .array(z.enum(["claude", "opencode", "gemini", "codex", "glm"]))
  .transform(() => [...PIXCODE_ENABLED_AGENT_PROVIDERS]);
const providerFamilyDomainSchema = z.string().min(1);

export const postUpdateReleaseNotesPayloadSchema = z.object({
  version: nonEmptyStringSchema,
  title: nonEmptyStringSchema,
  markdown: nonEmptyStringSchema,
  releaseDate: nonEmptyStringSchema.optional(),
  releaseNotesByLocale: z
    .partialRecord(
      localeSchema,
      z.object({ title: nonEmptyStringSchema, markdown: nonEmptyStringSchema }),
    )
    .optional(),
});

const skippedElectronUpdateVersionsSchema = z
  .partialRecord(electronReleaseChannelSchema, nonEmptyStringSchema)
  .default({});

const remoteWorkspaceTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ssh"),
    host: nonEmptyStringSchema,
    port: z.number().int().positive().max(65535).optional(),
    username: nonEmptyStringSchema,
    sshConfigAlias: nonEmptyStringSchema.optional(),
    privateKeyPath: z.string().optional(),
    assetInstallMode: z.enum(REMOTE_ASSET_INSTALL_MODES).optional(),
    resourcePackages: z
      .object({
        selectedPackageIds: z.array(z.string().refine(isKnownRemoteResourcePackageId)).optional(),
      })
      .optional(),
    passwordCredentialKey: nonEmptyStringSchema.optional(),
    privateKeyPassphraseCredentialKey: nonEmptyStringSchema.optional(),
  }),
  z.object({
    kind: z.literal("wsl"),
    distro: z.string().optional(),
    // Remote historical reconnection will directly use the WSL user in settings, and must share the verification with the connection entry to avoid contaminating the identity/log after bypassing the UI.
    user: wslUserSchema.optional(),
  }),
  z.object({
    kind: z.literal("docker"),
    container: nonEmptyStringSchema,
  }),
  z.object({
    kind: z.literal("server"),
    url: z.string().url(),
    name: nonEmptyStringSchema.optional(),
    workspacePath: z.string().optional(),
    serverId: nonEmptyStringSchema.optional(),
    tokenCredentialKey: nonEmptyStringSchema.optional(),
  }),
]);

const appWorkspaceSessionEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("local"),
    workspacePath: nonEmptyStringSchema,
    workspacePurpose: z.enum(["project", "conversation"]).default("project"),
  }),
  z.object({
    kind: z.literal("remote"),
    workspacePath: nonEmptyStringSchema,
    workspacePurpose: z.enum(["project", "conversation"]).default("project"),
    localWorkspacePath: nonEmptyStringSchema.optional(),
    workspaceIdentity: nonEmptyStringSchema.optional(),
    target: remoteWorkspaceTargetSchema,
    lastOpenedAt: z.number().int().nonnegative(),
    lastConnectionStatus: z.enum(["connected", "failed"]),
    lastConnectionError: z.string().optional(),
    lastConnectionErrorCode: z.string().optional(),
  }),
]);

const webRemoteControlRelayV2DeviceSchema = z.object({
  deviceSid: z.string().min(1),
  userId: z.string().min(1),
  endpointOrigin: z.url(),
});
const remoteConversationWorkspaceRecordSchema = z
  .object({
    workspacePath: nonEmptyStringSchema,
    lastResolvedAt: z.number().int().nonnegative(),
  })
  .strict();

const webRemoteControlExternalRelayDeviceSchema = z.object({
  deviceSid: nonEmptyStringSchema,
});
const webRemoteControlLastEnabledContextSchema = z.object({
  workspacePath: nonEmptyStringSchema,
  workspaceIdentity: nonEmptyStringSchema.optional(),
  initialTaskId: nonEmptyStringSchema.optional(),
});
const pixcodeEndpointOriginSchema = z.preprocess((value) => {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  try {
    return normalizePixCodeEndpointOrigin(trimmed);
  } catch {
    return undefined;
  }
}, z.string().optional());

function sanitizePixCodeEndpointOrigin(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const raw = value as Record<string, unknown>;
  if (!("pixcodeEndpointOrigin" in raw)) {
    return value;
  }
  const parsed = pixcodeEndpointOriginSchema.safeParse(raw.pixcodeEndpointOrigin);
  if (parsed.success && typeof parsed.data === "string") {
    return { ...raw, pixcodeEndpointOrigin: parsed.data };
  }
  const { pixcodeEndpointOrigin: _pixcodeEndpointOrigin, ...next } = raw;
  // Non-production endpoint override is an auxiliary field for development. Bad values ​​only discard this field and cannot slow down the reading of the entire settings.
  return next;
}

function sanitizeDesktopWindowSize(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const raw = value as Record<string, unknown>;
  if (!("desktopWindowSize" in raw)) {
    return value;
  }
  const parsed = desktopWindowSizeSchema.safeParse(raw.desktopWindowSize);
  if (parsed.success) {
    return value;
  }
  const { desktopWindowSize: _desktopWindowSize, ...next } = raw;
  // The window size is a non-critical preference. If a bad value is involved in the entire schema verification, all other legal settings will fall back to the default.
  // Only damaged fields are discarded when reading historical settings; strict verification is still maintained when writing patches to avoid further generation of bad data.
  return next;
}

function sanitizeEmbeddedBrowserViewportPreference(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const raw = value as Record<string, unknown>;
  if (!("embeddedBrowserViewportPreference" in raw)) {
    return value;
  }
  const parsed = embeddedBrowserViewportPreferenceSchema.safeParse(
    raw.embeddedBrowserViewportPreference,
  );
  if (parsed.success) {
    return value;
  }
  const { embeddedBrowserViewportPreference: _embeddedBrowserViewportPreference, ...next } = raw;
  // Showing preferences is not a critical startup state, and corruption of a single field should not cause the entire setting.json to be quarantined.
  // When reading, only bad preferences are discarded and returned to default values; patch writing still strictly rejects illegal sizes and scaling.
  return next;
}

function migrateRemoteBoundaryIntroAcknowledgement(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const raw = value as Record<string, unknown>;
  if (raw.remoteBoundaryOnboardingVersion !== 3) return value;
  // Reason: The old client only accepts 2, writing 3 will make the entire setting fall back to the default value. Migrate confirmed 3 to new field,
  // At the same time, restore the old field contract; you cannot just narrow the schema, otherwise the repair version will also lose settings when reading inventory 3.
  return {
    ...raw,
    remoteBoundaryOnboardingVersion: 2,
    remoteBoundaryIntroAcknowledgedVersion: 1,
  };
}

function migrateTaskAutoArchiveReset(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const raw = value as Record<string, unknown>;
  if (raw.taskAutoArchiveResetVersion === 1) return value;
  // The old version may not be executed after the switch is turned on; using it directly after the fix will suddenly archive historical sessions at startup.
  // The first reading is uniformly closed and the persistent mark is not reset after the user reopens it.
  return { ...raw, taskAutoArchiveEnabled: false, taskAutoArchiveResetVersion: 1 };
}

function migrateCloseToTrayOnWindowsDefault(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const raw = value as Record<string, unknown>;
  if (raw.closeToTrayOnWindowsMigrationInitialized === true) {
    return value;
  }
  return {
    ...raw,
    // Reason for initialization: The old version will save the default false and the user's manual shutdown as the same value, making it impossible to distinguish reliably.
    // This version is turned on once; after writing the migration tag, true/false will be retained in the future according to the user's explicit choice.
    closeToTrayOnWindows: true,
    closeToTrayOnWindowsMigrationInitialized: true,
  };
}

function migrateMessageStreamShowReasoningDefault(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const raw = value as Record<string, unknown>;
  if (raw.messageStreamShowReasoningMigrationInitialized === true) {
    return value;
  }
  return {
    ...raw,
    // Reason for initialization: The old version will save the default false and the user's manual shutdown as the same value, making it impossible to distinguish reliably.
    // This version is turned on once; after writing the migration tag, true/false will be retained in the future according to the user's explicit choice.
    messageStreamShowReasoning: true,
    messageStreamShowReasoningMigrationInitialized: true,
  };
}

/**
 * uiLocale / uiLocalePreference (real interface language) of setting.json are merged back into memory fields locale / localePreference.
 * When placing the order, the old fields are only stored in Chinese and English to be compatible with the old version schema. See locale.ts "setting.json interface language storage format".
 * New fields are not entered in appSettingsObjectSchema: AppSettings in memory only has one copy of the real language, which is stripped out by z.object by default.
 */
function applyPersistedUiLocaleFields(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const raw = value as Record<string, unknown>;
  if (!("uiLocale" in raw) && !("uiLocalePreference" in raw)) {
    return value;
  }
  const merged: Record<string, unknown> = { ...raw };
  const locale = resolvePersistedUiLocale(raw);
  const localePreference = resolvePersistedUiLocalePreference(raw);
  if (locale !== undefined) merged.locale = locale;
  if (localePreference !== undefined) merged.localePreference = localePreference;
  return merged;
}

function migrateLegacyLocalePreference(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const raw = value as Record<string, unknown>;
  if ("localePreference" in raw || !("locale" in raw)) {
    return value;
  }

  const parsedLocale = localeSchema.safeParse(raw.locale);
  if (!parsedLocale.success) {
    return value;
  }

  return {
    ...raw,
    // The old setting.json only had locale and could not differentiate between "user's explicit selection of zh-CN" and "default value of zh-CN".
    // Keep the original locale as an explicit preference for the old configuration that has been installed to avoid accidentally switching to system after upgrade.
    localePreference: parsedLocale.data,
  };
}

const legacyRemoteWorkspaceHistoryEntrySchema = z.object({
  id: nonEmptyStringSchema,
  workspacePath: nonEmptyStringSchema,
  localWorkspacePath: nonEmptyStringSchema.optional(),
  workspaceIdentity: nonEmptyStringSchema.optional(),
  target: remoteWorkspaceTargetSchema,
  lastOpenedAt: z.number().int().nonnegative(),
  lastConnectionStatus: z.enum(["connected", "failed"]),
  lastConnectionError: z.string().optional(),
});

function migrateLegacyBuiltinAgentCliProviders(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const raw = value as {
    enabledBuiltinAgentCliProviders?: unknown;
  };

  // Bugfix: After single PixCode Agent migration, the old setting.json may still save the removed third-party CLI provider
  // enabled status. If these values ​​continue to enter the provider option of UI/bot, they will conflict with the only glm status on the server side.
  // Here, the schema entry is unified to PixCode Agent, so that the core provider state has only one source of truth.
  return {
    ...raw,
    enabledBuiltinAgentCliProviders: [...PIXCODE_ENABLED_AGENT_PROVIDERS],
  };
}

function stripHistoricalRemoteResourcePackages(target: unknown): unknown {
  if (!target || typeof target !== "object" || Array.isArray(target)) {
    return target;
  }

  const rawTarget = target as Record<string, unknown>;
  if (rawTarget.kind !== "ssh" || !("resourcePackages" in rawTarget)) {
    return target;
  }

  const { resourcePackages: _resourcePackages, ...nextTarget } = rawTarget;
  // SSH deployment always uses the complete active resource set; the resourcePackages in the old setting.json are historical clippings.
  // Clear it at the configuration entry to avoid subsequent reconnection or tab recovery to continue reading.
  return nextTarget;
}

function migrateLegacyWorkspaceSession(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const raw = value as {
    lastOpenTabs?: unknown;
    lastWorkspaceSession?: unknown;
    remoteWorkspaceHistory?: unknown;
  };
  const migrated = { ...raw } as Record<string, unknown>;
  const lastWorkspaceSession = Array.isArray(raw.lastWorkspaceSession)
    ? raw.lastWorkspaceSession
    : [];

  const hasLegacyRemoteEntries = lastWorkspaceSession.some((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return false;
    }
    return "historyId" in (entry as Record<string, unknown>);
  });

  const legacyRemoteHistory = Array.isArray(raw.remoteWorkspaceHistory)
    ? raw.remoteWorkspaceHistory
    : [];
  const legacyRemoteHistoryById = new Map(
    legacyRemoteHistory.flatMap((entry) => {
      const sanitizedEntry =
        entry && typeof entry === "object" && !Array.isArray(entry)
          ? {
              ...(entry as Record<string, unknown>),
              // Older remoteWorkspaceHistory may hold retired resource bundle IDs.
              // Strip the history selection first and then use the schema to avoid accidentally deleting the entire remote history during the migration phase.
              target: stripHistoricalRemoteResourcePackages(
                (entry as Record<string, unknown>).target,
              ),
            }
          : entry;
      const parsed = legacyRemoteWorkspaceHistoryEntrySchema.safeParse(sanitizedEntry);
      return parsed.success ? [[parsed.data.id, parsed.data] as const] : [];
    }),
  );

  const migratedWorkspaceSessionEntries: Record<string, unknown>[] =
    lastWorkspaceSession.length > 0
      ? lastWorkspaceSession.flatMap((entry): Record<string, unknown>[] => {
          if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
            return [];
          }

          const rawEntry = entry as Record<string, unknown>;
          if (rawEntry.kind === "local" && typeof rawEntry.workspacePath === "string") {
            return [
              {
                kind: "local",
                workspacePath: rawEntry.workspacePath,
                workspacePurpose:
                  rawEntry.workspacePurpose === "conversation" ? "conversation" : "project",
              },
            ];
          }

          if (rawEntry.kind === "remote") {
            if (typeof rawEntry.workspacePath === "string" && rawEntry.target) {
              return [
                {
                  ...rawEntry,
                  target: stripHistoricalRemoteResourcePackages(rawEntry.target),
                },
              ];
            }

            if (typeof rawEntry.historyId === "string") {
              const legacyRemoteEntry = legacyRemoteHistoryById.get(rawEntry.historyId);
              return legacyRemoteEntry
                ? [
                    {
                      kind: "remote",
                      workspacePath: legacyRemoteEntry.workspacePath,
                      ...(legacyRemoteEntry.localWorkspacePath
                        ? { localWorkspacePath: legacyRemoteEntry.localWorkspacePath }
                        : {}),
                      ...(legacyRemoteEntry.workspaceIdentity
                        ? { workspaceIdentity: legacyRemoteEntry.workspaceIdentity }
                        : {}),
                      target: stripHistoricalRemoteResourcePackages(legacyRemoteEntry.target),
                      lastOpenedAt: legacyRemoteEntry.lastOpenedAt,
                      lastConnectionStatus: legacyRemoteEntry.lastConnectionStatus,
                      ...(legacyRemoteEntry.lastConnectionError
                        ? { lastConnectionError: legacyRemoteEntry.lastConnectionError }
                        : {}),
                    },
                  ]
                : [];
            }
          }

          return [];
        })
      : [];
  const migratedLegacyLocalEntries = Array.isArray(raw.lastOpenTabs)
    ? raw.lastOpenTabs.flatMap((workspacePath) =>
        typeof workspacePath === "string"
          ? [
              {
                kind: "local" as const,
                workspacePath,
                workspacePurpose: "project" as const,
              },
            ]
          : [],
      )
    : [];
  const existingLocalWorkspacePaths = new Set(
    migratedWorkspaceSessionEntries.flatMap((entry) =>
      entry.kind === "local" && typeof entry.workspacePath === "string"
        ? [entry.workspacePath]
        : [],
    ),
  );
  const nextWorkspaceSession = [
    ...migratedWorkspaceSessionEntries,
    ...migratedLegacyLocalEntries.filter(
      (entry) => !existingLocalWorkspacePaths.has(entry.workspacePath),
    ),
  ];

  // The old setting.json split the local session, remote history, and combined session into three places.
  // Once only one of them is deleted, when the recovery is started, a bifurcated state will appear, such as "the list is still there but cannot be restored" or "remote data remains".
  // Here, it is merged into lastWorkspaceSession in the schema parsing stage, and old fields are actively removed.
  // Ensure that all subsequent reading and writing only revolve around a single source of truth.
  if (
    nextWorkspaceSession.length > 0 ||
    hasLegacyRemoteEntries ||
    Array.isArray(raw.lastOpenTabs)
  ) {
    migrated.lastWorkspaceSession = nextWorkspaceSession;
  }
  delete migrated.lastOpenTabs;
  delete migrated.remoteWorkspaceHistory;
  return migrated;
}

const appSettingsObjectSchema = z.object({
  recentProjects: z.array(z.string()).default([]),
  locale: localeSchema.default("en-US"),
  // Shortcut key user override (semantic verification is fault-tolerant in the ui/src/shortcuts table stage, and the schema only cares about the shape)
  shortcutBindings: z.record(z.string(), z.array(z.string())).optional(),
  localePreference: localePreferenceSchema.default("system"),
  terminalInheritSystemProfile: z.boolean().default(true),
  terminalFontFamily: nonEmptyStringSchema.optional(),
  integratedTerminalShell: integratedTerminalShellSelectionSchema.optional(),
  httpProxy: nonEmptyStringSchema.optional(),
  httpProxyNoProxy: nonEmptyStringSchema.optional(),
  httpProxyCaCertPath: nonEmptyStringSchema.optional(),
  preinstalledToolsAutoInstall: z.boolean().optional(),
  preinstalledToolsAgentDisabled: z.array(z.string().min(1)).optional(),
  embeddedBrowserAllowInsecureCertificates: z.boolean().default(false),
  fileTreeHtmlClickOpensBrowser: z.boolean().default(false),
  embeddedBrowserViewportPreference: embeddedBrowserViewportPreferenceSchema.default(
    DEFAULT_EMBEDDED_BROWSER_VIEWPORT_PREFERENCE,
  ),
  // The input box computer operation entrance is changed to not be displayed by default, and the setting items are retained and closed by default.
  // default only takes effect on the default field, and users who have explicitly saved false will still be displayed.
  computerUseComposerEntryHidden: z.boolean().default(true),
  taskAutoArchiveEnabled: z.boolean().default(false),
  taskAutoArchiveResetVersion: z.literal(1).default(1),
  taskAutoArchiveOlderThanDays: z.number().int().positive().max(365).default(30),
  closeToTrayOnWindows: z.boolean().default(true),
  closeToTrayOnWindowsMigrationInitialized: z.boolean().default(true),
  // default(false): New installations and existing users will be regarded as not being reset when they start for the first time. The main process will decide whether to migrate based on the platform.
  closeToTrayLinuxMigrationInitialized: z.boolean().default(false),
  keepAwakeWhileRunning: z.boolean().default(false),
  // Native offline push reporting switch (spec: docs/web-remote-control/mobile-event-push.md 6.4).
  // Must be declared in the complete schema, otherwise explicit false will be stripped after merging.
  mobilePushEnabled: z.boolean().default(true),
  desktopZoomLevel: desktopZoomLevelSchema.optional(),
  desktopWindowSize: desktopWindowSizeSchema.optional(),
  desktopChromiumHardwareAccelerationEnabled: z.boolean().default(true),
  messageStreamShowReasoning: z.boolean().default(true),
  messageStreamShowReasoningMigrationInitialized: z.boolean().default(true),
  messageStreamShowTodos: z.boolean().default(false),
  pixcodeInteractionBehavior: pixcodeInteractionBehaviorSchema.default("queue"),
  askUserQuestionAutoResolutionEnabled: z.boolean().default(true),
  pluginAutoRecommendationEnabled: z.boolean().default(false),
  modelIoFullRetentionEnabled: z.boolean().default(false),
  dynamicWorkflowMode: dynamicWorkflowModeSettingSchema,
  enabledBuiltinAgentCliProviders: enabledBuiltinAgentCliProvidersSchema.default([
    ...PIXCODE_ENABLED_AGENT_PROVIDERS,
  ]),
  startPlanRecommendationDismissed: z.boolean().default(false),
  providerFamilyConnectionSelections: providerFamilyConnectionSelectionSettingsSchema.default({}),
  providerFamilyDomain: providerFamilyDomainSchema.optional(),
  providerFamilyDomainUpdatedAt: z.number().int().nonnegative().optional(),
  providerFamilyDomainMigrated: z.boolean().default(false),
  // PixCode account login is optional (needed only for PixCode Models and
  // account features). Once the user skips it, the startup welcome entry
  // stays closed; manual login remains available.
  loginEntrySkipped: z.boolean().default(false),
  nativeSearchEnhancementsEnabled: z.boolean().default(true),
  toolSearchMode: appToolSearchModeSchema.default(DEFAULT_APP_TOOL_SEARCH_MODE),
  totalTokensReminderEnabled: z.boolean().default(false),
  agentAlwaysBackgroundEnabled: z.boolean().default(true),
  onboardingOccupation: appSettingsOccupationSchema.nullish(),
  proactiveSuggestionsEnabled: z.boolean().optional(),
  memoryEnabled: z.boolean().default(false),
  // Illegal values ​​(empty strings, overlong strings) that are changed manually are treated as unset. Do not let this item corrupt the entire setting.
  replyLanguage: replyLanguageSchema.optional().catch(undefined),
  lastWorkspaceSession: z.array(appWorkspaceSessionEntrySchema).default([]),
  lastActiveWorkspace: appWorkspaceSessionEntrySchema.nullable().optional(),
  remoteConversationWorkspaceBySourceServerId: z
    .record(nonEmptyStringSchema, remoteConversationWorkspaceRecordSchema)
    .optional(),
  sourceServers: z.array(sourceServerRecordSchema).default([]),
  connectionProfiles: z.array(connectionProfileSchema).default([]),
  sourceServerWorkspaceHistory: z.array(sourceServerWorkspaceHistoryEntrySchema).default([]),
  // Reason for the bug: In the past, this switch was only declared in patch schema. After merging SettingService and then running the complete schema, it will be
  // Explicit false stripping causes it to revert to default on after reboot. A complete schema must have this persistence fact.
  remoteStartupAutoReconnectEnabled: z.boolean().optional(),
  sourceServerDirectoryMigrationVersion: z.literal(1).optional(),
  remoteBoundaryOnboardingVersion: z.literal(2).optional(),
  remoteBoundaryIntroAcknowledgedVersion: z.literal(1).optional(),
  lastActiveTabIndex: z.number().int().nonnegative().default(0),
  lastActiveTaskByWorkspace: z.record(z.string(), z.string()).optional(),
  dataBaseDir: z.string().trim().min(1).optional(),
  pendingPostUpdateReleaseNotes: postUpdateReleaseNotesPayloadSchema.optional(),
  receivePreviewUpdates: z.boolean().default(false),
  autoDownloadAndInstallUpdates: z.boolean().default(false),
  skippedElectronUpdateVersions: skippedElectronUpdateVersionsSchema,
  settingsSyncFirstRunPromptHandled: z.boolean().optional(),
  webRemoteControlRelayV2Device: webRemoteControlRelayV2DeviceSchema.optional(),
  webRemoteControlExternalRelayDevice: webRemoteControlExternalRelayDeviceSchema.optional(),
  webRemoteControlLastEnabledContext: webRemoteControlLastEnabledContextSchema.optional(),
  pixcodeEndpointOrigin: pixcodeEndpointOriginSchema.optional(),
});

export const appSettingsSchema = z.preprocess(
  (value) =>
    sanitizeEmbeddedBrowserViewportPreference(
      sanitizeDesktopWindowSize(
        migrateMessageStreamShowReasoningDefault(
          migrateCloseToTrayOnWindowsDefault(
            migrateLegacyLocalePreference(
              applyPersistedUiLocaleFields(
                sanitizePixCodeEndpointOrigin(
                  migrateLegacyWorkspaceSession(
                    migrateLegacyBuiltinAgentCliProviders(
                      migrateRemoteBoundaryIntroAcknowledgement(migrateTaskAutoArchiveReset(value)),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  appSettingsObjectSchema,
);

export const appSettingsPatchSchema = z.object({
  recentProjects: z.array(z.string()).optional(),
  locale: localeSchema.optional(),
  shortcutBindings: z.record(z.string(), z.array(z.string())).optional(),
  localePreference: localePreferenceSchema.optional(),
  terminalInheritSystemProfile: z.boolean().optional(),
  terminalFontFamily: nonEmptyStringSchema.optional(),
  integratedTerminalShell: integratedTerminalShellSelectionSchema.optional(),
  httpProxy: nonEmptyStringSchema.optional(),
  httpProxyNoProxy: nonEmptyStringSchema.optional(),
  httpProxyCaCertPath: nonEmptyStringSchema.optional(),
  preinstalledToolsAutoInstall: z.boolean().optional(),
  preinstalledToolsAgentDisabled: z.array(z.string().min(1)).optional(),
  embeddedBrowserAllowInsecureCertificates: z.boolean().optional(),
  fileTreeHtmlClickOpensBrowser: z.boolean().optional(),
  embeddedBrowserViewportPreference: embeddedBrowserViewportPreferenceSchema.optional(),
  computerUseComposerEntryHidden: z.boolean().optional(),
  taskAutoArchiveEnabled: z.boolean().optional(),
  taskAutoArchiveOlderThanDays: z.number().int().positive().max(365).optional(),
  closeToTrayOnWindows: z.boolean().optional(),
  keepAwakeWhileRunning: z.boolean().optional(),
  mobilePushEnabled: z.boolean().optional(),
  closeToTrayOnWindowsMigrationInitialized: z.boolean().optional(),
  closeToTrayLinuxMigrationInitialized: z.boolean().optional(),
  desktopZoomLevel: desktopZoomLevelSchema.optional(),
  desktopWindowSize: desktopWindowSizeSchema.optional(),
  desktopChromiumHardwareAccelerationEnabled: z.boolean().optional(),
  messageStreamShowReasoning: z.boolean().optional(),
  messageStreamShowReasoningMigrationInitialized: z.boolean().optional(),
  messageStreamShowTodos: z.boolean().optional(),
  pixcodeInteractionBehavior: pixcodeInteractionBehaviorSchema.optional(),
  askUserQuestionAutoResolutionEnabled: z.boolean().optional(),
  pluginAutoRecommendationEnabled: z.boolean().optional(),
  modelIoFullRetentionEnabled: z.boolean().optional(),
  // The empty string is the sentinel for "delete selection, return to follow": RPC will eat undefined, and normalizeSettingsPatch will normalize it to delete.
  dynamicWorkflowMode: z.union([z.enum(DYNAMIC_WORKFLOW_MODES), z.literal("")]).optional(),
  enabledBuiltinAgentCliProviders: enabledBuiltinAgentCliProvidersSchema.optional(),
  startPlanRecommendationDismissed: z.boolean().optional(),
  providerFamilyConnectionSelections: providerFamilyConnectionSelectionSettingsSchema.optional(),
  providerFamilyDomain: z.union([providerFamilyDomainSchema, z.literal("")]).optional(),
  providerFamilyDomainUpdatedAt: z.number().int().nonnegative().optional(),
  providerFamilyDomainMigrated: z.boolean().optional(),
  loginEntrySkipped: z.boolean().optional(),
  nativeSearchEnhancementsEnabled: z.boolean().optional(),
  toolSearchMode: appToolSearchModeSchema.optional(),
  totalTokensReminderEnabled: z.boolean().optional(),
  agentAlwaysBackgroundEnabled: z.boolean().optional(),
  onboardingOccupation: z
    .enum([
      "office",
      "developer",
      "independent",
      "infrastructure",
      "product",
      "design",
      "student",
      "creator",
      "operations",
      "marketing",
      "finance",
      "accounting",
      "legal",
      "other",
    ])
    .nullish(),
  proactiveSuggestionsEnabled: z.boolean().optional(),
  memoryEnabled: z.boolean().optional(),
  replyLanguage: replyLanguageSchema.optional(),
  lastWorkspaceSession: z.array(appWorkspaceSessionEntrySchema).optional(),
  lastActiveWorkspace: appWorkspaceSessionEntrySchema.nullable().optional(),
  remoteConversationWorkspaceBySourceServerId: z
    .record(nonEmptyStringSchema, remoteConversationWorkspaceRecordSchema)
    .optional(),
  sourceServers: z.array(sourceServerRecordSchema).optional(),
  connectionProfiles: z.array(connectionProfileSchema).optional(),
  sourceServerWorkspaceHistory: z.array(sourceServerWorkspaceHistoryEntrySchema).optional(),
  remoteStartupAutoReconnectEnabled: z.boolean().optional(),
  sourceServerDirectoryMigrationVersion: z.literal(1).optional(),
  remoteBoundaryOnboardingVersion: z.literal(2).optional(),
  remoteBoundaryIntroAcknowledgedVersion: z.literal(1).optional(),
  lastActiveTabIndex: z.number().int().nonnegative().optional(),
  lastActiveTaskByWorkspace: z.record(z.string(), z.string()).optional(),
  dataBaseDir: z.string().trim().min(1).optional(),
  pendingPostUpdateReleaseNotes: postUpdateReleaseNotesPayloadSchema.optional(),
  receivePreviewUpdates: z.boolean().optional(),
  autoDownloadAndInstallUpdates: z.boolean().optional(),
  skippedElectronUpdateVersions: z
    .partialRecord(electronReleaseChannelSchema, nonEmptyStringSchema)
    .optional(),
  settingsSyncFirstRunPromptHandled: z.boolean().optional(),
  webRemoteControlRelayV2Device: webRemoteControlRelayV2DeviceSchema.optional(),
  webRemoteControlExternalRelayDevice: webRemoteControlExternalRelayDeviceSchema.optional(),
  webRemoteControlLastEnabledContext: webRemoteControlLastEnabledContextSchema.optional(),
  pixcodeEndpointOrigin: pixcodeEndpointOriginSchema.optional(),
});
