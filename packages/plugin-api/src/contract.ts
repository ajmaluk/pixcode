// @pixcode-dev/plugin-api root entrypoint (docs/plugins/extension-host.md §17.9): types for extension code.
// Only re-exports types from extension-host-protocol, never hand-writes a second copy; no runtime code.
export type {
  // ctx and entry module
  CommandCall,
  Disposable,
  ExtensionContext,
  ExtensionLocalContext,
  ExtensionModule,
  CapabilitySubscriptionErrorListener,
  // Capability inputs and outputs (derived from the same source as ctx members)
  CapabilityId,
  ExtensionCapabilityInput,
  ExtensionCapabilityOutput,
  // Errors: discriminated by code; ExtensionError is type-only
  ExtensionError,
  ExtensionErrorCode,
  // Scopes and slot values
  ResolvedScope,
  ScopeInput,
  SlotBadge,
  SlotItemPatch,
  SlotValue,
  WorkspaceRef,
  // Extension views
  ExtensionViewInput,
  JsonSchemaObject,
  McpServerLike,
  ViewCall,
  ViewDefinition,
  ViewInstance,
  ViewResource,
  ViewServerFactory,
  ViewTool,
  // Capability value types
  ExtensionEnv,
  ExtensionModel,
  ExtensionSettings,
  ExtensionSettingsUpdate,
  GenerationMetrics,
  MentionCommandArgs,
  MentionItemsResult,
  NotificationSkipReason,
  NotificationsShowInput,
  NotificationsShowResult,
  WorkbenchSession,
  WorkbenchStartDraftInput,
} from "@pixcode/shared/extension-host";
