import type { TuiReadClipboardImage, TuiWriteClipboardText } from "@pixcode/tui";
import type { UiLocale } from "@pixcode/i18n";
import type { Logger } from "@pixcode/contracts";
import type {
  createManagedCdpBrowserRuntime,
  ManagedCdpBrowserRuntimeOptions,
} from "@pixcode/adapters/browser";
import type {
  createDefaultProviderEndpointRoutingPort,
  createModelAdapter,
  createPixCodeApp,
  CreateDefaultProviderEndpointRoutingPortOptions,
  CreateModelAdapterOptions,
  inspectPixCodeSkill,
  inspectWorkspaceHookTrust,
  grantWorkspaceHookTrust,
  revokeWorkspaceHookTrustCli,
  inspectPixCodeCustomCommand,
  InspectPixCodeCustomCommandOptions,
  InspectPixCodeSkillOptions,
  loginPixCodeSupabaseCli,
  PixCodeSupabaseLoginOptions,
  listPixCodeCustomCommands,
  ListPixCodeCustomCommandsOptions,
  loadPixCodeCustomCommand,
  listPixCodeSessions,
  listPixCodeSkills,
  ListPixCodeSessionsOptions,
  ListPixCodeSkillsOptions,
  logoutPixCodeCli,
  LogoutPixCodeCliOptions,
  resolveLatestSession,
  ResolveLatestSessionOptions,
  RunPixCodeProtocolAgentOptions,
  preparePixCodeTelemetryEnv,
  startProcessProviderRegistryRuntime,
  shutdownPixCodeTelemetry,
  PixCodeAppOptions,
} from "@pixcode/bootstrap";
import type { CliEnv, DotenvLoadResult, LoadCliDotenvOptions } from "./env.js";
import type { PluginsCommandOverrides } from "./plugins-command.js";
import type { CliShutdownProcess } from "./shutdown.js";
import type { resolveWorkspaceGitBranch } from "./tui-workspace-git.js";

export type BootstrapModule = typeof import("@pixcode/bootstrap");

export interface RunDependencies extends PluginsCommandOverrides {
  migrateStorage?: () => Promise<import("@pixcode/shared/sqlite-migrations").MigrationResult>;
  protocolLifecycle?: RunPixCodeProtocolAgentOptions["lifecycle"];
  protocolInput?: NodeJS.ReadableStream;
  createManagedCdpBrowserRuntime?: (
    options?: ManagedCdpBrowserRuntimeOptions,
  ) => ReturnType<typeof createManagedCdpBrowserRuntime>;
  createModelAdapter?: (
    options?: CreateModelAdapterOptions,
  ) => ReturnType<typeof createModelAdapter>;
  createProviderEndpointRoutingPort?: (
    options: CreateDefaultProviderEndpointRoutingPortOptions,
  ) => ReturnType<typeof createDefaultProviderEndpointRoutingPort>;
  createPixCodeApp?: (
    options?: PixCodeAppOptions,
  ) => Awaited<ReturnType<typeof createPixCodeApp>> | ReturnType<typeof createPixCodeApp>;
  /**
   * Session-event shaper for --output-format stream-json. Defaults to the
   * bootstrap module's, which is also what the protocol server uses; injectable
   * so a caller that supplies its own `createPixCodeApp` (tests, embedders) can
   * still stream, since the bootstrap module is not loaded on that path.
   */
  mapSessionEvent?: BootstrapModule["mapSessionEvent"];
  cwd?: () => string;
  env?: CliEnv;
  inspectSkill?: (options: InspectPixCodeSkillOptions) => ReturnType<typeof inspectPixCodeSkill>;
  inspectWorkspaceHookTrust?: typeof inspectWorkspaceHookTrust;
  grantWorkspaceHookTrust?: typeof grantWorkspaceHookTrust;
  revokeWorkspaceHookTrustCli?: typeof revokeWorkspaceHookTrustCli;
  inspectCustomCommand?: (
    options: InspectPixCodeCustomCommandOptions,
  ) => ReturnType<typeof inspectPixCodeCustomCommand>;
  loginPixCodeSupabaseCli?: (
    options?: PixCodeSupabaseLoginOptions,
  ) => ReturnType<typeof loginPixCodeSupabaseCli>;
  loadDotenv?: (options?: LoadCliDotenvOptions) => DotenvLoadResult;
  preparePixCodeTelemetryEnv?: typeof preparePixCodeTelemetryEnv;
  projectConfigPath?: string;
  listSessions?: (options: ListPixCodeSessionsOptions) => ReturnType<typeof listPixCodeSessions>;
  listCustomCommands?: (
    options: ListPixCodeCustomCommandsOptions,
  ) => ReturnType<typeof listPixCodeCustomCommands>;
  loadCustomCommand?: (
    options: InspectPixCodeCustomCommandOptions,
  ) => ReturnType<typeof loadPixCodeCustomCommand>;
  // The headless slash route must use the same criterion as the reserved name gate of the app facade; the default is bootstrap.
  // The injection point is just so that the single test does not have to pull up the entire bootstrap module. See prompt-command.ts.
  isReservedSlashCommandName?: BootstrapModule["isReservedPixCodeSlashCommandName"];
  listSkills?: (options: ListPixCodeSkillsOptions) => ReturnType<typeof listPixCodeSkills>;
  logger?: Logger;
  readClipboardImage?: TuiReadClipboardImage;
  writeClipboardText?: TuiWriteClipboardText;
  resolveLatestSession?: (
    options: ResolveLatestSessionOptions,
  ) => ReturnType<typeof resolveLatestSession>;
  resolveWorkspaceGitBranch?: typeof resolveWorkspaceGitBranch;
  logoutPixCodeCli?: (options?: LogoutPixCodeCliOptions) => ReturnType<typeof logoutPixCodeCli>;
  runPixCodeProtocolAgent?: (options?: RunPixCodeProtocolAgentOptions) => Promise<void>;
  runTui?: typeof import("@pixcode/tui").runTui;
  /** Test/embedding override for `/update`; the default runs the installed CLI distribution updater. */
  updateCli?: (args: string) => Promise<string>;
  skipUserConfig?: boolean;
  userConfigPath?: string;
  exitProcess?: (code: number) => void;
  shutdownCleanupTimeoutMs?: number;
  shutdownProcess?: CliShutdownProcess;
  startProcessProviderRegistryRuntime?: typeof startProcessProviderRegistryRuntime;
  shutdownPixCodeTelemetry?: typeof shutdownPixCodeTelemetry;
}

export type CliPermissionMode = "build" | "plan" | "edit" | "yolo" | "guarded";
export type CliRuntimeMode = CliPermissionMode | "auto";

export interface CliModeState {
  current?: CliRuntimeMode;
  override?: CliPermissionMode;
}

export interface CliTargetRequest {
  objective: string;
  replaceExisting: boolean;
}

export type ModeCapableApp = Awaited<ReturnType<typeof createPixCodeApp>> & {
  getMode?: () => CliRuntimeMode;
  setLocale?: (locale: UiLocale) => Promise<{ locale: "en-US" | "zh-CN" }>;
  setMode?: (mode: CliRuntimeMode) => Promise<{ mode: CliRuntimeMode }>;
};

export interface CliResumeRequest {
  continueSession: boolean;
  resumeSessionId?: string;
}
