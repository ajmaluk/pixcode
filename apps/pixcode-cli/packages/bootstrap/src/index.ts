// Bootstrap public API surface.

export * from "./app/create-app.js";
export type {
  ListPixCodeSessionsOptions,
  PromptInput,
  ResolveLatestSessionOptions,
  ResumeOptions,
  RunPixCodeProtocolAgentOptions,
  SendInputOptions,
  SendInputResult,
  SetLocaleResult,
  SteerTurnOptions,
  SubmitPromptOptions,
  UserPromptInput,
  PixCodeApp,
  PixCodeAppOptions,
  PixCodeModelOption,
} from "./app/types.js";
export * from "./auth-login.js";
export * from "./supabase-login.js";
export {
  inspectPixCodeCustomCommand,
  listPixCodeCustomCommands,
  loadPixCodeCustomCommand,
} from "./custom-commands.js";
export type {
  InspectPixCodeCustomCommandOptions,
  ListPixCodeCustomCommandsOptions,
  PixCodeCustomCommandInspection,
} from "./custom-commands.js";
export { createModelAdapter } from "./model-factory.js";
export type { CreateModelAdapterOptions } from "./model-factory.js";
export {
  createDefaultProviderEndpointRoutingPort,
  resolveProcessProviderEndpointRoutingPort,
} from "./provider-endpoint-routing.js";
export type {
  CreateDefaultProviderEndpointRoutingPortOptions,
  ResolveProcessProviderEndpointRoutingPortOptions,
} from "./provider-endpoint-routing.js";
export { startProcessProviderRegistryRuntime } from "./app/process-provider-registry-runtime.js";
export type { ProcessProviderRegistryRuntimeOptions } from "./app/process-provider-registry-runtime.js";
export {
  addPixCodePluginMarketplace,
  getPixCodePluginsOverview,
  installPixCodeMarketplacePlugin,
  listPixCodePlugins,
  removePixCodePluginMarketplace,
  resolvePixCodePlugins,
  setPixCodePluginEnabled,
  uninstallPixCodeMarketplacePlugin,
  updatePixCodeMarketplacePlugin,
  updatePixCodePluginMarketplace,
  validatePixCodePluginPath,
} from "./plugins.js";
export type {
  AddPixCodeMarketplaceOptions,
  InstallPixCodeMarketplacePluginOptions,
  ListPixCodePluginsOptions,
  RemovePixCodeMarketplaceOptions,
  ResolvePixCodePluginsOptions,
  SetPixCodePluginEnabledOptions,
  SetPixCodePluginEnabledResult,
  UninstallPixCodeMarketplacePluginOptions,
  UpdatePixCodeMarketplaceOptions,
  UpdatePixCodeMarketplacePluginOptions,
  ValidatePixCodePluginPathOptions,
  PixCodeAvailablePluginData,
  PixCodeInstalledPluginData,
  PixCodeMarketplaceSummaryData,
  PixCodeMarketplaceUpdateData,
  PixCodePluginInstallData,
  PixCodePluginUpdateData,
  PixCodePluginsOverviewData,
} from "./plugins.js";
export { runPixCodeProtocolAgent } from "./pixcode-protocol-entrypoint.js";
// Exposed for the CLI's --output-format stream-json: it needs the same event
// shape the protocol server emits, rather than inventing a second one.
export { mapSessionEvent } from "./pixcode-protocol/session-mapper.js";
export { preparePixCodeTelemetryEnv, shutdownPixCodeTelemetry } from "./telemetry-bootstrap.js";
export type { SessionTranscriptMessage, SessionTranscriptPart } from "./session-transcript.js";
export { listPixCodeSessions, resolveLatestSession } from "./sessions.js";
export { inspectPixCodeSkill, listPixCodeSkills } from "./skills.js";
export type {
  InspectPixCodeSkillOptions,
  ListPixCodeSkillsOptions,
  PixCodeSkillInspection,
} from "./skills.js";
// Exposed for the CLI's headless slash routing: it must decide "is this a real
// custom command?" with the *same* reserved-name gate the app facade's
// customCommandPromptResolver applies, or the two disagree and a reserved name
// reaches the model as literal prompt text. See prompt-command.ts.
export { isReservedPixCodeSlashCommandName } from "./slash-command-surface.js";
export {
  grantWorkspaceHookTrust,
  inspectWorkspaceHookTrust,
  revokeWorkspaceHookTrustCli,
} from "./workspace-hook-trust-cli.js";
export type {
  WorkspaceHookTrustCliItem,
  WorkspaceHookTrustCliStatus,
  WorkspaceHookTrustCliTarget,
} from "./workspace-hook-trust-cli.js";

export {
  createOfficialPluginPreparation,
  type OfficialPluginPreparation,
} from "./app/bundled-plugins.js";
// Embedded calls reuse product request assembly to avoid source header and network configuration drift.
export { createRuntimeAiSdkModelExecutionConfig } from "./model-config.js";
