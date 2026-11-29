import {
  bindPrelaunchedElectronSession,
  PrelaunchedElectronOwner,
} from "#e2e/helpers/e2e-prelaunched-electron";
import { startPreinstalledToolsRealFixture } from "#e2e/helpers/preinstalled-tools-real-fixture";
import { startPreinstalledToolsRewriteFixture } from "#e2e/helpers/preinstalled-tools-rewrite-fixture";
import { startPreinstalledToolsFaultFixture } from "#e2e/helpers/preinstalled-tools-fault-fixture";
import {
  startPreinstalledToolsFixture,
  writeEmptyPreinstalledToolsCatalog,
} from "#e2e/helpers/preinstalled-tools-fixture";
import { seedSidebarRichContentFixture } from "./test/e2e/helpers/sidebar-rich-content-fixture.js";
import { createConversationShareMockRoute } from "./test/e2e/helpers/conversation-share-mock-route.js";
import { prepareTtftOtlpFixture } from "./test/e2e/helpers/ttft-otlp-fixture.js";
import { resolveWindowsE2EMobileBrowserExecutable } from "./test/e2e/helpers/e2e-mobile-browser-executable.js";
import {
  loadToolSearchResponses,
  toolSearchResponseStage,
  type ToolSearchRequest,
} from "./test/e2e/helpers/toolsearch-provider.js";
import {
  requestSecurityCaptureMocks,
  recordRequestSecurityCaptureMode,
  requestSecurityWorkerEnv,
  restoreRequestSecurityEndpointEnv,
  requestSecurityClientConfig,
  requestSecurityAgentConfig,
  requestSecuritySpecTimeout,
  startRequestSecurityFixture,
  stopRequestSecurityFixture,
} from "./test/e2e/helpers/request-security-edition/index.js";
import {
  presentationResponse,
  type EntitlementPresentation,
} from "./test/e2e/fixtures/entitlement-presentation.js";
/* eslint-disable max-lines -- WDIO configuration requires centralized maintenance of Electron, Xvfb, agent and container demo parameters. Splitting them will make the test entry more difficult to track. */
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { tmpdir, userInfo } from "node:os";
import {
  resolveE2EChromedriverExecutable,
  startE2EChromedriverServer,
} from "./scripts/e2e-chromedriver-server.mjs";
import {
  captureWorkspaceSources,
  withE2ESourceEvidence,
} from "./test/e2e/reporting/e2e-source-evidence.js";
import { config as loadDotenv } from "dotenv";
import {
  PROVIDER_RESPONSIVE_TEAM_NAME,
  buildProviderResponsiveStartBalance,
} from "./test/e2e/fixtures/provider-family-responsive.js";
import {
  findFixtureIndex,
  startUpstreamReplayServer,
  type UpstreamReplayServer,
} from "./test/e2e/helpers/upstream-replay-server.js";
import {
  hasUpstreamCaseLocalReplayFixtureForWorker,
  resolveUpstreamE2EHttpMode,
  resolveUpstreamE2EHttpModeForWorker,
  resolvePluginReplayFixturePaths,
  resolveUpstreamReplayFixturePaths as resolveUpstreamReplayFixturePathsFromContract,
  type UpstreamReplayFixtureMode,
} from "./test/e2e/helpers/upstream-replay-fixture-resolution.js";
import {
  buildE2ERunIdArg,
  buildWindowsTaskkillArgs,
  createWindowsE2EHomeMarkerArg,
  listE2EProcessTreePids,
  waitE2EDelay,
} from "./test/e2e/helpers/e2e-process-cleanup.js";
import {
  collectE2EWebDriverPageHandleCandidates,
  type E2EBrowserTargetInfo,
} from "./test/e2e/helpers/e2e-window-target.js";
import { runE2EBeforeSessionSetup } from "./test/e2e/helpers/e2e-before-session.js";
import {
  PROJECT_UPGRADE_ORDER_SPEC,
  seedProjectUpgradeOrderFixture,
} from "./test/e2e/helpers/project-upgrade-order-fixture.js";
import {
  isNativeKeychainCredentialSpec,
  resolveAskUserQuestionClockScaleForWorker,
  resolveE2ECredentialSecret,
} from "./test/e2e/helpers/e2e-worker-environment.js";
import {
  CODING_PLAN_TEAM_MOCK_BASE_URL_ENV,
  CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV,
  applyCodingPlanTeamMockEnv,
  applyCodingPlanUpgradeMockEnv,
  applyBusinessTeamMockEnv,
  clearCodingPlanTeamMockEnv,
  clearCodingPlanUpgradeMockEnv,
  shouldPrepareCodingPlanTeamMock,
  shouldReuseDesktopE2EBuild,
  isOffPeakTeamPlanSpec,
} from "./test/e2e/helpers/coding-plan-mock-env.js";
import {
  CN_UNLINKED_E2E_PIXCODE_JWT,
  buildCnUnlinkedProfileResponse,
} from "./test/e2e/helpers/start-plan-cn-unlinked-fixture.js";
import {
  createCodingPlanDataPlaneResponse,
  dataPlaneResponseHeaders,
  type DataPlaneTurnFixture,
} from "./test/e2e/helpers/coding-plan-data-plane-response.js";
import {
  HIGHSPEED_MOCK_SCENARIO_ENV,
  resolveHighspeedE2EMockScenario,
} from "./test/e2e/helpers/highspeed-mock-env.js";
import { createE2ERendererBridgeRootHooks } from "./test/e2e/helpers/e2e-renderer-bridge-root-hook.js";
import { resetDraftRegenerationResend } from "#e2e/helpers/draft-regeneration-resend";
import { installHookTrustFixture } from "./test/e2e/helpers/hook-trust-fixture.js";
import { installHookTrustWorktreeFixture } from "./test/e2e/helpers/hook-trust-worktree-fixture.js";
import { resolveUpstreamModels } from "./test/e2e/helpers/upstream-recorded-models.js";
import { runMeasuredE2ELifecyclePhase } from "./test/e2e/helpers/e2e-lifecycle-measurement.js";
import { createE2ERunnerFinalizationGuard } from "./test/e2e/helpers/e2e-runner-finalization-guard.js";
import { installHooksLifecycleFixture } from "./test/e2e/helpers/hooks-lifecycle-fixture.js";
import { installStopToolResultsFixture } from "./test/e2e/helpers/stop-tool-results-fixture.js";
import { installBashPrefixPermissionPnpmShim } from "./test/e2e/helpers/bash-prefix-permission-shim.js";
import {
  applyE2EWorkerModelRetryEnv,
  applyE2EWorkerReplayProxyEnv,
  replaceChromeUserDataDirArg,
  resolveE2EWorkerModelStreamIdleTimeoutMs,
  resolveE2EWebDriverRequestLimits,
  resolveE2EWorkerChromiumProfileDir,
  workerSpecsContain,
} from "./test/e2e/helpers/e2e-worker-isolation.js";
import { createE2EStartupCredentialSeed } from "./test/e2e/helpers/e2e-startup-credentials.js";
import { seedRemoteOnboardingFixture } from "./test/e2e/helpers/remote-startup-profile.js";
import {
  installOfficialPluginCacheTemplate,
  prepareOfficialPluginCacheTemplate,
} from "./test/e2e/helpers/official-plugin-cache-prewarm.js";
import { getE2EProviderEndpointEnv } from "#e2e/helpers/e2e-provider-endpoint";
import { prepareOAuthCompletionRaceFixture } from "./test/e2e/helpers/oauth-completion-race-fixture.js";
import { prepareWebRemoteControlAuthGateFixture } from "./test/e2e/helpers/web-remote-control-auth-gate-fixture.js";
import { prepareAccessToken401Fixture } from "./test/e2e/helpers/access-token-401-fixture.js";
import { prepareVoiceInputFixture } from "./test/e2e/helpers/asr-mock-server.js";
import { prepareOfficialMcpAuthRoutingFixture } from "#e2e/helpers/mcp-official-auth-routing-fixture";
import { prepareMcpFailureGuidanceFixture } from "#e2e/helpers/mcp-failure-guidance-fixture";
import { createE2EReplayFixtureVariables } from "./test/e2e/helpers/e2e-runtime-paths.js";
import { stageE2EAppOutput } from "./test/e2e/helpers/e2e-app-output-stage.js";
import {
  ensureSharedSnapshot,
  fileSignature,
  stageE2EAppOutputWithSharedRenderer,
} from "./test/e2e/helpers/e2e-shared-stage-cache.js";
import { withE2EDesktopBuildLock } from "./scripts/ensure-e2e-desktop-build.mjs";
import { PREINSTALLED_ENTRY_SHIM_PROCESS_TIMEOUT_MS } from "./scripts/build-windows-preinstalled-entry-shim.mjs";
import {
  ensureSshRemoteReleaseAssets,
  resolveSshRemoteReleaseScope,
} from "./test/e2e/helpers/e2e-ssh-remote-release-assets.js";
import {
  listSpecsRequiringRemoteRelease,
  REMOTE_RELEASE_DIR_ENV,
} from "./test/e2e/helpers/e2e-remote-release-requirement.js";
import { ASK_USER_QUESTION_E2E_CLOCK_SCALE_ENV } from "@pixcode/shared";
import {
  seedPersonalProviderConfig,
  seedPersonalDefaultModelSelection,
  type PersonalProviderConfigSeed,
} from "./test/e2e/helpers/model-provider-restart-config.js";
import {
  DEFAULT_E2E_NETWORK_CAPTURE_NO_PROXY,
  startE2ENetworkCaptureProxy,
  type E2ENetworkCaptureProxy,
} from "./test/e2e/helpers/network-capture-proxy.js";
import {
  resetCodingPlanUpgradeMockServer,
  resolveCodingPlanUpgradeMockScenario,
  shouldPrepareCodingPlanUpgradeMockForBuild,
  startCodingPlanUpgradeMockServer,
  type CodingPlanUpgradeMockServer,
} from "./test/e2e/helpers/coding-plan-upgrade-mock-server.js";
import {
  resolveE2EMaxInstances,
  resolveE2EScheduledSpecFiles,
} from "./test/e2e/helpers/e2e-spec-resolution.js";
import {
  MANUAL_REVIEW_SPEC_GLOB,
  hasRequiredSshE2EEnvironment,
  isExplicitE2ESpecSelection,
  resolveEnvironmentGatedFormalSpecExcludes,
} from "./scripts/e2e-formal-spec-selection.mjs";
import {
  applyDynamicWorkflowConfigMockEnv,
  clearDynamicWorkflowConfigMockEnv,
  resolveDynamicWorkflowConfigMockScenario,
  startDynamicWorkflowConfigMockServer,
  type DynamicWorkflowConfigMockServer,
} from "./test/e2e/helpers/dynamic-workflow-config-mock-server.js";
import {
  resolveModelContextBudgetConfigMockScenario,
  startModelContextBudgetConfigMockServer,
  type ModelContextBudgetConfigMockServer,
} from "./test/e2e/helpers/model-context-budget-config-mock-server.js";
import {
  MODEL_PROVIDER_CATALOG_PAYLOAD,
  resolveSubagentLoginCatalogConfigVersion,
  resolveSubagentLoginCatalogPayload,
} from "./test/e2e/helpers/model-provider-catalog-mock-server.js";
import {
  applyClientScenesMockEnv,
  clearClientScenesMockEnv,
  shouldUseClientScenesMock,
  startClientScenesMockServer,
  type ClientScenesMockServer,
} from "./test/e2e/helpers/client-scenes-mock-server.js";
import {
  resolvePluginCdnZipMarketplaceLastUpdated,
  seedPluginCdnZipMarketplaceFixture,
  shouldUsePluginCdnZipMarketplaceFixture,
  startPluginCdnZipFixtureServer,
  stopPluginCdnZipFixtureServer,
  type PluginCdnZipFixtureServer,
} from "./test/e2e/helpers/plugin-cdn-zip-marketplace.js";
import { E2EFailureArtifactCollector } from "./test/e2e/reporting/e2e-failure-artifacts.js";
import {
  classifyError,
  createE2EReporter,
  isSkippedWdioStatus,
  resolveWdioTestStatus,
} from "./test/e2e/reporting/e2e-reporting.js";
import type { E2ELifecyclePhase } from "./test/e2e/reporting/e2e-reporting-types.js";
import {
  DEFAULT_E2E_ELECTRON_INSTALL_TIMEOUT_MS,
  resolveE2EElectronBinary,
} from "./test/e2e/helpers/e2e-electron-binary.js";
import {
  CONTEXT_WINDOW_COLD_RESUME_MAX_TOKENS,
  CONTEXT_WINDOW_COLD_RESUME_MAX_OUTPUT_TOKENS,
  CONTEXT_WINDOW_COLD_RESUME_MODEL_ID,
  CONTEXT_WINDOW_COLD_RESUME_PROVIDER_ID,
  CONTEXT_WINDOW_COLD_RESUME_PROVIDER_NAME,
  seedProviderReadinessHistoryFixture,
} from "./test/e2e/helpers/provider-readiness-history-fixture.js";
import {
  PASSIVE_AGENT_STARTUP_SCENARIO,
  SMALL_AGENT_WARMUP_SCENARIO,
  seedPassiveAgentStartupWorkspaces,
} from "./test/e2e/helpers/passive-agent-startup-fixture.js";
import { seedSessionHistoryFirstFixture } from "./test/e2e/helpers/session-history-first-fixture.js";
import { seedTaskIndexRowAuthorityFixture } from "./test/e2e/helpers/task-list-row-authority-fixture.js";
import { seedDeleteAllArchivedTasksFixture } from "./test/e2e/helpers/delete-all-archived-tasks-fixture.js";
import { seedTaskTitleMarqueeFixture } from "./test/e2e/helpers/task-title-marquee-fixture.js";
import { seedAppUsageE2EFixture } from "./test/e2e/helpers/usage-stats-app-usage-fixture.js";

const DESKTOP_DIR = import.meta.dirname;
const execFileAsync = promisify(execFile);
const REPO_ROOT = resolve(DESKTOP_DIR, "../..");
const E2E_ELECTRON_SERVICE_MODULE_PATH = resolve(
  DESKTOP_DIR,
  "test/e2e/helpers/e2e-electron-service.ts",
);
const E2E_LOCAL_ENV_FILES = [
  resolve(DESKTOP_DIR, ".env.e2e.local"),
  resolve(REPO_ROOT, ".env.e2e.local"),
  // The warehouse no longer provides shared keys: .env.e2e.local.example only lists the variable name and leaves the value blank, and is not read as a fallback.
];
// Bug root cause: Electron binary preflight was loaded earlier than the local E2E env, and the missing package fix bypassed the mirror and
// Proxy, certificate and cache configuration. All runner initializations that read process.env must follow this call.
loadE2ELocalEnv();
let preinstalledToolsFixture: Awaited<ReturnType<typeof startPreinstalledToolsFixture>> | undefined;
const BUILD_DESKTOP_AGENT_SCRIPT = resolve(REPO_ROOT, "scripts/build-desktop-agent-cli.mjs");
const PIXCODE_CLI_ENTRYPOINT = resolve(REPO_ROOT, "apps/pixcode-cli/packages/cli/dist/pixcode.cjs");
const E2E_HOME_DIR = resolve(
  process.env.PIXCODE_E2E_HOME_DIR?.trim() ||
    // Reason for repair: When multiple WDIO locals are concurrently used, they will clear each other's default .e2e-home, resulting in a white screen in the window.
    // DevTools breaks the link or fails to wait for the login page; the default path remains compatible and explicit isolation is allowed during debugging.
    resolve(DESKTOP_DIR, ".e2e-home"),
);
const E2E_PACKAGED_APP_BINARY_PATH = process.env.PIXCODE_E2E_PACKAGED_APP_PATH?.trim()
  ? resolve(process.env.PIXCODE_E2E_PACKAGED_APP_PATH)
  : null;
// Directory isolation has been rolled back: all Desktop E2E continues to use the historical ~/.pixcode layout.
const E2E_STORAGE_ROOT = resolve(E2E_HOME_DIR, ".pixcode");
const E2E_APP_CONFIG_DIR = resolve(E2E_STORAGE_ROOT, "v2");
const E2E_APP_SETTINGS_FILE = resolve(E2E_APP_CONFIG_DIR, "setting.json");
const E2E_APP_CREDENTIALS_FILE = resolve(E2E_APP_CONFIG_DIR, "credentials.json");
const E2E_APP_PROVIDER_CONFIG_FILE = resolve(E2E_APP_CONFIG_DIR, "provider_config.json");
// The staged Electron app only has the main/host/renderer product and does not carry the warehouse-level config/provider.
// If the Host is allowed to deduce the bundled config based on app.getAppPath(), the non-existing path will be treated as
// bundled release, model configuration initialization fails directly. E2E explicitly injects the same read-only baseline; off-peak
// The spec will be overwritten as a case-local file with mock endpoint in startOffPeakE2EMock.
const E2E_DEFAULT_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE = resolve(
  REPO_ROOT,
  "config/provider/pixcode-builtin.json",
);
const INITIAL_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE =
  process.env.PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE?.trim();
const E2E_OFFPEAK_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE = resolve(
  REPO_ROOT,
  ".cache/desktop-e2e-provider-config/official-offpeak-mock.json",
);
const E2E_AGENTS_STATE_FILE = resolve(E2E_APP_CONFIG_DIR, "agents-state.json");
const E2E_CLI_CONFIG_DIR = resolve(E2E_STORAGE_ROOT, "cli");
const E2E_CLI_CONFIG_FILE = resolve(E2E_CLI_CONFIG_DIR, "config.json");
const E2E_CLI_AGENTS_DIR = resolve(E2E_CLI_CONFIG_DIR, "agents");
const E2E_USER_AGENTS_DIR = resolve(E2E_STORAGE_ROOT, "agents");
const E2E_NETWORK_CAPTURE_DIR = resolve(
  process.env.PIXCODE_E2E_NETWORK_CAPTURE_DIR?.trim() ||
    // Reason for repair: beforeSession will clear .e2e-home; the CA of the packet capture agent must be placed in
    // Outside the reset range, otherwise the agent will encounter ENOENT when reading httpProxyCaCertPath.
    resolve(DESKTOP_DIR, ".e2e-network-capture"),
);
const E2E_CERT_CACHE_ROOT =
  process.env.PIXCODE_E2E_CERT_CACHE_DIR?.trim() || resolve(REPO_ROOT, ".cache");
const E2E_NETWORK_CAPTURE_CA_DIR = resolve(E2E_CERT_CACHE_ROOT, "desktop-e2e-network-capture-ca");
const E2E_CODING_PLAN_DATA_PLANE_CA_DIR = resolve(
  E2E_CERT_CACHE_ROOT,
  "desktop-e2e-coding-plan-data-plane-ca",
);
const E2E_BROWSER_DRIVER_CACHE_DIR = resolve(REPO_ROOT, ".cache/wdio-browser-drivers");
const DESKTOP_BUILD_OUTPUT_DIR = resolve(DESKTOP_DIR, "out");
const DESKTOP_BUILD_ENTRY_POINT = resolve(DESKTOP_BUILD_OUTPUT_DIR, "main/index.js");
const E2E_RENDERER_ASSETS_DIR = resolve(DESKTOP_DIR, "out/renderer/assets");
const UPSTREAM_CAPTURE_ARTIFACT_PATH = resolve(E2E_NETWORK_CAPTURE_DIR, "upstream-provider.json");
const CODING_PLAN_DATA_PLANE_ARTIFACT_PATH = resolve(
  E2E_NETWORK_CAPTURE_DIR,
  "coding-plan-data-plane.json",
);
const E2E_PROVIDER_RUNTIME_FILE = resolve(E2E_NETWORK_CAPTURE_DIR, "upstream-runtime.json");
const UPSTREAM_REPLAY_FIXTURE_ROOT = resolve(DESKTOP_DIR, "test/e2e/fixtures/upstream");
const UPSTREAM_COMMON_REPLAY_FIXTURE_PATH = resolve(UPSTREAM_REPLAY_FIXTURE_ROOT, "common.json");
const UPSTREAM_CONVERSATION_SESSION_REPLAY_FIXTURE_DIR = resolve(
  UPSTREAM_REPLAY_FIXTURE_ROOT,
  "conversation-session",
);
const UPSTREAM_CONVERSATION_SESSION_CASE_MANIFEST_DIR = resolve(
  DESKTOP_DIR,
  "test/e2e/fixtures/cases/conversation-session",
);
const LEGACY_UPSTREAM_REPLAY_FIXTURE_PATHS = [
  resolve(UPSTREAM_REPLAY_FIXTURE_ROOT, "provider-conversation-tool-cross-product.json"),
  resolve(UPSTREAM_REPLAY_FIXTURE_ROOT, "provider-basic.json"),
];
const UPSTREAM_CAPTURE_RESPONSE_PREVIEW_BYTES = 8 * 1024 * 1024;
const UPSTREAM_CAPTURE_RESPONSE_CHUNK_TIMELINE_BYTES = 16 * 1024 * 1024;
const E2E_ELECTRON_INSTALL_TIMEOUT_MS =
  readPositiveIntegerEnv("PIXCODE_E2E_ELECTRON_INSTALL_TIMEOUT_MS") ??
  DEFAULT_E2E_ELECTRON_INSTALL_TIMEOUT_MS;
// Strip ELECTRON_RUN_AS_NODE if set by parent agent/IDE shell to ensure Electron runs as an application.
delete process.env.ELECTRON_RUN_AS_NODE;
const ELECTRON_APP_BINARY_PATH =
  E2E_PACKAGED_APP_BINARY_PATH ??
  resolveE2EElectronBinary({
    desktopDir: DESKTOP_DIR,
    environment: process.env,
    installTimeoutMs: E2E_ELECTRON_INSTALL_TIMEOUT_MS,
    repoRoot: REPO_ROOT,
  });
const UPSTREAM_PROVIDER_SPEC = "./test/e2e/infrastructure/smoke/upstream-provider.test.ts";
const PLUGIN_NO_GIT_GITHUB_ARCHIVE_SPEC = "plugin-no-git-github-archive.test.ts";
const GIT_COMMIT_DIALOG_UI_FLOW_SPEC = "git-commit-dialog-ui-flow.test.ts";
const OAUTH_CREDENTIAL_RECOVERY_SPEC = "oauth-credential-recovery.test.ts";
const JWT_EXPIRY_REAUTHENTICATION_SPEC = "jwt-expiry-reauthentication.test.ts";
const AGENT_ALWAYS_BACKGROUND_SPEC = "conversation-session-agent-always-background.test.ts";
const SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_SPEC =
  "subagent-coding-plan-login-catalog-stale.test.ts";
const SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE = "subagent-login-catalog-stale";
const SUBAGENT_CODING_PLAN_OAUTH_FLOW_ID = "e2e-subagent-pixcode-flow";
const SUBAGENT_CODING_PLAN_OAUTH_STATE = "e2e-subagent-pixcode-state";
const PROVIDER_READINESS_AGENT_STARTUP_SPEC = "provider-readiness-agent-startup.test.ts";
const CONTEXT_WINDOW_COLD_RESUME_SPEC = "conversation-session-context-window-cold-resume.test.ts";
const PASSIVE_AGENT_STARTUP_SPEC = "workspace-passive-agent-startup.test.ts";
const AGENT_WARMUP_LIFECYCLE_SPEC = "workspace-agent-warmup-lifecycle.test.ts";
const AGENT_WARMUP_SMALL_SET_SPEC = "workspace-agent-warmup-small-set.test.ts";
const PROVIDER_SAVE_DORMANT_AGENT_SPEC = "workspace-provider-save-dormant-agent.test.ts";
const MODEL_PROVIDER_REGRESSION_GAPS_SPEC =
  "conversation-session-model-provider-regression-gaps.test.ts";
// Only the "multi-workspace restored" startup state of this set of fixtures is used for workspace switching, and the agent warm-up behavior is not asserted.
const BROWSER_CROSS_WORKSPACE_CLOSE_SPEC = "browser-tab-close-cross-workspace.test.ts";
const BROWSER_CROSS_WORKSPACE_ATTACHMENT_SPEC =
  "browser-tab-attachment-restore-cross-workspace.test.ts";
const WORKSPACE_REMOVAL_RUNTIME_RELEASE_SPEC = "workspace-removal-runtime-release.test.ts";
// Agent Browser Use dialogue + two restored workspaces: Verify that the remaining shells of other workspaces do not leave audible guests after the tab is closed.
const BROWSER_USE_AGENT_TAB_CLOSED_RESIDUAL_GUEST_SPEC =
  "conversation-session-browser-use-agent-tab-closed-residual-guest.test.ts";
const AGENT_WARMUP_FIXTURE_SPECS = [
  PASSIVE_AGENT_STARTUP_SPEC,
  AGENT_WARMUP_LIFECYCLE_SPEC,
  AGENT_WARMUP_SMALL_SET_SPEC,
  PROVIDER_SAVE_DORMANT_AGENT_SPEC,
  BROWSER_CROSS_WORKSPACE_CLOSE_SPEC,
  BROWSER_CROSS_WORKSPACE_ATTACHMENT_SPEC,
  BROWSER_USE_AGENT_TAB_CLOSED_RESIDUAL_GUEST_SPEC,
  WORKSPACE_REMOVAL_RUNTIME_RELEASE_SPEC,
  MODEL_PROVIDER_REGRESSION_GAPS_SPEC,
] as const;
/** Only two workspace specs are needed, and the small scenario requires 7 less seed directories. */
const SMALL_AGENT_WARMUP_SPECS = [
  AGENT_WARMUP_SMALL_SET_SPEC,
  BROWSER_CROSS_WORKSPACE_CLOSE_SPEC,
  BROWSER_CROSS_WORKSPACE_ATTACHMENT_SPEC,
  BROWSER_USE_AGENT_TAB_CLOSED_RESIDUAL_GUEST_SPEC,
  WORKSPACE_REMOVAL_RUNTIME_RELEASE_SPEC,
  MODEL_PROVIDER_REGRESSION_GAPS_SPEC,
] as const;
const TASK_INDEX_ROW_AUTHORITY_SPEC = "conversation-session-task-index-row-authority.test.ts";
const TASK_TITLE_MARQUEE_SPEC = "conversation-session-task-title-marquee.test.ts";
const GIT_REVIEW_ENTRY_SPEC = "conversation-session-git-review-entry.test.ts";
const WINDOWS_AGENT_METRIC_PROBE_ABSENCE_SPEC = "windows-agent-metric-probe-absence.test.ts";
const HOOKS_LIFECYCLE_SPEC = "conversation-session-hooks-lifecycle.test.ts";
const HOOK_TRUST_SPEC = "conversation-session-hook-trust.test.ts";
const HOOK_TRUST_WORKTREE_SPEC = "conversation-session-hook-trust-worktree.test.ts";
const E2E_PROVIDER_ID = "e2e-upstream";
const E2E_PROVIDER_ALTERNATE_PROVIDER_ID = "e2e-upstream-alt";
const E2E_PROVIDER_ALTERNATE_PROVIDER_NAME = "Upstream E2E Alt";
// The model name is controlled by E2E_PROVIDER_MODEL / E2E_PROVIDER_SECONDARY_MODEL. If not set, the recorded model of the playback fixture is used.
const { model: E2E_PROVIDER_MODEL, secondaryModel: E2E_PROVIDER_SECONDARY_MODEL } =
  resolveUpstreamModels();
const SUBAGENT_PROVIDER_REGISTRY_COLD_START_SPEC =
  "conversation-session-subagent-provider-registry-cold-start.test.ts";
const BUILT_IN_SUBAGENT_MODEL_OVERRIDES_SPEC =
  "conversation-session-built-in-subagent-model-overrides.test.ts";
const SETTINGS_SUBAGENT_CREATE_EDIT_PERSISTENCE_SPEC =
  "settings-subagent-create-edit-persistence.test.ts";
const SUBAGENT_REASONING_AGENT_NAME = "e2e-reasoning-reviewer";
const SUBAGENT_RUNTIME_CATALOG_REASONING_SPEC =
  "conversation-session-subagent-runtime-catalog-reasoning.test.ts";
const SUBAGENT_RUNTIME_CATALOG_PROVIDER_ID = "e2e-claude-runtime-catalog";
const SUBAGENT_RUNTIME_CATALOG_PROVIDER_NAME = "Claude Runtime Catalog E2E";
const SUBAGENT_RUNTIME_CATALOG_MODEL = "claude-opus-4-8";
const SUBAGENT_RUNTIME_CATALOG_AGENT_NAME = "e2e-claude-catalog-reviewer";
const OFFPEAK_SUBAGENT_MODEL_INHERITANCE_SPEC =
  "conversation-session-offpeak-subagent-model-inheritance.test.ts";
const OFFPEAK_INVALID_TICKET_SPEC = "conversation-session-off-peak-invalid-ticket.test.ts";
const MODEL_PROVIDER_PLAN_SURFACE_SPEC = "conversation-session-model-provider-plan-surface.test.ts";
const SUBAGENT_TEAM_SCOPE_SPEC = "conversation-session-subagent-team-scope.test.ts";
const TOOL_ERROR_SURFACE_SPEC = "conversation-session-tool-error-surface.test.ts";
const MODEL_OUTPUT_TOKEN_BUDGET_SPEC = "conversation-session-model-output-token-budget.test.ts";
const MODEL_OUTPUT_TOKEN_PREFLIGHT_SPEC = "conversation-session-model-output-token-preflight";
const OUTPUT_LIMIT_CONTINUE_MARKDOWN_PROTOCOLS_SPEC =
  "conversation-session-output-limit-continue-markdown-protocols.test.ts";
const SUBAGENT_PROVIDER_REGISTRY_AGENT_NAME = "e2e-provider-registry-reviewer";
const TOOL_ERROR_SURFACE_STALE_AGENT_NAME = "e2e-stale-error-reviewer";
const TOOL_ERROR_SURFACE_HEALTHY_AGENT_NAME = "e2e-healthy-error-reviewer";
// The upstream supplier address is provided by E2E_PROVIDER_BASE_URL. The warehouse does not hard-code any supplier; it is only required when accessing the real upstream in capture mode.
// The playback mode uses the local playback server, and the actual effective address is passed to each test process through E2E_PROVIDER_RUNTIME_BASE_URL.
const E2E_PROVIDER_UPSTREAM_BASE_URL = process.env.E2E_PROVIDER_BASE_URL?.trim() ?? "";
const E2E_PROVIDER_REPLAY_API_KEY = "e2e-fixture-key";
const CODING_PLAN_MODEL_SSE_BODY =
  'event: message_start\ndata: {"type":"message_start","message":{"id":"coding-plan-e2e","type":"message","role":"assistant","content":[],"model":"glm-e2e","stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":128,"output_tokens":0}}}\n\n' +
  'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n' +
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"coding-plan-e2e-ok"}}\n\n' +
  'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n' +
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":12}}\n\n' +
  'event: message_stop\ndata: {"type":"message_stop"}\n\n';
const codingPlanDefaultDataPlaneResponse = createCodingPlanDataPlaneResponse(null, {
  fallbackBody: CODING_PLAN_MODEL_SSE_BODY,
  title: { id: "coding-plan-e2e-title", text: '{"title":"Coding Plan E2E"}' },
});
const E2E_AUTH_PROVIDER_ID = "supabase";
const E2E_AUTH_TOKEN = "e2e-oauth-token";
const E2E_USER_PROFILE = {
  displayName: "PixCode E2E",
  id: "pixcode-e2e-user",
  username: "pixcode-e2e-user",
};
const GLM_HIGHSPEED_E2E_PROVIDER_ID = "e2e-glmhighspeed";
const GLM_HIGHSPEED_E2E_MODEL = "glm-5.1-highspeed";
const GLM_HIGHSPEED_E2E_BASE_URL = "https://api.example.com/api";
const GLM53_E2E_PROVIDER_ID = "e2e-glm53";
const GLM53_E2E_MODEL = "GLM-5.3";
const GLM53_E2E_BASE_URL = "https://api.example.com/api";
const STAGING_MODEL_E2E_PROVIDER_ID = "e2e-staging-model";
const STAGING_MODEL_E2E_MODEL = "glm-5.2";
const STAGING_MODEL_E2E_BASE_URL = "https://api.example.com/api";
const E2E_PROVIDER_PRESETS = {
  env: {
    apiKeyEnvNames: ["E2E_PROVIDER_API_KEY"],
    baseUrl: E2E_PROVIDER_UPSTREAM_BASE_URL,
    expectedHost: readUpstreamBaseUrlPart("host"),
    expectedProtocol: readUpstreamBaseUrlPart("protocol"),
    model: E2E_PROVIDER_MODEL,
    providerId: E2E_PROVIDER_ID,
    providerName: "Upstream E2E",
    thoughtLevel: "high",
  },
  glmhighspeed: {
    apiKeyEnvNames: ["GLM_HIGHSPEED_E2E_API_KEY", "E2E_PROVIDER_API_KEY"],
    baseUrl: GLM_HIGHSPEED_E2E_BASE_URL,
    expectedHost: "api.example.com",
    expectedProtocol: "https",
    model: GLM_HIGHSPEED_E2E_MODEL,
    providerId: GLM_HIGHSPEED_E2E_PROVIDER_ID,
    providerName: "GLM Highspeed E2E",
    thoughtLevel: "",
  },
  glm53: {
    apiKeyEnvNames: ["GLM53_E2E_API_KEY"],
    baseUrl: GLM53_E2E_BASE_URL,
    expectedHost: "api.example.com",
    expectedProtocol: "https",
    model: GLM53_E2E_MODEL,
    providerId: GLM53_E2E_PROVIDER_ID,
    providerName: "GLM-5.3 E2E",
    thoughtLevel: "",
  },
  stagingmodel: {
    apiKeyEnvNames: ["STAGING_MODEL_E2E_API_KEY"],
    baseUrl: STAGING_MODEL_E2E_BASE_URL,
    expectedHost: "api.example.com",
    expectedProtocol: "https",
    model: STAGING_MODEL_E2E_MODEL,
    providerId: STAGING_MODEL_E2E_PROVIDER_ID,
    providerName: "stagingModel",
    thoughtLevel: "",
  },
} as const;
type E2EProviderPresetName = keyof typeof E2E_PROVIDER_PRESETS;
const upstreamE2EContextWindowOverride = readPositiveIntegerEnv(
  "PIXCODE_E2E_UPSTREAM_CONTEXT_WINDOW",
);
const upstreamE2EMaxOutputTokensOverride = readPositiveIntegerEnv(
  "PIXCODE_E2E_UPSTREAM_MAX_OUTPUT_TOKENS",
);
const DESKTOP_PACKAGE_JSON = JSON.parse(
  readFileSync(resolve(DESKTOP_DIR, "package.json"), "utf-8"),
) as { devDependencies?: Record<string, string> };
const ELECTRON_VERSION = DESKTOP_PACKAGE_JSON.devDependencies?.electron ?? "";
let e2eChromedriverServer: Awaited<ReturnType<typeof startE2EChromedriverServer>> | undefined;
const PNPM_COMMAND = "pnpm";
const E2E_ELECTRON_APP_QUIT_TIMEOUT_MS =
  readPositiveIntegerEnv("PIXCODE_E2E_ELECTRON_APP_QUIT_TIMEOUT_MS") ?? 1000;
const E2E_ELECTRON_FORCE_KILL_GRACE_MS =
  readPositiveIntegerEnv("PIXCODE_E2E_ELECTRON_FORCE_KILL_GRACE_MS") ?? 3000;
const E2E_RENDERER_BRIDGE_PREFLIGHT_TIMEOUT_MS =
  readPositiveIntegerEnv("PIXCODE_E2E_RENDERER_BRIDGE_PREFLIGHT_TIMEOUT_MS") ?? 15000;
const E2E_RUNNER_FORCE_EXIT_TIMEOUT_MS =
  readPositiveIntegerEnv("PIXCODE_E2E_RUNNER_FORCE_EXIT_TIMEOUT_MS") ?? 5000;
const E2E_RUNNER_FINALIZATION_GUARD_TIMEOUT_MS =
  readPositiveIntegerEnv("PIXCODE_E2E_RUNNER_FINALIZATION_GUARD_TIMEOUT_MS") ?? 30000;
const E2E_FAILURE_ARTIFACT_COLLECTION_TIMEOUT_MS = Math.min(
  readPositiveIntegerEnv("PIXCODE_E2E_FAILURE_ARTIFACT_COLLECTION_TIMEOUT_MS") ?? 60_000,
  5 * 60_000,
);
const E2E_WEBDRIVER_REQUEST_LIMITS = resolveE2EWebDriverRequestLimits({
  retryCount: process.env.PIXCODE_E2E_WEBDRIVER_REQUEST_RETRY_COUNT,
  timeoutMs: process.env.PIXCODE_E2E_WEBDRIVER_REQUEST_TIMEOUT_MS,
});
const E2E_HOME_REMOVE_RETRY_DELAYS_MS = [200, 500, 1000, 2000, 3000, 5000, 8000];
const HOST_HOME_DIR = process.env.HOME?.trim();
const HOST_USERPROFILE_DIR = process.env.USERPROFILE?.trim();

interface E2ERendererBridgePreflightResult {
  bridgeMethods: Record<string, boolean>;
  candidateHandles: string[];
  currentHandle: string | null;
  documentReadyState: string | null;
  handle: string | null;
  handles: string[];
  hasSessionBridge: boolean;
  missingBridgeMethods: string[];
  missingStateMethods: string[];
  ok: boolean;
  reason: string;
  stateMethods: Record<string, boolean>;
  targets: E2EBrowserTargetInfo[];
  url: string | null;
}

const E2E_RENDERER_BRIDGE_REQUIRED_BRIDGE_METHODS = ["getState", "setState", "subscribe"];
// Reason for fix: V4 store has removed the old renderer-local queue/message/stop injection method; global preflight
// If you continue to require these methods, the healthy renderer will be misjudged as an infrastructure failure before the official V4 case is executed.
const E2E_RENDERER_BRIDGE_REQUIRED_STATE_METHODS = [
  "getWorkspaceState",
  "setSlashCommands",
  "setTaskRuntimeState",
  "upsertOptimisticTaskListItem",
];

const requestedE2ESpecs = readRequestedE2ESpecs();
const requestedE2EExcludeSpecs = readRequestedE2EExcludeSpecs();
const configuredModelRetryMaxRetries = process.env.PIXCODE_MODEL_RETRY_MAX_RETRIES;
const configuredE2EWorkerNetworkEnv = {
  httpProxy: process.env.PIXCODE_HTTP_PROXY,
  noProxy: process.env.PIXCODE_NO_PROXY,
};
const upstreamProviderSpecRequested = process.argv
  .concat(requestedE2ESpecs)
  .some((arg) => arg.includes("upstream-provider.test.ts"));
const manualReviewSpecRequested = process.argv
  .concat(requestedE2ESpecs)
  .some((arg) => arg.replaceAll("\\", "/").includes("/manual-review/"));
const manualReviewE2E =
  process.env.PIXCODE_E2E_MANUAL_REVIEW?.trim() === "1" || manualReviewSpecRequested;
if (manualReviewE2E) {
  process.env.PIXCODE_E2E_MANUAL_REVIEW = "1";
}
const manualReviewHoldMs = readPositiveIntegerEnv("PIXCODE_E2E_MANUAL_REVIEW_HOLD_MS") ?? 0;
const REQUESTED_UPSTREAM_HTTP_MODE_ENV = "PIXCODE_E2E_REQUESTED_UPSTREAM_HTTP_MODE";
const requestedUpstreamE2EHttpMode =
  process.env[REQUESTED_UPSTREAM_HTTP_MODE_ENV] !== undefined
    ? process.env[REQUESTED_UPSTREAM_HTTP_MODE_ENV]?.trim() || undefined
    : process.env.E2E_PROVIDER_HTTP_MODE?.trim() || undefined;
const requestedAskUserQuestionClockScale =
  process.env[ASK_USER_QUESTION_E2E_CLOCK_SCALE_ENV]?.trim() || undefined;
let upstreamE2EHttpMode = readUpstreamE2EHttpMode();
const e2eProviderPresetName = readE2EProviderPresetName();
const e2eProviderPreset = E2E_PROVIDER_PRESETS[e2eProviderPresetName];
const containerE2E = process.env.PIXCODE_E2E_CONTAINER === "1";
const configuredE2ESpecs =
  requestedE2ESpecs.length > 0
    ? requestedE2ESpecs
    : manualReviewE2E
      ? [MANUAL_REVIEW_SPEC_GLOB]
      : upstreamProviderSpecRequested
        ? [UPSTREAM_PROVIDER_SPEC]
        : ["./test/e2e/**/*.test.ts"];
// Verification before scheduling: workers share .e2e-home and account mock, and only support serial (see resolveE2EMaxInstances).
const e2eMaxInstances = resolveE2EMaxInstances(process.env);
const pluginNoGitGitHubArchiveE2E = configuredE2ESpecs.some((spec) =>
  spec.includes(PLUGIN_NO_GIT_GITHUB_ARCHIVE_SPEC),
);
const e2eReporter = createE2EReporter({
  repoRoot: REPO_ROOT,
  desktopDir: DESKTOP_DIR,
  requestedSpecs: requestedE2ESpecs,
  containerE2E,
});
const e2eRunnerFinalizationGuard = createE2ERunnerFinalizationGuard({
  onTimeout: forceFinalizeE2ERunnerFromGuard,
  timeoutMs: E2E_RUNNER_FINALIZATION_GUARD_TIMEOUT_MS,
});
const E2E_RUN_ID = process.env.PIXCODE_E2E_RUN_ID?.trim();
if (!E2E_RUN_ID) {
  throw new Error("[e2e] PIXCODE_E2E_RUN_ID missing after reporter initialization");
}
const E2E_RUN_CACHE_DIR = resolve(DESKTOP_DIR, ".e2e-cache", E2E_RUN_ID);
const E2E_APP_OUTPUT_DIR = resolve(E2E_RUN_CACHE_DIR, "app");
// When reusing builds (test pools, CI sub-shards), desktop products and CLI remain unchanged throughout the round: renderer and official plug-in cache templates are signed by content
// Only prepare it once and use it directly in subsequent batches (see test/e2e/helpers/e2e-shared-stage-cache.ts). On-site construction, source code evidence,
// For the official package and when PIXCODE_E2E_SHARED_STAGE=0, keep one copy each according to runId.
const E2E_SHARED_STAGE_DIR = resolve(DESKTOP_DIR, ".e2e-cache", "shared");
// Just look at the environment variables that must be the same for the launcher and worker processes: the worker must also calculate the same template path.
// There is no need for shouldReuseDesktopE2EBuild: it also depends on onPrepare before sending the mock port to the worker, and the two sides will be calculated differently.
const E2E_SHARED_STAGE =
  process.env.PIXCODE_E2E_SKIP_BUILD === "1" &&
  process.env.PIXCODE_E2E_SKIP_AGENT_BUILD === "1" &&
  process.env.PIXCODE_E2E_SOURCE_EVIDENCE !== "1" &&
  process.env.PIXCODE_E2E_SHARED_STAGE !== "0" &&
  !E2E_PACKAGED_APP_BINARY_PATH;
const E2E_SHARED_PLUGIN_CACHE_KEY = E2E_SHARED_STAGE ? fileSignature(PIXCODE_CLI_ENTRYPOINT) : null;
const E2E_OFFICIAL_PLUGIN_CACHE_TEMPLATE_HOME = E2E_SHARED_PLUGIN_CACHE_KEY
  ? resolve(E2E_SHARED_STAGE_DIR, "official-plugin-cache", E2E_SHARED_PLUGIN_CACHE_KEY)
  : resolve(E2E_RUN_CACHE_DIR, "official-plugin-cache-home");
const E2E_APP_ENTRY_POINT = resolve(E2E_APP_OUTPUT_DIR, "main/index.js");
const E2E_APP_RENDERER_ASSETS_DIR = resolve(E2E_APP_OUTPUT_DIR, "renderer/assets");
const E2E_REMOTE_ASSET_VERSION = String(
  (
    JSON.parse(readFileSync(resolve(REPO_ROOT, "package.json"), "utf-8")) as {
      version?: string;
    }
  ).version ?? "",
).trim();
const E2E_REMOTE_RELEASE_SOURCE_DIR = resolve(
  DESKTOP_DIR,
  "mock-cdn",
  "releases",
  E2E_REMOTE_ASSET_VERSION,
);
const E2E_REMOTE_RELEASE_OUTPUT_DIR = resolve(
  E2E_RUN_CACHE_DIR,
  "mock-cdn",
  "releases",
  E2E_REMOTE_ASSET_VERSION,
);
const E2E_CHROMIUM_USER_DATA_ROOT_DIR = resolve(E2E_RUN_CACHE_DIR, "chromium-profiles");
const containerChromeArgs = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--ozone-platform=x11",
  "--window-size=1440,1000",
];

process.env.HOME = E2E_HOME_DIR;
process.env.USERPROFILE = E2E_HOME_DIR;
process.env.PIXCODE_E2E_HOME_DIR = E2E_HOME_DIR;
process.env.PIXCODE_E2E_RUN_ID = E2E_RUN_ID;
process.env.PIXCODE_DATA_BASE_DIR = E2E_HOME_DIR;
process.env.PIXCODE_DESKTOP_APPLICATION_NAME = "PixCode E2E";
process.env.PIXCODE_DESKTOP_HOME_DIR = E2E_HOME_DIR;
process.env.PIXCODE_DESKTOP_USE_ELECTRON_DEFAULT_USER_DATA = "1";
// Reason for repair: The shell pulled up from the PixCode client contains the application's own environment (PIXCODE_ENV=production,
// PIXCODE_BASE_URL=https://pixcode.uthakkan.in). they will be onPrepare of agent Build, read and solidify into products,
// Let E2E hit the production domain and ignore the endpoint in settings. The fixture mock server cannot receive the request.
// The normalization of the desktop package is completed in ensure-e2e-desktop-build, which ensures that the WDIO side build link is consistent.
process.env.PIXCODE_ENV = "test";
delete process.env.PIXCODE_BASE_URL;
delete process.env.PIXCODE_RUNTIME_ENV;
// Bugfix: The renderer E2E store bridge can only be opened explicitly by the WDIO process to prevent the product test environment with PIXCODE_ENV=test from exposing the global variable store.
process.env.VITE_PIXCODE_E2E_STORE_BRIDGE = "1";
// Bugfix: e2e session is managed by Chromedriver debugging port; disable main process development state fixed 9229,
// Avoid a blank window and getting stuck in the session creation phase after conflicting with PixCode Dev that is already open on this machine.
process.env.PIXCODE_DISABLE_FIXED_REMOTE_DEBUGGING_PORT = "1";
// Reason for repair: Windows CI runner does not install Chrome, and the `channel: "chrome"` of the mobile Web use case fails to start;
// If it is not explicitly configured, it will fall back to the native Chrome/Edge. After the worker inherits this variable, each spec does not need to be processed separately.
if (process.platform === "win32" && !process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE?.trim()) {
  const mobileBrowserExecutable = resolveWindowsE2EMobileBrowserExecutable();
  if (mobileBrowserExecutable) {
    process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE = mobileBrowserExecutable;
  }
}

let upstreamCaptureProxy: E2ENetworkCaptureProxy | null = null;
let upstreamReplayServer: UpstreamReplayServer | null = null;
let codingPlanTeamMockServer: Server | null = null;
let offPeakTeamGateway: { port: number; origin: string; close(): Promise<void> } | null = null;
let codingPlanTeamMockBaseUrl = "";
let codingPlanDataPlaneProxy: E2ENetworkCaptureProxy | null = null;
let codingPlanUpgradeMockServer: CodingPlanUpgradeMockServer | null = null;
let modelContextBudgetConfigMockServer: ModelContextBudgetConfigMockServer | null = null;
let dynamicWorkflowConfigMockServer: DynamicWorkflowConfigMockServer | null = null;
let clientScenesMockServer: ClientScenesMockServer | null = null;
let stopOAuthCompletionRaceFixture: (() => Promise<void>) | null = null;
let stopTtftOtlpFixture: (() => Promise<void>) | null = null;
let stopWebRemoteControlAuthGateFixture: (() => Promise<void>) | null = null;
let stopAccessToken401Fixture: (() => Promise<void>) | null = null;
let stopVoiceInputFixture: (() => Promise<void>) | null = null;
let stopOfficialMcpAuthRoutingFixture: (() => Promise<void>) | null = null;
let stopMcpFailureGuidanceFixture: (() => Promise<void>) | null = null;
let pluginCdnZipFixtureServer: PluginCdnZipFixtureServer | null = null;
let upstreamE2EBaseUrl: string = e2eProviderPreset.baseUrl;
let e2eRunnerExitWatchdog: ReturnType<typeof setTimeout> | null = null;
let currentE2EElectronAppPid: number | null = null;
let prelaunchedElectronOwner: PrelaunchedElectronOwner | undefined;
async function disposeOwnedElectron() {
  const current = prelaunchedElectronOwner;
  prelaunchedElectronOwner = undefined;
  await current?.dispose();
}
let currentE2EWorkerSpecs: string[] = [];
let currentE2EBeforeSessionError: unknown = null;
let e2eFailureArtifacts: E2EFailureArtifactCollector | null = null;
let currentE2EWorkerSessionSpecs: string[] = [];
let currentE2EChromiumUserDataDir: string | null = null;
const e2eWorkerLifecycleStarts = new Map<string, { specs: string[]; startedAt: Date }>();

applyE2EProviderEnv();

async function measureE2ELifecyclePhase<T>(
  phase: E2ELifecyclePhase,
  context: { cid?: string; specs?: string[] },
  run: () => Promise<T> | T,
): Promise<T> {
  return await runMeasuredE2ELifecyclePhase(phase, context, e2eReporter.recordLifecycleEvent, run);
}

async function runE2EDiagnosticWithTimeout<T>(
  run: () => Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(), timeoutPromise]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function loadE2ELocalEnv() {
  for (const envFile of E2E_LOCAL_ENV_FILES) {
    if (!existsSync(envFile)) {
      continue;
    }

    const parsedEnv: Record<string, string> = {};
    const result = loadDotenv({
      path: envFile,
      processEnv: parsedEnv,
      quiet: true,
    });
    if (result.error) {
      throw new Error(`Failed to load e2e env file: ${envFile}`, {
        cause: result.error,
      });
    }
    for (const [key, value] of Object.entries(parsedEnv)) {
      if (!process.env[key]?.trim()) {
        process.env[key] = value;
      }
    }
  }
}

function readRequestedE2ESpecs() {
  const specs = new Set<string>();
  appendRequestedE2ESpecs(specs, process.env.PIXCODE_E2E_SPEC);

  for (let index = 0; index < process.argv.length; index += 1) {
    const arg = process.argv[index];
    if (!arg) {
      continue;
    }
    if (arg === "--spec") {
      appendRequestedE2ESpecs(specs, process.argv[index + 1]);
      index += 1;
      continue;
    }
    if (arg.startsWith("--spec=")) {
      appendRequestedE2ESpecs(specs, arg.slice("--spec=".length));
    }
  }

  return [...specs];
}

function readRequestedE2EExcludeSpecs() {
  const specs = new Set<string>();
  appendRequestedE2ESpecs(specs, process.env.PIXCODE_E2E_EXCLUDE_SPEC);

  for (let index = 0; index < process.argv.length; index += 1) {
    const arg = process.argv[index];
    if (!arg) {
      continue;
    }
    if (arg === "--exclude") {
      appendRequestedE2ESpecs(specs, process.argv[index + 1]);
      index += 1;
      continue;
    }
    if (arg.startsWith("--exclude=")) {
      appendRequestedE2ESpecs(specs, arg.slice("--exclude=".length));
    }
  }

  return [...specs];
}

function appendRequestedE2ESpecs(specs: Set<string>, value?: string) {
  if (!value?.trim()) {
    return;
  }

  // Reason for repair: WDIO will still load the configuration first under `pnpm test:e2e -- --spec <file>`;
  // If read-only PIXCODE_E2E_SPEC is configured, it will actually fall back to the full spec, and multiple workers will reset in turn.
  // .e2e-home will flush out the upstream flash selection.
  for (const spec of value.split(",")) {
    const trimmed = spec.trim();
    if (trimmed) {
      specs.add(trimmed);
    }
  }
}

function readConfiguredUpstreamReplayFixturePaths() {
  const configured = process.env.E2E_PROVIDER_REPLAY_FIXTURE_PATH?.trim();
  if (!configured) {
    return null;
  }

  return configured
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => resolve(REPO_ROOT, item));
}

async function resolveUpstreamReplayFixturePaths(specs: string[] = []) {
  const configured = readConfiguredUpstreamReplayFixturePaths();
  const mode = readUpstreamReplayFixtureMode();
  return resolveUpstreamReplayFixturePathsFromContract({
    caseFixtureDir: UPSTREAM_CONVERSATION_SESSION_REPLAY_FIXTURE_DIR,
    caseManifestDir: UPSTREAM_CONVERSATION_SESSION_CASE_MANIFEST_DIR,
    commonFixturePath: UPSTREAM_COMMON_REPLAY_FIXTURE_PATH,
    configuredFixturePaths: configured,
    legacyFixturePaths: LEGACY_UPSTREAM_REPLAY_FIXTURE_PATHS,
    mode,
    pluginFixturePaths:
      configured || mode === "strict-case-local"
        ? []
        : await resolvePluginReplayFixturePaths({
            fixtureRoot: UPSTREAM_REPLAY_FIXTURE_ROOT,
            specs,
          }),
    specs,
  });
}

function readUpstreamReplayFixtureMode(): UpstreamReplayFixtureMode {
  const mode = process.env.E2E_PROVIDER_REPLAY_FIXTURE_MODE?.trim() || "compatible";
  if (mode === "compatible" || mode === "strict-case-local") {
    return mode;
  }
  throw new Error(
    `Unsupported E2E_PROVIDER_REPLAY_FIXTURE_MODE=${mode}. Expected compatible or strict-case-local.`,
  );
}

function readPositiveIntegerEnv(name: string): number | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer, got: ${raw}`);
  }
  return Math.floor(parsed);
}

function readUpstreamBaseUrlPart(part: "host" | "protocol") {
  if (!E2E_PROVIDER_UPSTREAM_BASE_URL) return "";
  const url = new URL(E2E_PROVIDER_UPSTREAM_BASE_URL);
  return part === "host" ? url.host : url.protocol.replace(/:$/u, "");
}

function readE2EProviderPresetName(): E2EProviderPresetName {
  const configured =
    process.env.E2E_PROVIDER_PRESET?.trim() || process.env.LLM_E2E_PROVIDER_PRESET?.trim();
  if (!configured) {
    // Defaults to using the upstream provider configured by environment variables (E2E_PROVIDER_BASE_URL/API_KEY/MODEL);
    // Reason for repair: After rebase, it defaulted to GLM highspeed, which requested external upstream and the manual acceptance link was inconsistent.
    return "env";
  }
  if (
    configured === "env" ||
    configured === "glmhighspeed" ||
    configured === "glm53" ||
    configured === "stagingmodel"
  ) {
    return configured;
  }
  throw new Error(
    `Unsupported E2E_PROVIDER_PRESET=${configured}. ` +
      "Expected env, glmhighspeed, glm53, or stagingmodel.",
  );
}

function resolveActiveE2EProviderEnv(specs: string[] = configuredE2ESpecs) {
  return {
    providerId: e2eProviderPreset.providerId,
    providerName: e2eProviderPreset.providerName,
    model: e2eProviderPreset.model,
    thoughtLevel: readE2EThoughtLevel(),
  };
}

function applyE2EProviderEnv(specs: string[] = configuredE2ESpecs) {
  const providerEnv = resolveActiveE2EProviderEnv(specs);
  process.env.E2E_PROVIDER_PRESET = e2eProviderPresetName;
  process.env.E2E_PROVIDER_ID = providerEnv.providerId;
  process.env.E2E_PROVIDER_NAME = providerEnv.providerName;
  process.env.E2E_PROVIDER_MODEL = providerEnv.model;
  process.env.E2E_PROVIDER_ALTERNATE_PROVIDER_ID = E2E_PROVIDER_ALTERNATE_PROVIDER_ID;
  process.env.E2E_PROVIDER_ALTERNATE_PROVIDER_NAME = E2E_PROVIDER_ALTERNATE_PROVIDER_NAME;
  process.env.E2E_PROVIDER_ALTERNATE_MODEL = E2E_PROVIDER_SECONDARY_MODEL;
  process.env.E2E_PROVIDER_THOUGHT_LEVEL = providerEnv.thoughtLevel;
  // Reason for repair: runnerEnv only ensures that the WDIO spec process is visible, and the Electron/Host startup chain inherits
  // wdio config process environment. Request security capture and live-team selected production control plane only write runnerEnv
  // will allow the Agent to continue accessing the test domain; live-team's production JWT will trigger 401.
  Object.assign(
    process.env,
    getE2EProviderEndpointEnv(specs, e2eProviderPresetName, upstreamE2EHttpMode),
  );
}

function readE2EThoughtLevel() {
  for (const envName of ["E2E_PROVIDER_THOUGHT_LEVEL", "LLM_E2E_THOUGHT_LEVEL"]) {
    if (process.env[envName] !== undefined) {
      return process.env[envName]?.trim() ?? "";
    }
  }
  return e2eProviderPreset.thoughtLevel;
}

function readUpstreamE2EHttpMode() {
  const mode = resolveUpstreamE2EHttpMode({
    explicitReplayFixture: Boolean(process.env.E2E_PROVIDER_REPLAY_FIXTURE_PATH?.trim()),
    manualReview: manualReviewE2E,
    requestedMode: requestedUpstreamE2EHttpMode,
  });
  process.env.E2E_PROVIDER_HTTP_MODE = mode;
  return mode;
}

function applyUpstreamE2EHttpModeForWorker(specs: string[]) {
  upstreamE2EHttpMode = resolveUpstreamE2EHttpModeForWorker({
    caseLocalReplayFixtureAvailable: hasUpstreamCaseLocalReplayFixtureForWorker({
      caseFixtureDir: UPSTREAM_CONVERSATION_SESSION_REPLAY_FIXTURE_DIR,
      specs,
    }),
    explicitReplayFixture: Boolean(process.env.E2E_PROVIDER_REPLAY_FIXTURE_PATH?.trim()),
    requestedMode: requestedUpstreamE2EHttpMode,
    specs,
  });
  // Bug root cause: the global manual-review switch of combined run used to fix the official worker to
  // capture, case-local replay therefore directly connects to the real model and produces false failures. mode must be in every
  // Before Electron starts, it will be re-decided based on the worker's spec and fixture integrity.
  process.env.E2E_PROVIDER_HTTP_MODE = upstreamE2EHttpMode;
}

function applyAskUserQuestionClockScaleForWorker(specs: string[]) {
  const scale = resolveAskUserQuestionClockScaleForWorker({
    requestedScale: requestedAskUserQuestionClockScale,
    specs,
  });
  if (scale) {
    // Bug root cause: The five-minute deadline of the pending case depends on the test clock scaling; when running alone,
    // Manual injection, if all workers are not inherited, will fail directly before the product starts. Inject by spec and in
    // Next worker cleanup to avoid scaling leaking into normal AskUserQuestion behavior.
    process.env[ASK_USER_QUESTION_E2E_CLOCK_SCALE_ENV] = scale;
  } else {
    delete process.env[ASK_USER_QUESTION_E2E_CLOCK_SCALE_ENV];
  }
}

function prepareDesktopAppBuild() {
  if (E2E_PACKAGED_APP_BINARY_PATH) {
    if (!existsSync(E2E_PACKAGED_APP_BINARY_PATH)) {
      throw new Error(`[e2e] packaged app binary missing: ${E2E_PACKAGED_APP_BINARY_PATH}`);
    }
    console.log(`[e2e] using packaged app: ${E2E_PACKAGED_APP_BINARY_PATH}`);
    return;
  }
  // Bug root cause: Agent CLI on Windows can only be started through pixcode-runtime-host.exe, and the following
  // build:no-runtime-assets does not generate it, Windows CI reports runtime host missing / in all cases
  // slash directory is empty. Reuse builds (PIXCODE_E2E_SKIP_BUILD) must also be checked, products are not protected by out stamps.
  ensureWindowsRuntimeHost();
  // Bug reason: The lightweight build does not produce the pre-installed entry shim, and the Windows installation fails until the check is run.
  // Prepare before reuse judgment to avoid entering the case when the old out exists but the local native resources are missing.
  ensureWindowsPreinstalledEntryShim();
  // Reason for fix: WDIO configuration will be parsed by esbuild first, CI executable string must keep ASCII quotes.
  // The shard's mock port is allocated after the parent is built; when there is a web page mock, the compile-time origin must be rebuilt based on the current port.
  if (shouldReuseDesktopE2EBuild(process.env)) {
    console.log("[e2e] PIXCODE_E2E_SKIP_BUILD=1, skipping onPrepare build");
    assertDesktopE2EBuildReady("PIXCODE_E2E_SKIP_BUILD=1");
    return;
  }
  // Bugfix: Directly executing `wdio run` will bypass pretest:e2e in package.json; only check
  // If the out file exists, it will run to the old renderer again, which will appear as "repaired but e2e still has a white screen/no action".
  // Therefore, the WDIO entry is always built first to ensure that the test uses the desktop product corresponding to the current source code.
  runPnpmWorkspaceCommand(["--filter", "@pixcode/desktop", "build:no-runtime-assets"]);
  assertDesktopE2EBuildReady("onPrepare build");
}

// Non-Windows are skipped by the script --if-windows; --ensure reuses existing products according to the source code summary, and only calls CMake when it is missing or expired.
// The caller holds the E2E build lock, and the shard runner will not write to the same bundled-tools directory concurrently.
function ensureWindowsRuntimeHost() {
  execFileSync(
    process.execPath,
    [resolve(REPO_ROOT, "scripts/build-windows-runtime-host.mjs"), "--if-windows", "--ensure"],
    { cwd: REPO_ROOT, env: createPnpmChildEnv(), stdio: "inherit" },
  );
}

function ensureWindowsPreinstalledEntryShim() {
  if (process.platform !== "win32") return;
  const targetArch = (process.env.PIXCODE_TARGET_ARCH ?? process.arch).toLowerCase();
  // The shard parent process has prepared the cache; the child only verifies and obtains an independent copy, and cannot compile the shared product again.
  const mode = shouldReuseDesktopE2EBuild(process.env) ? "--check" : "--ensure";
  execFileSync(
    process.execPath,
    [
      resolve(REPO_ROOT, "packages/desktop/scripts/build-windows-preinstalled-entry-shim.mjs"),
      mode,
      "--stage-dir",
      resolve(E2E_RUN_CACHE_DIR, "bundled-tools", `win32-${targetArch}`, "preinstalled-entry-shim"),
    ],
    {
      cwd: REPO_ROOT,
      env: createPnpmChildEnv(),
      stdio: "inherit",
      timeout: PREINSTALLED_ENTRY_SHIM_PROCESS_TIMEOUT_MS,
      killSignal: "SIGKILL",
    },
  );
}

function runPnpmWorkspaceCommand(
  args: string[],
  options?: { timeoutMs?: number; env?: Record<string, string> },
) {
  execFileSync(PNPM_COMMAND, args, {
    cwd: REPO_ROOT,
    env: { ...createPnpmChildEnv(), ...options?.env },
    stdio: "inherit",
    // Bug root cause: prepare:remote-assets will download the node binary on CI and build multiple packages serially.
    // Once the download/build hangs without timeout, wdio onPrepare will occupy the dedicated runner until the job
    // Global timeout. Here we only provide a generous upper limit to prevent hang-up (about 10 minutes for the cold cache to be fully prepared), and do not participate in speed limiting;
    // The remaining call points (local builds) remain timeout-free.
    ...(options?.timeoutMs === undefined ? {} : { timeout: options.timeoutMs }),
    // Reason for fix: `pnpm` on Windows runner is provided by cmd shim, directly execFileSync("pnpm.cmd")
    // In some CI environments, spawnSync EINVAL will be reported, causing WDIO to continue to start Electron with missing/old products.
    shell: process.platform === "win32",
  });
}

function assertDesktopE2EBuildReady(context: string) {
  if (!existsSync(DESKTOP_BUILD_ENTRY_POINT)) {
    throw new Error(
      `[e2e] ${context}: desktop main entrypoint missing: ${DESKTOP_BUILD_ENTRY_POINT}`,
    );
  }

  if (!isRendererE2EStoreBridgeCompiled(E2E_RENDERER_ASSETS_DIR)) {
    throw new Error(`[e2e] ${context}: renderer build is missing VITE_PIXCODE_E2E_STORE_BRIDGE=1`);
  }
}

async function stageDesktopE2EAppOutput() {
  await rm(E2E_APP_OUTPUT_DIR, { force: true, recursive: true });
  // Reason for repair: pre-dev/tsup watch in development state will rebuild shared packages/desktop/out; if a long batch is used directly
  // Starting from out, after the running directory is cleared, subsequent loadFile will enter chrome-error://. After the build is complete
  // Copy immutable application artifacts by runId to completely isolate E2E from parallel development processes.
  // Use copy-on-write to reduce the preparation cost of multiple shards; you cannot use hard links to share inodes, otherwise type checking
  // Overwriting out/host in place will also destroy the started quarantine copy.
  if (E2E_SHARED_STAGE && process.platform === "win32") {
    // Windows does not have copy-on-write, and the entire copy out takes 11 seconds; the renderer (6650 files, 141MB) is read-only when running.
    // Share a copy according to the signature, and copy the main and other small directories as usual (the use case will write the startup file into main).
    const staged = await stageE2EAppOutputWithSharedRenderer({
      sourceDir: DESKTOP_BUILD_OUTPUT_DIR,
      destinationDir: E2E_APP_OUTPUT_DIR,
      cacheRoot: resolve(E2E_SHARED_STAGE_DIR, "renderer"),
    });
    console.log(
      `[e2e] renderer ${staged.reused ? "Reuse" : "New"}Share snapshot ${staged.renderer}`,
    );
  } else {
    await stageE2EAppOutput(DESKTOP_BUILD_OUTPUT_DIR, E2E_APP_OUTPUT_DIR);
  }
  if (!existsSync(E2E_APP_ENTRY_POINT)) {
    throw new Error(`[e2e] staged desktop main entrypoint missing: ${E2E_APP_ENTRY_POINT}`);
  }
  if (!isRendererE2EStoreBridgeCompiled(E2E_APP_RENDERER_ASSETS_DIR)) {
    throw new Error("[e2e] staged renderer is missing VITE_PIXCODE_E2E_STORE_BRIDGE=1");
  }
}

/**
 * Prepare and stage SSH remote release according to the spec scheduled in this round; skip it when not needed, and do not record the timing stage.
 * For specifications, see docs/testing/conversation-session-automatic-e2e-ci.md "SSH remote assets automatic preparation".
 */
async function prepareSshRemoteReleaseForRun(
  specs: string[],
  agentBundleBuiltThisRun: boolean,
): Promise<void> {
  if (
    !hasRequiredSshE2EEnvironment(process.env) &&
    !process.env.PIXCODE_E2E_SSH_HOST?.trim() &&
    !process.env.PIXCODE_E2E_SSH_A_HOST?.trim() &&
    !process.env.PIXCODE_E2E_SSH_B_HOST?.trim()
  ) {
    return;
  }
  // Bug root cause: In the past, as long as the runner was configured with SSH environment variables, it would be ready. SSH credentials for CI are project-level variables.
  // If you only change the MR of the ordinary spec (2026-11-17 job 1143279, none of the 6 specs uses SSH), the submission receipt will not match.
  // Rebuild the remote packages for all platforms and build one more round of agents. Instead, only look at the import relationship of the current round of scheduling spec;
  // It is determined that the missing use case is failed by the configuration entry of ssh-remote-p0.
  const requiredSpecs = await listSpecsRequiringRemoteRelease({
    desktopDir: DESKTOP_DIR,
    specFiles: resolveE2EScheduledSpecFiles({
      baseDir: DESKTOP_DIR,
      exclude: config.exclude ?? [],
      specs,
    }),
  });
  if (requiredSpecs.length === 0) {
    console.log("[e2e] no scheduled spec needs the SSH remote release; skipping remote assets");
    return;
  }
  console.log(
    `[e2e] ${requiredSpecs.length} scheduled spec(s) need the SSH remote release, e.g. ${requiredSpecs[0]}`,
  );
  // The same lock as the desktop build: mock-cdn/releases/<version> is the workspace shared directory, and parallel runners cannot rebuild at the same time.
  await measureE2ELifecyclePhase("prepare:remote-release", { specs: requiredSpecs }, () =>
    withE2EDesktopBuildLock({}, async () => {
      // Bug root cause: CI only build:remote:assets job produces mock-cdn/releases/<version>, and runs on universal
      // macos runner slot; conversation e2e On the dedicated runner, the mock-cdn workspace persistence directories are mutually exclusive
      // Similarly, after the version bump, the dedicated runner will inevitably lack the new version release, and directly fatal will turn each upgrade into
      // CI-only failed. Automatically run prepare:remote-assets (idempotent) when the directory is missing. If it is still missing after output,
      // fail-closed.
      // Bug root cause: prepare:remote-assets in packages/desktop has been deleted along with the legacy asset pipeline.
      // `pnpm --filter @pixcode/desktop prepare:remote-assets` will end with ERR_PNPM_RECURSIVE_RUN_NO_SCRIPT
      // Fails and makes all SSH E2E fatal in onPrepare phase; must call root package.json's
      // prepare:remote-assets (→ @pixcode/server-cli stage:remote-assets). runPnpmWorkspaceCommand
      // The cwd is fixed to REPO_ROOT, and the root script can be hit by directly passing the script name.
      // When the local Docker runner declares "Linux only", the helper changes the descriptor to determine the two Linux targets.
      // And just call `PIXCODE_ENV=test pnpm prepare:remote-assets:linux`; the behavior is unchanged when not declared.
      await ensureSshRemoteReleaseAssets({
        releaseDir: E2E_REMOTE_RELEASE_SOURCE_DIR,
        buildRevision: process.env.CI_COMMIT_SHA,
        scope: resolveSshRemoteReleaseScope(process.env),
        // Bug root cause: stage:remote-assets The first target will run build-desktop-agent-cli.mjs again.
        // The build script and environment of preparePixCodeAgentServer are exactly the same, and two rounds of agents can be built in one run.
        // Only when the agent is actually built in this round of onPrepare can the packager be reused (review CR-01 second round):
        // PIXCODE_E2E_SKIP_AGENT_BUILD=1 only checks entry exists, the bundle may be from an old build and must be rebuilt by the packager.
        agentBundleBuiltThisRun,
        prepareReleaseAssets: (request) =>
          runPnpmWorkspaceCommand([request.script, ...request.args], {
            // The upper limit of anti-hanging: the cold cache is fully prepared for about 10 minutes, and the 30 minutes are only used when it is "completely stuck".
            // Let onPrepare fail and exit, and the normal slow path will not be affected.
            timeoutMs: 30 * 60 * 1000,
            env: request.env,
          }),
      });
      // Bug root cause: dual-SSH case only configures A/B target; if only common host is recognized here, it will not be
      // The remote release built from the current source code is put into the runId isolation directory, and the remote end will continue to reuse the old version of the same version.
      // server bundle, and reject new fields such as enabledSource with the old protocol schema.
      await stageE2EAppOutput(E2E_REMOTE_RELEASE_SOURCE_DIR, E2E_REMOTE_RELEASE_OUTPUT_DIR);
    }),
  );
  // The worker's bottom-up check only recognizes the directory issued by onPrepare: runnerEnv is the only reliable channel passed to the worker.
  if (!config.runnerEnv) {
    throw new Error(
      "wdio config lacks runnerEnv, and the remote release directory cannot be transparently transmitted to workers",
    );
  }
  Object.assign(config.runnerEnv, { [REMOTE_RELEASE_DIR_ENV]: E2E_REMOTE_RELEASE_OUTPUT_DIR });
}

function isRendererE2EStoreBridgeCompiled(rendererAssetsDir: string) {
  if (!existsSync(rendererAssetsDir)) {
    return false;
  }

  return readdirSync(rendererAssetsDir, { withFileTypes: true }).some((entry) => {
    if (!entry.isFile() || !entry.name.endsWith(".js")) {
      return false;
    }

    const source = readFileSync(resolve(rendererAssetsDir, entry.name), "utf-8");
    return /["'\x60]?VITE_PIXCODE_E2E_STORE_BRIDGE["'\x60]?\s*:\s*["'\x60]1["'\x60]/u.test(source);
  });
}

function createPnpmChildEnv() {
  // Bugfix: WDIO will inject tsx loader through NODE_OPTIONS to load TypeScript config.
  // After pnpm 11 inherits this loader, it will mistakenly try to load .pnpmfile.mjs that does not exist in the warehouse root.
  // Causes onPrepare build error; child pnpm is only responsible for executing workspace script and does not need to inherit it.
  const { NODE_OPTIONS: _nodeOptions, ...env } = process.env;
  return {
    ...env,
    // Bugfix: WDIO will change HOME/USERPROFILE to .e2e-home to isolate application data;
    // But the sub-pnpm of onPrepare needs the corepack/nvm cache in the real user directory, otherwise
    // After CI cleans .e2e-home, it will not find pnpm.mjs managed by corepack.
    ...(HOST_HOME_DIR ? { HOME: HOST_HOME_DIR } : {}),
    ...(HOST_USERPROFILE_DIR ? { USERPROFILE: HOST_USERPROFILE_DIR } : {}),
    // Bugfix: agent build script will enter apps/pixcode-cli sub-workspace; pnpm 11
    // verify-deps-before-run triggers sub-workspace install, but when the workspace is run
    // Dependent on the root repository @pixcode/shared, the automatic install cannot be resolved, and the E2E build link must be closed.
    PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN: "false",
    // Reason for repair: E2E relies on renderer to expose the store bridge; only explicitly inject it in the WDIO build link.
    // Avoid normal production/test product builds from accidentally exposing mutable global stores.
    VITE_PIXCODE_E2E_STORE_BRIDGE: "1",
    PIXCODE_DESKTOP_AGENT_BUILD_MODE: env.PIXCODE_DESKTOP_AGENT_BUILD_MODE ?? "pnpm",
  };
}

/** Returns whether the agent bundle is actually built in this round; only the branch that checks the existence of the entry returns false (see prepareSshRemoteReleaseForRun). */
function preparePixCodeAgentServer(): boolean {
  if (E2E_PACKAGED_APP_BINARY_PATH) {
    // The real Preview package must use the package Agent, and the test runner is prohibited from injecting source code entries to cover up missing packaging.
    configurePixCodeAgentServerEnv();
    return false;
  }
  if (process.env.PIXCODE_E2E_SKIP_AGENT_BUILD === "1") {
    // Reason for repair: All Windows E2E fragments are built once by the parent runner agent; if the child WDIO is built again,
    // The same dist directory will be overwritten concurrently. Still verify entries when skipping to prevent old or missing products from starting silently.
    console.log("[e2e] PIXCODE_E2E_SKIP_AGENT_BUILD=1, skipping agent build");
    if (!existsSync(PIXCODE_CLI_ENTRYPOINT)) {
      throw new Error(`PixCode CLI entrypoint not found: ${PIXCODE_CLI_ENTRYPOINT}`);
    }
    configurePixCodeAgentServerEnv();
    return false;
  }

  // Bugfix: e2e is still looking for the old native pixcode-agent binary outside the warehouse, and calls the deleted one
  // `build:agent-exe`. Currently, the desktop side uses the app-server JS bundle of pixcode-cli.
  // Expose PixCode Protocol. The build script of the official development entrance is reused here, and then bundled resolver
  // Select a verified bundle that retains storage provisioning capabilities and official desktop launch contracts.
  execFileSync(process.execPath, [BUILD_DESKTOP_AGENT_SCRIPT], {
    cwd: REPO_ROOT,
    env: createPnpmChildEnv(),
    stdio: "inherit",
  });

  if (!existsSync(PIXCODE_CLI_ENTRYPOINT)) {
    throw new Error(`PixCode CLI entrypoint not found: ${PIXCODE_CLI_ENTRYPOINT}`);
  }

  configurePixCodeAgentServerEnv();
  return true;
}

function configurePixCodeAgentServerEnv() {
  // The database is prepared to only trust entries confirmed by the bundled resolver. E2E even fills in the current bundle with customization
  // command will also be rejected as unsupported_runtime; clear inherited overrides and reuse the official desktop parsing chain.
  delete process.env.PIXCODE_AGENT_SERVER_COMMAND;
  delete process.env.PIXCODE_AGENT_SERVER_ARGS_JSON;
  delete process.env.PIXCODE_AGENT_SERVER_CWD;
}

function assertUpstreamCaptureConfig() {
  if (!e2eProviderPreset.baseUrl) {
    throw new Error(
      `E2E_PROVIDER_HTTP_MODE=capture with ${e2eProviderPresetName} requires E2E_PROVIDER_BASE_URL.`,
    );
  }
  const apiKey = readE2EProviderApiKey();
  if (apiKey && apiKey !== "xxx") {
    return;
  }

  // Reason for fix: The default e2e has been cut into fixture replay; only explicit capture will access the real
  // upstream. When collecting fixtures, the real key must be verified in advance to avoid solidifying failed responses into the warehouse.
  throw new Error(
    `E2E_PROVIDER_HTTP_MODE=capture with ${e2eProviderPresetName} requires one of: ${e2eProviderPreset.apiKeyEnvNames.join(", ")}.`,
  );
}

function readE2EProviderApiKey() {
  for (const envName of e2eProviderPreset.apiKeyEnvNames) {
    const value = process.env[envName]?.trim();
    if (value) {
      return value;
    }
  }
  return "";
}

function ensureUpstreamReplayConfig() {
  process.env.E2E_PROVIDER_API_KEY = E2E_PROVIDER_REPLAY_API_KEY;
}

async function startUpstreamE2EHttp(specs: string[] = []) {
  await stopUpstreamE2EHttp();
  if (
    upstreamE2EHttpMode === "capture" ||
    specs.some((spec) => spec.includes("conversation-session-toolsearch"))
  ) {
    applyE2EWorkerReplayProxyEnv(process.env, [], "", configuredE2EWorkerNetworkEnv);
    await startUpstreamCaptureProxy(specs);
    return;
  }

  ensureUpstreamReplayConfig();
  upstreamReplayServer = await startUpstreamReplayServer({
    artifactPath: UPSTREAM_CAPTURE_ARTIFACT_PATH,
    fixtureVariables: createE2EReplayFixtureVariables(E2E_HOME_DIR),
    fixturePaths: await resolveUpstreamReplayFixturePaths(specs),
  });
  upstreamE2EBaseUrl = upstreamReplayServer.baseUrl;
  process.env.E2E_PROVIDER_CAPTURE_MODE = "replay";
  process.env.E2E_PROVIDER_CAPTURE_PATH = upstreamReplayServer.artifactPath;
  process.env.E2E_PROVIDER_CAPTURE_PROXY_URL = upstreamReplayServer.baseUrl;
  process.env.E2E_PROVIDER_EXPECTED_HOST = `${upstreamReplayServer.host}:${upstreamReplayServer.port}`;
  process.env.E2E_PROVIDER_EXPECTED_PROTOCOL = "http";
  process.env.E2E_PROVIDER_RUNTIME_BASE_URL = upstreamReplayServer.baseUrl;
  process.env.NO_PROXY = DEFAULT_E2E_NETWORK_CAPTURE_NO_PROXY;
  process.env.no_proxy = DEFAULT_E2E_NETWORK_CAPTURE_NO_PROXY;
  applyE2EWorkerReplayProxyEnv(
    process.env,
    specs,
    upstreamReplayServer.baseUrl,
    configuredE2EWorkerNetworkEnv,
  );
  writeUpstreamE2ERuntimeFile("replay", upstreamReplayServer.baseUrl);
}

function shouldUseCodingPlanTeamMock(specs: string[] = []) {
  return shouldPrepareCodingPlanTeamMock(specs);
}

async function startCodingPlanTeamMockIfNeeded(specs: string[] = []) {
  if (!shouldUseCodingPlanTeamMock(specs)) {
    await stopCodingPlanTeamMock();
    return;
  }

  const preparedBaseUrl = process.env[CODING_PLAN_TEAM_MOCK_BASE_URL_ENV]?.trim();
  if (!codingPlanTeamMockServer && preparedBaseUrl) {
    // Bugfix: must be explored before adoption. If the launcher inherits the remaining dead URL from the shell or gets it from the worker
    // runnerEnv points to the exited launcher server. Silent adoption will cause the control plane and data plane to lose contact at the same time.
    if (await isCodingPlanTeamMockAlive(preparedBaseUrl)) {
      codingPlanTeamMockBaseUrl = preparedBaseUrl;
      applyCodingPlanTeamMockEnv(process.env, preparedBaseUrl);
      applyBusinessTeamMockEnv(process.env, preparedBaseUrl, specs);
      return;
    }
    delete process.env[CODING_PLAN_TEAM_MOCK_BASE_URL_ENV];
  }
  if (codingPlanTeamMockServer) {
    applyCodingPlanTeamMockEnv(process.env, codingPlanTeamMockBaseUrl);
    applyBusinessTeamMockEnv(process.env, codingPlanTeamMockBaseUrl, specs);
    return;
  }
  if (process.env.WDIO_WORKER_ID !== undefined) {
    // Fail fast: The newly created server in the worker is only reachable by the test code, and Electron/Host will still point to
    // The address assigned by launcher in onPrepare (see onPrepare comment). Go here to explain runnerEnv
    // Without a surviving mock address, silent downgrade will only make waitForMockRequest timeouts more difficult to troubleshoot.
    throw new Error(
      "coding plan reset mock not prepared in onPrepare (runnerEnv lacks live PIXCODE_E2E_CODING_PLAN_MOCK_URL)",
    );
  }

  let caseMode:
    | "default"
    | typeof SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE
    | "model-provider-plan-surface" = "default";
  let subagentOAuthTokenIssued = false;
  let modelProviderCatalogMode: "full" | "partial" | "unavailable" = "full";
  // Project Token network disconnection recovery (PTN): short-lived PAT requires model requests to be re-issued; disconnect directly when the network is disconnected,
  // Host fetch gets a transmission failure without HTTP response (project_token_network_error), which is similar to the real network disconnection.
  let projectTokenLifetimeSeconds = 600;
  let projectTokenNetworkDown = false;
  let projectTokenIssueAttempts = 0;
  let projectTokenDroppedAttempts = 0;
  let projectTokenLatestExpiresAtMs = 0;
  // Public configuration (such as draft model migration rules) added by use cases via /__e2e/coding-plan/client-configs;
  // case-mode Cleared when reset and not retained across use cases.
  let extraClientConfigs: Record<string, unknown> = {};
  let presentation: EntitlementPresentation | undefined;
  let scenario: "personalOnly" | "teamOnly" | "both" = "both";
  // The specs received by the launcher may be globs, and the expanded files must be viewed.
  // Bugfix (mac conversation job, 2026-11-16): PIXCODE_E2E_SPEC is always a directory glob, and it is always false when judged by file name.
  // The gateway can only be held by the launcher (the worker cannot survive after exiting), so the entire expanded batch of files determines whether to start it;
  // Whether to deliver Team idle grayscale to the current worker is set by case-mode per worker (offPeakTeamConfig).
  if (
    isOffPeakTeamPlanSpec(
      resolveE2EScheduledSpecFiles({ baseDir: DESKTOP_DIR, exclude: [], specs: [...specs] }),
    )
  ) {
    // Generic product mocks are replaced with personal fake credentials, making it impossible to authenticate Team. Only replaces the HTTP server in the test process.
    const { startOffPeakMockGateway, createServiceLogger } = await import("@pixcode/services/node");
    offPeakTeamGateway = await startOffPeakMockGateway(
      {
        logger: createServiceLogger("e2e-offpeak-team", { isDebugEnabled: false }),
        resolveUpstream: async () => {
          throw new Error("Team E2E does not allow access to real upstream");
        },
      },
      {
        port: 0,
        readyDelayMs: 0,
        readyTtlMs: 600000,
        activeMs: 600000,
        scenario: "foreground-subagents",
      },
    );
    process.env.PIXCODE_OFFPEAK_MOCK_PORT = String(offPeakTeamGateway.port);
  }
  // Start Plan independent case requires billing/balance to return Start Plan benefits and models from the first start;
  // Set by each worker by case-mode before starting Electron, see configureCodingPlanTeamMockForSpecs.
  let providerResponsive = false;
  // Bugfix (Review CR-01): Grayscale originally took launcher’s rectification judgment, and the same batch of non-Team use cases will also receive it.
  // offPeak.enable_offpeak_task=true, single run and batch run configurations are different. Instead, each worker is reset via case-mode.
  let offPeakTeamConfig = false;
  let faultMode:
    | "none"
    | "optionalActivity"
    | "quotaBusinessFailure"
    | "quotaFailure"
    | "startBalance"
    | "startBalanceFailure"
    | "unavailableTeam"
    | "expiredTeam"
    | "twoTeams" = "none";
  let resetScenario:
    | "none"
    | "emptyThenGrant"
    | "existingMultiple"
    | "fiveHourUse"
    | "multiFiveHourUse"
    | "multiFiveHourUseLagging"
    | "urgentOpportunity"
    | "weekToggle" = "none";
  let resetScenarioStartedAt = Date.now();
  let resetOpportunityGranted = false;
  let resetUseAccepted = false;
  let resetUseConfirmed = false;
  // Bugfix: used_at must be latched at confirmation time. If /status returns a new Date.now() every time,
  // The client will treat each round of polling as a new completion, repeat history/read, entitlement force refresh or even replay the animation.
  let resetUsedAt: number | null = null;
  // multiFiveHourUse (QR-E2E-14): FIVE_HOUR holds 2 opportunities, /use immediately cancels the earliest one (no confirm
  // step). Counting by idempotency_key is idempotent, consistent with the real server: the client will not cancel another old key if it repeatedly sends it.
  const resetMultiUsedKeys = new Set<string>();
  let resetMultiUnread = false;
  // multiFiveHourUseLagging (QR-E2E-15): Based on multiFiveHourUse, /use write-off results are delayed
  // RESET_USE_VISIBLE_LAG_MS is only visible in /status; /status in the window returns the snapshot before write-off (the last used_at).
  const RESET_USE_VISIBLE_LAG_MS = 600;
  // weekToggle (QR-E2E-16): 1 each of FIVE_HOUR and WEEK; whether WEEK is visible in /status is determined by the test
  // /__e2e/coding-plan/reset-week-available switch, the simulated weekly opportunity will be written off elsewhere and then reissued.
  let resetWeekAvailable = true;
  let resetMultiLag: {
    usedAt: number | null;
    usedCount: number;
    unread: boolean;
    visibleAt: number;
  } | null = null;
  const requests: Array<{
    body?: unknown;
    headers: Record<string, string | string[] | undefined>;
    method: string;
    path: string;
    query: Record<string, string>;
  }> = [];
  const shareMockRoute = await createConversationShareMockRoute();
  codingPlanTeamMockServer = createServer(async (request, response) => {
    if (await shareMockRoute(request, response)) return;
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (offPeakTeamGateway && url.pathname.startsWith("/api/v1/off-peak/")) {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const headers = Object.fromEntries(
        Object.entries(request.headers).flatMap(([key, value]) =>
          typeof value === "string" && !["host", "connection", "content-length"].includes(key)
            ? [[key, value]]
            : [],
        ),
      );
      const upstream = await fetch(new URL(request.url!, offPeakTeamGateway.origin), {
        method: request.method,
        headers,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/case-mode" && request.method === "POST") {
      presentation = undefined;
      const body = await readRequestJson<{
        mode?: typeof caseMode;
        offPeakTeam?: boolean;
        providerResponsive?: boolean;
        projectTokenLifetimeSeconds?: unknown;
      }>(request);
      caseMode =
        body.mode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE
          ? SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE
          : body.mode === "model-provider-plan-surface"
            ? "model-provider-plan-surface"
            : "default";
      subagentOAuthTokenIssued = false;
      // Bugfix (mac conversation job, 2026-11-16): Originally, it was only judged by the launcher's specs in onPrepare.
      // When glob is running, it is always false, and the recommendation pop-up window does not appear; the value changed by the scenario in the use case will also be leaked to subsequent workers.
      providerResponsive = body.providerResponsive === true;
      offPeakTeamConfig = body.offPeakTeam === true;
      modelProviderCatalogMode = "full";
      extraClientConfigs = {};
      scenario =
        caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE ? "personalOnly" : "both";
      faultMode = "none";
      projectTokenLifetimeSeconds =
        typeof body.projectTokenLifetimeSeconds === "number" && body.projectTokenLifetimeSeconds > 0
          ? body.projectTokenLifetimeSeconds
          : 600;
      projectTokenNetworkDown = false;
      projectTokenIssueAttempts = 0;
      projectTokenDroppedAttempts = 0;
      projectTokenLatestExpiresAtMs = 0;
      resetScenario = "none";
      resetScenarioStartedAt = Date.now();
      resetOpportunityGranted = false;
      resetUseAccepted = false;
      resetUseConfirmed = false;
      resetUsedAt = null;
      resetMultiUsedKeys.clear();
      resetMultiUnread = false;
      resetMultiLag = null;
      requests.length = 0;
      writeJson(response, { mode: caseMode, ok: true });
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/client-configs" && request.method === "POST") {
      const body = await readRequestJson<{ configs?: unknown }>(request);
      if (!body.configs || typeof body.configs !== "object" || Array.isArray(body.configs)) {
        writeJson(response, { code: 400, msg: "configs must be an object" }, 400);
        return;
      }
      extraClientConfigs = body.configs as Record<string, unknown>;
      writeJson(response, { ok: true });
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/project-token") {
      if (request.method === "POST") {
        const body = await readRequestJson<{ lifetimeSeconds?: unknown; networkDown?: unknown }>(
          request,
        );
        if (typeof body.lifetimeSeconds === "number" && body.lifetimeSeconds > 0)
          projectTokenLifetimeSeconds = body.lifetimeSeconds;
        if (typeof body.networkDown === "boolean") projectTokenNetworkDown = body.networkDown;
      }
      writeJson(response, {
        ok: true,
        lifetimeSeconds: projectTokenLifetimeSeconds,
        networkDown: projectTokenNetworkDown,
        issueAttempts: projectTokenIssueAttempts,
        droppedAttempts: projectTokenDroppedAttempts,
        latestExpiresAtMs: projectTokenLatestExpiresAtMs,
      });
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/team-health" && request.method === "GET") {
      writeJson(response, { ok: true, mock: "team" });
      return;
    }

    if (url.pathname === "/__e2e/coding-plan/catalog-mode" && request.method === "POST") {
      const body = await readRequestJson<{ mode?: string }>(request);
      if (body.mode !== "full" && body.mode !== "partial" && body.mode !== "unavailable") {
        writeJson(response, { code: 400, msg: "invalid catalog mode" }, 400);
        return;
      }
      modelProviderCatalogMode = body.mode;
      writeJson(response, { mode: modelProviderCatalogMode, ok: true });
      return;
    }

    if (url.pathname === "/__e2e/coding-plan/scenario" && request.method === "POST") {
      const body = await readRequestJson<{
        scenario?: typeof scenario;
        faultMode?: typeof faultMode;
        providerResponsive?: boolean;
        presentation?: EntitlementPresentation;
      }>(request);
      providerResponsive = body.providerResponsive === true;
      presentation = body.presentation;
      if (
        body.scenario === "personalOnly" ||
        body.scenario === "teamOnly" ||
        body.scenario === "both"
      ) {
        scenario = body.scenario;
      }
      faultMode =
        body.faultMode === "optionalActivity" ||
        body.faultMode === "quotaBusinessFailure" ||
        body.faultMode === "quotaFailure" ||
        body.faultMode === "startBalance" ||
        body.faultMode === "unavailableTeam" ||
        body.faultMode === "expiredTeam" ||
        body.faultMode === "twoTeams" ||
        body.faultMode === "startBalanceFailure"
          ? body.faultMode
          : "none";
      requests.length = 0;
      writeJson(response, { faultMode, ok: true, scenario });
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/reset-scenario" && request.method === "POST") {
      const body = await readRequestJson<{
        resetScenario?: typeof resetScenario;
      }>(request);
      resetScenario =
        body.resetScenario === "emptyThenGrant" ||
        body.resetScenario === "existingMultiple" ||
        body.resetScenario === "fiveHourUse" ||
        body.resetScenario === "multiFiveHourUse" ||
        body.resetScenario === "multiFiveHourUseLagging" ||
        body.resetScenario === "urgentOpportunity" ||
        body.resetScenario === "weekToggle"
          ? body.resetScenario
          : "none";
      resetOpportunityGranted = false;
      resetScenarioStartedAt = Date.now();
      resetUseAccepted = false;
      resetUseConfirmed = false;
      resetUsedAt = null;
      resetMultiUsedKeys.clear();
      resetMultiUnread = false;
      resetMultiLag = null;
      resetWeekAvailable = true;
      requests.length = 0;
      writeJson(response, { ok: true, resetScenario });
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/reset-week-available" && request.method === "POST") {
      const body = await readRequestJson<{ available?: unknown }>(request);
      resetWeekAvailable = body.available === true;
      writeJson(response, { ok: true, available: resetWeekAvailable });
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/reset-confirm-use" && request.method === "POST") {
      resetUseConfirmed = true;
      resetUsedAt ??= Date.now();
      writeJson(response, { ok: true });
      return;
    }
    if (url.pathname === "/__e2e/coding-plan/requests") {
      writeJson(response, { ok: true, requests });
      return;
    }

    const isResetMutation =
      request.method === "POST" &&
      (url.pathname.endsWith("/coding-plan/reset/opportunity") ||
        url.pathname.endsWith("/coding-plan/reset/use"));
    const requestBody = isResetMutation ? await readRequestJson<unknown>(request) : undefined;
    requests.push({
      ...(requestBody === undefined ? {} : { body: requestBody }),
      headers: {
        // reset Dual JWT contract for four interfaces (Authorization=pixcode JWT / X-Account-Authorization=MaaS JWT)
        // Asserted by use cases and must be documented together.
        authorization: request.headers.authorization,
        "account-organization": request.headers["account-organization"],
        "account-project": request.headers["account-project"],
        "x-account-authorization": request.headers["x-account-authorization"],
      },
      method: request.method ?? "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
    });

    if (
      request.method === "GET" &&
      url.pathname === "/api/v1/oauth/profile" &&
      request.headers.authorization === `Bearer ${CN_UNLINKED_E2E_PIXCODE_JWT}`
    ) {
      // The new account has no associated plan account: profile returns the body successfully, but there is no associated block.
      writeJson(response, buildCnUnlinkedProfileResponse());
      return;
    }

    if (presentation) {
      const fixture = presentationResponse(url.pathname, presentation);
      if (fixture) {
        writeJson(response, fixture);
        return;
      }
    }

    if (
      caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE &&
      request.method === "POST" &&
      url.pathname === "/api/v1/oauth/cli/init"
    ) {
      writeJson(response, {
        code: 0,
        data: {
          authorize_url: `https://pixcode.uthakkan.in/account?state=${SUBAGENT_CODING_PLAN_OAUTH_STATE}`,
          expires_at: Math.floor(Date.now() / 1000) + 300,
          flow_id: SUBAGENT_CODING_PLAN_OAUTH_FLOW_ID,
          poll_interval_sec: 30,
        },
        msg: "",
      });
      return;
    }

    if (caseMode === "model-provider-plan-surface" && request.method === "GET") {
      if (url.pathname === "/api/v2/releases/latest") {
        writeJson(response, {
          config_version: "e2e-model-provider-catalog-v1",
          version: "3.8.1-e2e",
        });
        return;
      }
      if (url.pathname === "/api/v1/client/configs") {
        if (modelProviderCatalogMode === "unavailable") {
          writeJson(
            response,
            { code: 503, data: null, msg: "catalog temporarily unavailable" },
            503,
          );
          return;
        }
        // Reason: The model directory and the team package directory are two facts; the lack of package static directory will make Composer
        // Hide the subscribed team, but Automation's original Registry menu remains visible.
        const catalogPayload = {
          ...MODEL_PROVIDER_CATALOG_PAYLOAD,
          data: {
            ...MODEL_PROVIDER_CATALOG_PAYLOAD.data,
            configs: {
              ...requestSecurityClientConfig(),
              codingPlanStaticTeamProducts: {
                "account:pixcode-individual-coding-plan": [
                  {
                    productId: "product-team-a",
                    productName: "Team",
                    tier: "PRO",
                    subscribeMode: "CONTINUOUS",
                    subscribePeriod: "MONTHLY",
                    purchaseMethodName: "Monthly",
                    priceCurrency: "CNY",
                    payAmount: 598,
                  },
                ],
              },
            },
          },
        };
        if (modelProviderCatalogMode === "partial") {
          writeJson(response, {
            ...catalogPayload,
            data: {
              ...catalogPayload.data,
              builtinModels: catalogPayload.data.builtinModels.slice(0, 1),
              builtinProviders: catalogPayload.data.builtinProviders.slice(0, 1),
            },
          });
          return;
        }
        writeJson(response, catalogPayload);
        return;
      }
    }

    if (
      caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE &&
      request.method === "GET" &&
      url.pathname === `/api/v1/oauth/cli/poll/${SUBAGENT_CODING_PLAN_OAUTH_FLOW_ID}`
    ) {
      writeJson(response, {
        code: 0,
        data: { status: "pending" },
        msg: "",
      });
      return;
    }

    if (
      caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE &&
      request.method === "POST" &&
      url.pathname === "/api/v1/oauth/token"
    ) {
      subagentOAuthTokenIssued = true;
      writeJson(response, {
        code: 0,
        data: {
          token: "e2e-subagent-login-pixcode-jwt",
          supabase: {
            access_token: "e2e-subagent-login-pixcode-token",
            refresh_token: "e2e-subagent-login-pixcode-refresh-token",
          },
        },
        msg: "",
      });
      return;
    }

    if (
      caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE &&
      request.method === "GET" &&
      url.pathname === "/api/v2/releases/latest"
    ) {
      writeJson(response, {
        config_version: resolveSubagentLoginCatalogConfigVersion(subagentOAuthTokenIssued),
        version: "3.8.1-e2e",
      });
      return;
    }

    if (
      caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE &&
      request.method === "GET" &&
      url.pathname === "/api/v1/client/configs"
    ) {
      writeJson(
        response,
        resolveSubagentLoginCatalogPayload({
          configVersion: url.searchParams.get("config_version"),
          oauthTokenIssued: subagentOAuthTokenIssued,
        }),
      );
      return;
    }

    if (
      faultMode === "startBalanceFailure" &&
      url.pathname === "/api/v1/pixcode-plan/billing/balance"
    ) {
      writeJson(response, { code: 429, msg: "Too many requests" }, 429);
      return;
    }

    if (
      providerResponsive &&
      request.method === "GET" &&
      url.pathname === "/api/v1/pixcode-plan/billing/balance"
    ) {
      writeJson(
        response,
        // Recommendations rely on the true amount of the target model; consistent with the current model used by SIP.
        // GLM-5-Turbo has been retired, Start balance is fixed to return to GLM-5.3, and the model will no longer be switched according to the specs of this round.
        buildProviderResponsiveStartBalance("GLM-5.3"),
      );
      return;
    }

    if (
      caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE &&
      request.method === "GET" &&
      url.pathname === "/api/v1/pixcode-plan/billing/balance"
    ) {
      writeJson(response, {
        code: 0,
        data: { balances: [], plans: [] },
        msg: "",
        success: true,
      });
      return;
    }

    if (
      caseMode === "model-provider-plan-surface" &&
      request.method === "GET" &&
      url.pathname === "/api/v1/pixcode-plan/billing/balance"
    ) {
      // Planning cross-use cases requires a confirmed Start Plan benefit; ordinary Coding Plan use cases still require
      // Determine your own subscription interface and do not leak Start rights to other specs.
      // Only plan meta-information and no model quota will not form an executable Start candidate.
      writeJson(response, buildProviderResponsiveStartBalance("GLM-5.2"));
      return;
    }

    if (url.pathname === "/api/v1/coding-plan/reset/status") {
      if (resetScenario === "multiFiveHourUse" || resetScenario === "multiFiveHourUseLagging") {
        const lag =
          resetMultiLag !== null && Date.now() < resetMultiLag.visibleAt ? resetMultiLag : null;
        const usedCount = lag ? lag.usedCount : resetMultiUsedKeys.size;
        const usedAt = lag ? lag.usedAt : resetUsedAt;
        writeJson(response, {
          code: 0,
          data: {
            available_five_hour_resets: [
              { expire_at: resetScenarioStartedAt + 3_600_000 },
              { expire_at: resetScenarioStartedAt + 7_200_000 },
            ].slice(usedCount),
            available_week_resets: [{ expire_at: resetScenarioStartedAt + 86_400_000 }],
            latest_five_hour_reset_history:
              usedCount > 0 && usedAt !== null ? { used_at: usedAt } : null,
            latest_week_reset_history: null,
            has_unread_history: lag ? lag.unread : resetMultiUnread,
          },
        });
        return;
      }
      const useConfirmed = resetUseAccepted && resetUseConfirmed;
      const hasGrantedOpportunity = resetScenario !== "emptyThenGrant" || resetOpportunityGranted;
      const availableFiveHourResets =
        resetScenario === "none" || !hasGrantedOpportunity || useConfirmed
          ? []
          : resetScenario === "existingMultiple"
            ? [
                { expire_at: resetScenarioStartedAt + 3_600_000 },
                { expire_at: resetScenarioStartedAt + 7_200_000 },
              ]
            : resetScenario === "urgentOpportunity"
              ? // E2E mock must remain urgent after the Electron restart/build barrier;
                // anchoring to scenario setup made the opportunity expire before the
                // renderer finished its first status poll on slower Air runs.
                [{ expire_at: Date.now() + 120_000 }]
              : [{ expire_at: resetScenarioStartedAt + 3_600_000 }];
      const availableWeekResets =
        resetScenario === "existingMultiple" ||
        resetScenario === "fiveHourUse" ||
        (resetScenario === "weekToggle" && resetWeekAvailable)
          ? [{ expire_at: resetScenarioStartedAt + 86_400_000 }]
          : [];
      writeJson(response, {
        code: 0,
        data: {
          available_five_hour_resets: availableFiveHourResets,
          available_week_resets: availableWeekResets,
          latest_five_hour_reset_history:
            useConfirmed && resetUsedAt !== null ? { used_at: resetUsedAt } : null,
          latest_week_reset_history: null,
          has_unread_history: useConfirmed,
        },
      });
      return;
    }

    if (url.pathname === "/api/v1/coding-plan/reset/opportunity") {
      const granted = resetScenario === "emptyThenGrant" || resetScenario === "existingMultiple";
      resetOpportunityGranted ||= granted;
      writeJson(response, {
        code: granted ? 0 : 3301,
        data: granted ? { granted: true } : { granted: false, next_try_at: Date.now() + 60_000 },
      });
      return;
    }

    if (url.pathname === "/api/v1/coding-plan/reset/use") {
      if (resetScenario === "multiFiveHourUse" || resetScenario === "multiFiveHourUseLagging") {
        const idempotencyKey = (requestBody as { idempotency_key?: unknown } | null | undefined)
          ?.idempotency_key;
        if (
          typeof idempotencyKey === "string" &&
          idempotencyKey &&
          !resetMultiUsedKeys.has(idempotencyKey)
        ) {
          if (resetScenario === "multiFiveHourUseLagging") {
            resetMultiLag = {
              usedAt: resetUsedAt,
              usedCount: resetMultiUsedKeys.size,
              unread: resetMultiUnread,
              visibleAt: Date.now() + RESET_USE_VISIBLE_LAG_MS,
            };
          }
          resetMultiUsedKeys.add(idempotencyKey);
          // used_at is strictly incremental: the client recognizes "done again" as used_at changes.
          resetUsedAt = Math.max(Date.now(), (resetUsedAt ?? 0) + 1);
          resetMultiUnread = true;
        }
        writeJson(response, { code: 0, data: { used: true } });
        return;
      }
      resetUseAccepted = true;
      resetUseConfirmed = false;
      writeJson(response, { code: 0, data: { used: true } });
      return;
    }

    if (url.pathname === "/api/v1/coding-plan/reset/history/read") {
      resetMultiUnread = false;
      writeJson(response, { code: 0, data: null });
      return;
    }

    // Composer switching will refresh Built-in; the default download address retains the directory planted in this round and cannot return 404.
    if (url.pathname === "/api/v1/client/configs") {
      writeJson(response, {
        code: 0,
        success: true,
        data: {
          configs: {
            ...requestSecurityClientConfig(),
            ...(offPeakTeamConfig ? { offPeak: { enable_offpeak_task: true } } : {}),
            ...extraClientConfigs,
          },
        },
      });
      return;
    }
    if (url.pathname === "/api/v1/agent/configs") {
      writeJson(response, {
        code: 0,
        data: requestSecurityAgentConfig(),
      });
      return;
    }

    if (url.pathname === "/api/anthropic/v1/messages") {
      const body = JSON.stringify(await readRequestJson(request));
      response.writeHead(200, codingPlanDefaultDataPlaneResponse.headers(body));
      response.end(codingPlanDefaultDataPlaneResponse.body(body));
      return;
    }

    if (url.pathname === "/api/biz/subscription/enterprise/v2/pricing") {
      writeJson(response, {
        code: 200,
        data: {
          productList:
            scenario === "personalOnly"
              ? []
              : [
                  {
                    productId: "product-team-a",
                    tier: "PRO",
                    subscribeMode: "CONTINUOUS",
                    subscribePeriod: "MONTHLY",
                    purchaseMethodName: "Continuous monthly subscription",
                    subscribed: true,
                  },
                ],
        },
      });
      return;
    }

    if (url.pathname === "/api/biz/customer/getCustomerInfo") {
      writeJson(response, {
        code: 200,
        data: {
          ...(caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE
            ? {
                avatar: "",
                customerName: "Subagent Login E2E",
                customerNumber: "subagent-login-e2e-user",
                nickName: "Subagent Login E2E",
              }
            : {}),
          organizations: [
            ...(["expiredTeam", "twoTeams"].includes(faultMode)
              ? [
                  {
                    organizationId: "org-team-b",
                    organizationName: "Active Team",
                    projects: [{ projectId: "proj-team-b", projectName: "Team B", projectType: 2 }],
                  },
                ]
              : []),
            ...(faultMode === "unavailableTeam"
              ? [
                  {
                    organizationId: "org-unavailable",
                    organizationName: "Unavailable Team",
                    projects: [
                      { projectId: "proj-unavailable", projectName: "Unavailable", projectType: 2 },
                    ],
                  },
                ]
              : []),
            {
              organizationId: "org-team-a",
              organizationName: providerResponsive ? PROVIDER_RESPONSIVE_TEAM_NAME : "Team Org",
              projects: [
                ...(scenario !== "teamOnly" ||
                caseMode === SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE ||
                caseMode === "model-provider-plan-surface"
                  ? [
                      {
                        projectId: "proj-personal-a",
                        projectName: "Personal Project",
                        projectType: 1,
                      },
                    ]
                  : []),
                {
                  projectId: "proj-team-a",
                  projectName: "Team A",
                  projectType: 2,
                },
              ],
            },
          ],
        },
      });
      return;
    }

    if (request.method === "POST" && url.pathname.endsWith("/access_tokens")) {
      projectTokenIssueAttempts++;
      if (projectTokenNetworkDown) {
        projectTokenDroppedAttempts++;
        request.socket.destroy();
        return;
      }
      // Reason: The account provider has been changed to use project token; the old fixture only returns long-term Key, making personal rights and interests unknown.
      const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const expiresIn = projectTokenLifetimeSeconds;
      const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
      projectTokenLatestExpiresAtMs = Math.max(projectTokenLatestExpiresAtMs, expiresAt * 1000);
      const token = `${encode({ alg: "HS256", typ: "JWT", sign_type: "SIGN" })}.${encode({ token_use: "project_access", api_key: "e2e-key", exp: expiresAt })}.e2e-signature`;
      writeJson(response, {
        code: 200,
        data: { enable: true, accessToken: token, tokenType: "Bearer", expiresIn, expiresAt },
      });
      return;
    }

    if (url.pathname.endsWith("/api_keys")) {
      // Bug root cause: After the Provider is refactored, the personal Coding Plan will be parsed from the personal project of customerInfo
      // Project Key. Old mock only returns Team Key by global scenario, both scenarios even if explicitly selected
      // The personal Provider cannot obtain the corresponding credentials. The fixture must return Key by project identity just like the server.
      const personal = url.pathname.includes("/projects/proj-personal-a/");
      if (faultMode === "unavailableTeam" && url.pathname.includes("/projects/proj-unavailable/")) {
        writeJson(
          response,
          request.method === "POST"
            ? {
                code: 200,
                success: false,
                msg: "There is currently no valid team package authorization record",
                data: null,
              }
            : { code: 200, data: [] },
        );
        return;
      }
      writeJson(response, {
        code: 200,
        data: [
          {
            apiKey: personal ? "personal-ak" : "team-ak",
            keyType: personal ? 1 : 2,
            name: personal ? "pixcode-api-key" : "pixcode-team-api-key",
          },
        ],
      });
      return;
    }

    if (
      request.method === "POST" &&
      /^\/api\/biz\/v1\/organization\/org-team-a\/projects\/proj-(personal|team)-a\/api_keys\/(personal|team)-ak\/access_tokens$/.test(
        url.pathname,
      )
    ) {
      // Project authentication has been changed to short-lived tokens; missing a sign-off response will render the model directory unavailable until requested by the tool.
      const body = await readRequestJson<{ clientType?: string }>(request);
      if (body.clientType !== "pixcode" || !request.headers.authorization?.startsWith("Bearer ")) {
        writeJson(response, { code: 400, msg: "invalid_token_request" }, 400);
        return;
      }
      const expiresIn = 600;
      const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
      const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const token = `${encode({ alg: "HS256", typ: "JWT", sign_type: "SIGN" })}.${encode({ token_use: "project_access", api_key: "e2e-key", exp: expiresAt })}.e2e-signature`;
      writeJson(response, {
        code: 200,
        data: { enable: true, accessToken: token, tokenType: "Bearer", expiresIn, expiresAt },
      });
      return;
    }

    if (
      url.pathname.endsWith("/api_keys/copy/team-ak") ||
      url.pathname.endsWith("/api_keys/copy/personal-ak")
    ) {
      const personal = url.pathname.endsWith("/api_keys/copy/personal-ak");
      writeJson(response, {
        code: 200,
        data: { secretKey: personal ? "personal-secret" : "team-secret" },
      });
      return;
    }

    if (url.pathname === "/api/biz/team/subscribe/product/querySubscribeDetail") {
      writeJson(response, {
        code: 200,
        success: true,
        data:
          scenario === "personalOnly"
            ? { hasSubscription: false }
            : {
                hasSubscription: true,
                status:
                  faultMode === "expiredTeam" &&
                  request.headers["pixcode-project"] !== "proj-team-b"
                    ? "EXPIRED"
                    : "EFFECTIVE",
                memberGrantStatus: "VALID",
                productId: "product-team-a",
                productName: "Team Org",
                subscribeEndTime: "2027-08-25",
                subscribePeriod: "YEARLY",
              },
      });
      return;
    }

    if (url.pathname === "/api/biz/subscription/list") {
      writeJson(response, {
        code: 200,
        data:
          scenario === "teamOnly"
            ? []
            : [
                {
                  productId: "personal-coding",
                  productName: "Coding Plan",
                  // Bugfix: The provider availability check will require the subscription to be in the validity period; if only renewTime is given, it will be judged as having no personal rights.
                  inCurrentPeriod: true,
                  status: "VALID",
                  renewTime: "2026-08-01T00:00:00.000Z",
                },
              ],
      });
      return;
    }

    if (url.pathname === "/api/monitor/usage/quota/limit") {
      if (faultMode === "quotaBusinessFailure") {
        // The first phase of CTP-11 uses business failure to generate provider/unavailable snapshots to verify that the entry is stable;
        // Subsequent details fatal will explicitly switch quotaFailure to prevent the two semantics from overwriting each other.
        writeJson(response, { code: 500, msg: "e2e quota business failure" });
        return;
      }
      if (faultMode === "quotaFailure") {
        writeJson(response, { code: 500, msg: "e2e quota transport failure" }, 500);
        return;
      }
      const isTeam = url.searchParams.get("type") === "2";
      const hasPlan = isTeam ? scenario !== "personalOnly" : scenario !== "teamOnly";
      if (!hasPlan) {
        writeJson(response, {
          code: 500,
          success: false,
          msg: "The current user does not have a coding plan",
        });
        return;
      }
      writeJson(response, {
        code: 200,
        data: {
          level: isTeam ? "team" : "pro",
          limits: [
            {
              type: "TOKENS_LIMIT",
              unit: 3,
              number: 5,
              remaining: isTeam ? 900 : 700,
              percentage: isTeam ? 10 : 30,
              nextResetTime: Date.UTC(2026, 6, 4, 10, 0),
            },
            {
              type: "TOKENS_LIMIT",
              unit: 6,
              remaining: isTeam ? 8000 : 6000,
              percentage: isTeam ? 20 : 40,
              nextResetTime: Date.UTC(2026, 6, 10, 0, 0),
            },
          ],
        },
      });
      return;
    }

    if (url.pathname === "/api/monitor/credit-usage/activity") {
      if (faultMode === "optionalActivity") {
        writeJson(response, { code: 500, msg: "e2e optional activity failure" }, 500);
        return;
      }
      writeJson(response, {
        code: 200,
        data: {
          summary: {
            totalTokens: 350720,
            peakDailyTokens: 120000,
            peakDailyTokensDate: "2026-08-16",
            totalUsageDurationMs: 5400000,
            currentStreakDays: 2,
            longestStreakDays: 4,
          },
          series: [
            {
              date: "2026-08-16",
              totalTokens: 350720,
              modelCallCount: 7,
              mcpCalls: 3,
            },
          ],
        },
      });
      return;
    }

    if (url.pathname === "/api/monitor/credit-usage/usage-detail") {
      const isModel = url.searchParams.get("usageType") === "MODEL";
      writeJson(response, {
        code: 200,
        data: isModel
          ? {
              summary: {
                cacheHitRate: { value: 0.893, trend: 0.12 },
                totalCredits: { value: 28.95, trend: -0.2 },
                averageDailyCredits: { value: 4.13, trend: 0 },
              },
              modelUsage: {
                xTime: ["2026-08-16"],
                modelDataList: [
                  {
                    modelName: "glm-credit-e2e",
                    totalTokens: 350720,
                    totalCredits: 28.95,
                    totalCreditsUsage: [28.95],
                    totalTokensUsage: [350720],
                    cachedInputCreditsUsage: [17.68],
                    uncachedInputCreditsUsage: [8.63],
                    outputCreditsUsage: [2.64],
                    cachedInputTokensUsage: [200000],
                    uncachedInputTokensUsage: [100000],
                    outputTokensUsage: [50720],
                    sortOrder: 1,
                  },
                ],
              },
            }
          : {
              summary: {
                cacheHitRate: { value: null },
                totalCredits: { value: 1, trend: 0.5 },
                averageDailyCredits: { value: 0.2, trend: 0.1 },
              },
              mcpUsage: {
                xTime: ["2026-08-16"],
                mcpDataList: [
                  {
                    mcpCode: "e2e-search",
                    mcpName: "E2E Search MCP",
                    creditsUsage: [1],
                    mcpCallCount: [3],
                    totalUsageCount: 3,
                    totalCredits: 1,
                    sortOrder: 1,
                  },
                ],
              },
            },
      });
      return;
    }

    if (url.pathname === "/api/monitor/usage/model-performance-day") {
      writeJson(response, {
        code: 200,
        data: {
          x_time: ["2026-08-16"],
          proMaxDecodeSpeed: [125.4],
          liteDecodeSpeed: [55.2],
        },
      });
      return;
    }

    if (url.pathname === "/api/monitor/usage/model-usage") {
      const isTeam = url.searchParams.get("type") === "2";
      writeJson(response, {
        code: 200,
        data: {
          x_time: ["2026-07-01", "2026-07-02"],
          granularity: "daily",
          totalUsage: {
            totalModelCallCount: 2,
            totalTokensUsage: isTeam ? 3210 : 1230,
          },
          modelDataList: [
            {
              modelName: isTeam ? "glm-team-e2e" : "glm-personal-e2e",
              sortOrder: 1,
              tokensUsage: isTeam ? [1200, 2010] : [500, 730],
              totalTokens: isTeam ? 3210 : 1230,
            },
          ],
          modelSummaryList: [
            {
              modelName: isTeam ? "glm-team-e2e" : "glm-personal-e2e",
              sortOrder: 1,
              totalTokens: isTeam ? 3210 : 1230,
            },
          ],
        },
      });
      return;
    }

    if (url.pathname === "/api/monitor/usage/tool-usage") {
      const isTeam = url.searchParams.get("type") === "2";
      writeJson(response, {
        code: 200,
        data: {
          x_time: ["2026-07-01", "2026-07-02"],
          granularity: "daily",
          toolDataList: [
            {
              toolCode: isTeam ? "team-search" : "personal-search",
              toolName: isTeam ? "Team Search" : "Personal Search",
              sortOrder: 1,
              usageCount: isTeam ? [2, 3] : [1, 1],
              totalUsageCount: isTeam ? 5 : 2,
            },
          ],
          toolSummaryList: [
            {
              toolCode: isTeam ? "team-search" : "personal-search",
              toolName: isTeam ? "Team Search" : "Personal Search",
              sortOrder: 1,
              totalUsageCount: isTeam ? 5 : 2,
            },
          ],
        },
      });
      return;
    }

    writeJson(response, { code: 404, msg: `Unhandled mock path: ${url.pathname}` }, 404);
  });

  await new Promise<void>((resolveStart) => {
    codingPlanTeamMockServer?.listen(0, "127.0.0.1", resolveStart);
  });
  const address = codingPlanTeamMockServer.address() as AddressInfo;
  codingPlanTeamMockBaseUrl = `http://127.0.0.1:${address.port}`;
  applyCodingPlanTeamMockEnv(process.env, codingPlanTeamMockBaseUrl);
  applyBusinessTeamMockEnv(process.env, codingPlanTeamMockBaseUrl, specs);
}

async function isCodingPlanTeamMockAlive(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/__e2e/coding-plan/team-health`, {
      signal: AbortSignal.timeout(2_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function configureCodingPlanTeamMockForSpecs(specs: string[]) {
  if (!shouldUseCodingPlanTeamMock(specs)) {
    return;
  }
  const baseUrl =
    codingPlanTeamMockBaseUrl || process.env.PIXCODE_E2E_CODING_PLAN_MOCK_URL?.trim() || "";
  if (!baseUrl) {
    throw new Error("coding plan mock case mode configuration failed: mock URL not initialized");
  }
  const mode = isSubagentCodingPlanLoginCatalogStaleSpec(specs)
    ? SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_MODE
    : isModelProviderPlanSurfaceSpec(specs)
      ? "model-provider-plan-surface"
      : "default";
  const providerResponsive = workerSpecsContain(
    specs,
    "conversation-session-start-plan-independent.test.ts",
  );
  // The PTN use case needs to issue short-lived PAT from the first start of Electron; restarting within the use case will reset it again through case-mode.
  // It can only be delivered with the spec, otherwise the long-lived PAT cached during startup will degrade the old PAT when the network is disconnected.
  const projectTokenLifetimeSeconds = workerSpecsContain(
    specs,
    "conversation-session-project-token-network-retry.test.ts",
  )
    ? 3
    : undefined;
  const response = await fetch(`${baseUrl}/__e2e/coding-plan/case-mode`, {
    body: JSON.stringify({
      mode,
      offPeakTeam: isOffPeakTeamPlanSpec(specs),
      providerResponsive,
      projectTokenLifetimeSeconds,
    }),
    headers: { "content-type": "application/json" },
    method: "POST",
    signal: AbortSignal.timeout(2_000),
  });
  if (!response.ok) {
    throw new Error(
      `Coding plan mock case mode configuration failed: status=${response.status} mode=${mode}`,
    );
  }
}

async function stopCodingPlanTeamMock() {
  await offPeakTeamGateway?.close();
  offPeakTeamGateway = null;
  if (codingPlanTeamMockServer) {
    await new Promise<void>((resolveStop) => {
      codingPlanTeamMockServer?.close(() => resolveStop());
    });
    codingPlanTeamMockServer = null;
  }
  if (codingPlanDataPlaneProxy) {
    await codingPlanDataPlaneProxy.stop();
    codingPlanDataPlaneProxy = null;
  }
  // Bugfix: Shared env cannot be deleted unconditionally. budget/catalog mock in beforeSession precedes this function
  // The injected PIXCODE_BASE_URL, etc. will be accidentally deleted, causing those spec Electron to use the real domain name.
  // Only clear the keys whose "current value still points to this mock": not only remove the pollution of runnerEnv seeded to non-team workers,
  // It does not touch the values ​​just written by other mock families.
  const ownedBaseUrl =
    codingPlanTeamMockBaseUrl || process.env[CODING_PLAN_TEAM_MOCK_BASE_URL_ENV]?.trim() || "";
  codingPlanTeamMockBaseUrl = "";
  if (!ownedBaseUrl) {
    return;
  }
  clearCodingPlanTeamMockEnv(process.env, ownedBaseUrl);
}

const HIGHSPEED_DATA_PLANE_FIXTURE_PATHS = [
  "test/e2e/fixtures/upstream/conversation-session/conversation-session-highspeed-card.json",
  "test/e2e/fixtures/upstream/conversation-session/conversation-session-highspeed-card-draw-timeout.json",
  "test/e2e/fixtures/upstream/conversation-session/conversation-session-highspeed-card-draw-miss.json",
  "test/e2e/fixtures/upstream/conversation-session/conversation-session-highspeed-card-fallback-unlocks-model.json",
  "test/e2e/fixtures/upstream/auth-config/highspeed-owner-ui-race.json",
];

async function readDataPlaneTurnFixtures(path: string): Promise<DataPlaneTurnFixture[]> {
  return (
    JSON.parse(await readFile(resolve(DESKTOP_DIR, path), "utf8")) as {
      fixtures: DataPlaneTurnFixture[];
    }
  ).fixtures;
}

/** The number of hits in MCP playback is calculated per session; when reusing the agent before repair, the number of hits from the previous session will be used, and the fixture will be exhausted early when retrying. */
const mcpFixtureCounts = new Map<string, number>();
/** Playback the SSE error returned on a miss; before fixing the throw in the request end listener, the exception fell in the runner process instead of the use case. */
const MCP_FIXTURE_MISS_BODY = `event: error\ndata: ${JSON.stringify({
  type: "error",
  error: { type: "invalid_request_error", message: "No matching MCP data-plane fixture" },
})}\n\n`;

async function startCodingPlanDataPlaneProxy(specs: readonly string[]) {
  mcpFixtureCounts.clear();
  // The data plane is started according to the current worker; ToolSearch in the mixed batch does not affect other account use cases.
  if (!shouldPrepareCodingPlanTeamMock(specs)) return;
  // ToolSearch's multi-round response uses the main capture proxy to prevent two proxies from covering the same network settings.
  if (specs.some((spec) => spec.includes("conversation-session-toolsearch"))) return;
  if (codingPlanDataPlaneProxy) {
    for (const [key, value] of Object.entries(codingPlanDataPlaneProxy.env)) {
      process.env[key] = value;
    }
    return;
  }
  const startIndependentFixtures = specs.some((spec) =>
    spec.includes("conversation-session-start-plan-independent.test.ts"),
  )
    ? await readDataPlaneTurnFixtures(
        "test/e2e/fixtures/upstream/conversation-session/conversation-session-start-plan-independent.json",
      )
    : null;
  // Each round of requests in the Highspeed card drawing case goes through Team Coding Plan's built-in HTTPS Endpoint (spec §7);
  // The static body cannot distinguish between rounds. A multi-round case will be misjudged and completed in the first round and must be played back according to the round mark.
  const highspeedFixtures = specs.some(
    (spec) =>
      spec.includes("conversation-session-highspeed-card") ||
      spec.includes("highspeed-owner-ui-race.test.ts"),
  )
    ? (
        await Promise.all(
          HIGHSPEED_DATA_PLANE_FIXTURE_PATHS.map((path) => readDataPlaneTurnFixtures(path)),
        )
      ).flat()
    : null;
  const mcpFixtures = specs.some((spec) =>
    spec.includes("conversation-session-mcp-async-startup-wait.test.ts"),
  )
    ? await readDataPlaneTurnFixtures(
        "test/e2e/fixtures/upstream/conversation-session/conversation-session-mcp-async-startup-wait.json",
      )
    : null;
  // Local still uses replay; Native uses the existing Account HTTPS capture link and the same case fixture.
  const mcpResponse = mcpFixtures
    ? (body: string) => {
        const request = JSON.parse(body) as ToolSearchRequest;
        // The history will permanently retain old markers; reuse playback rules and frequency constraints, and cannot be based on the full text inference stage.
        const index = findFixtureIndex(
          mcpFixtures,
          { method: "POST", path: "/api/anthropic/v1/messages" },
          body,
          request,
          mcpFixtureCounts,
        );
        const fixture = mcpFixtures[index];
        if (!fixture) {
          console.error("[e2e] No matching MCP data-plane fixture");
          return MCP_FIXTURE_MISS_BODY;
        }
        mcpFixtureCounts.set(fixture.id, (mcpFixtureCounts.get(fixture.id) ?? 0) + 1);
        return fixture.response.body;
      }
    : undefined;
  codingPlanDataPlaneProxy = await startE2ENetworkCaptureProxy({
    artifactPath: CODING_PLAN_DATA_PLANE_ARTIFACT_PATH,
    caDir: E2E_CODING_PLAN_DATA_PLANE_CA_DIR,
    // SR87 Directly fetching the first text will bypass the matcher and return the title to the main request SSE; it shares the real playback entrance with the controlled stream.
    requestRedirects: specs.some(
      (spec) =>
        spec.includes("conversation-session-highspeed-queue-edit.test.ts") ||
        spec.includes("conversation-session-model-provider-effective-selection.test.ts"),
    )
      ? [
          {
            host: "api.example.com",
            path: "/api/anthropic/v1/messages",
            targetUrl: `${upstreamE2EBaseUrl}/messages`,
          },
        ]
      : [],
    responseMocks: [
      // After signing is turned on by default, the test credentials of the Account use case will also initiate a handshake; local responses avoid online access.
      {
        host: "api.example.com",
        method: "POST",
        path: "/api/paas/c1f3a7e2/v2/client",
        body: JSON.stringify({ code: 500, msg: "E2E handshake unavailable" }),
      },
      ...(startIndependentFixtures
        ? [
            {
              host: "start154-e2e.invalid",
              method: "POST",
              path: "/v1/messages",
              ...createCodingPlanDataPlaneResponse(startIndependentFixtures, {
                fallbackBody: CODING_PLAN_MODEL_SSE_BODY,
                title: { id: "start154-title", text: "Start154 checks" },
              }),
            },
          ]
        : []),
      {
        ...(mcpResponse
          ? { body: mcpResponse, headers: dataPlaneResponseHeaders }
          : highspeedFixtures
            ? createCodingPlanDataPlaneResponse(highspeedFixtures, {
                fallbackBody: CODING_PLAN_MODEL_SSE_BODY,
                title: { id: "highspeed-title", text: '{"title":"Highspeed draw"}' },
              })
            : codingPlanDefaultDataPlaneResponse),
        host: "api.example.com",
        method: "POST",
        path: "/api/anthropic/v1/messages",
      },
    ],
  });
  for (const [key, value] of Object.entries(codingPlanDataPlaneProxy.env)) {
    process.env[key] = value;
  }
}

async function readRequestJson<T>(request: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  await new Promise<void>((resolveRead) => {
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolveRead());
  });
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  return (raw ? JSON.parse(raw) : {}) as T;
}

function writeJson(response: ServerResponse, payload: unknown, statusCode = 200) {
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.end(JSON.stringify(payload));
}

async function startUpstreamCaptureProxy(specs: readonly string[]) {
  const toolSearchFixture = specs.some((spec) => spec.includes("conversation-session-toolsearch"));
  if (!toolSearchFixture) assertUpstreamCaptureConfig();
  const toolSearchSpec = specs.find((spec) => spec.includes("conversation-session-toolsearch"));
  const toolSearchResponses = toolSearchSpec
    ? await loadToolSearchResponses(
        toolSearchSpec
          .replaceAll("\\", "/")
          .split("/")
          .at(-1)!
          .replace(/\.test\.ts$/, ""),
      )
    : undefined;
  const apiKey = toolSearchFixture ? E2E_PROVIDER_REPLAY_API_KEY : readE2EProviderApiKey();
  const responseMocks = requestSecurityCaptureMocks(process.env, e2eProviderPresetName);
  upstreamCaptureProxy = await startE2ENetworkCaptureProxy({
    artifactPath: UPSTREAM_CAPTURE_ARTIFACT_PATH,
    // Bugfix: beforeSession will reset .e2e-home after starting capture proxy;
    // If CA is placed under .e2e-home, it will be deleted, and the agent will ENOENT when it reads PIXCODE_AGENT_CA_CERT.
    caDir: E2E_NETWORK_CAPTURE_CA_DIR,
    recordResponseChunkTimeline: true,
    responseChunkTimelineLimitBytes: UPSTREAM_CAPTURE_RESPONSE_CHUNK_TIMELINE_BYTES,
    responsePreviewLimitBytes: UPSTREAM_CAPTURE_RESPONSE_PREVIEW_BYTES,
    responseMocks: toolSearchFixture
      ? [
          ...(responseMocks ?? []),
          // When signing is turned on by default, ToolSearch's fake credentials will also shake hands; it shares the local failure response boundary with the Account use case.
          {
            host: "api.example.com",
            method: "POST",
            path: "/api/paas/c1f3a7e2/v2/client",
            body: JSON.stringify({ code: 500, msg: "E2E handshake unavailable" }),
          },
          {
            body: (body) =>
              toolSearchResponses!.get(
                toolSearchResponseStage(JSON.parse(body) as ToolSearchRequest),
              ).response.body,
            headers: { "content-type": "text/event-stream; charset=utf-8" },
            host: "api.example.com",
            method: "POST",
            path: "/api/anthropic/v1/messages",
          },
        ]
      : responseMocks,
  });
  process.env.E2E_PROVIDER_API_KEY = apiKey;
  upstreamE2EBaseUrl = e2eProviderPreset.baseUrl;

  // Reason for fix: capture mode is used to update fixed fixtures, which requires real upstream response and request packet capture;
  // The default replay mode does not go here to avoid fixed regression being affected by the network, balance, and current limit.
  for (const [key, value] of Object.entries(upstreamCaptureProxy.env)) {
    process.env[key] = value;
  }
  process.env.E2E_PROVIDER_CAPTURE_MODE = "capture";
  process.env.E2E_PROVIDER_CAPTURE_PATH = upstreamCaptureProxy.artifactPath;
  process.env.E2E_PROVIDER_CAPTURE_PROXY_URL = upstreamCaptureProxy.proxyUrl;
  process.env.E2E_PROVIDER_EXPECTED_HOST = e2eProviderPreset.expectedHost;
  process.env.E2E_PROVIDER_EXPECTED_PROTOCOL = e2eProviderPreset.expectedProtocol;
  process.env.E2E_PROVIDER_RUNTIME_BASE_URL = e2eProviderPreset.baseUrl;
  recordRequestSecurityCaptureMode(process.env, Boolean(responseMocks));
  writeUpstreamE2ERuntimeFile("capture", e2eProviderPreset.baseUrl);
}

function writeUpstreamE2ERuntimeFile(mode: "capture" | "replay", baseUrl: string) {
  // Reason for repair: The env set in the WDIO hook may not be stably read by all spec codes;
  // Use a runtime file to expose the proxy address of this round to avoid misreading the old CLI config port by custom provider case.
  mkdirSync(E2E_NETWORK_CAPTURE_DIR, { recursive: true });
  writeFileSync(
    E2E_PROVIDER_RUNTIME_FILE,
    JSON.stringify(
      {
        artifactPath: process.env.E2E_PROVIDER_CAPTURE_PATH ?? "",
        baseUrl,
        mode,
      },
      null,
      2,
    ),
  );
}

async function stopUpstreamE2EHttp() {
  if (!upstreamCaptureProxy) {
    if (upstreamReplayServer) {
      await upstreamReplayServer.stop();
      upstreamReplayServer = null;
    }
    return;
  }
  await upstreamCaptureProxy.stop();
  upstreamCaptureProxy = null;
  if (upstreamReplayServer) {
    await upstreamReplayServer.stop();
    upstreamReplayServer = null;
  }
}

async function startCodingPlanUpgradeE2EMock(
  specs: string[] = [],
  options: { prepareForBuild?: boolean } = {},
) {
  const resolvedScenario = resolveCodingPlanUpgradeMockScenario(specs);
  const scenario =
    resolvedScenario ??
    (options.prepareForBuild && shouldPrepareCodingPlanUpgradeMockForBuild(specs)
      ? "webview-refresh-provider"
      : null);
  if (!scenario) {
    await stopCodingPlanUpgradeE2EMock();
    return;
  }
  const preparedBaseUrl = process.env[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV]?.trim();
  const mockOptions = { marketingTouch: specs.some((spec) => spec.includes("marketing-touch-")) };
  if (!codingPlanUpgradeMockServer && preparedBaseUrl) {
    await resetCodingPlanUpgradeMockServer(preparedBaseUrl, scenario, mockOptions);
    applyCodingPlanUpgradeMockEnv(process.env, preparedBaseUrl);
    return;
  }
  if (codingPlanUpgradeMockServer) {
    await resetCodingPlanUpgradeMockServer(
      codingPlanUpgradeMockServer.baseUrl,
      scenario,
      mockOptions,
    );
    applyCodingPlanUpgradeMockEnv(process.env, codingPlanUpgradeMockServer.baseUrl);
    return;
  }
  codingPlanUpgradeMockServer = await startCodingPlanUpgradeMockServer(scenario, mockOptions);
  process.env[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV] = codingPlanUpgradeMockServer.baseUrl;
  applyCodingPlanUpgradeMockEnv(process.env, codingPlanUpgradeMockServer.baseUrl);
}

// Idle time task E2E: open the in-process mock gateway (PIXCODE_OFFPEAK_MOCK=1) when off-peak spec hits,
// After the host inherits the worker env, it automatically activates the gateway and grayscale forcibly; the management GUI spec keeps the tickets temporarily queued.
// Avoid creating a library and waking up the scheduler to dispatch model requests before the UI has time to operate.
async function startOffPeakE2EMock(specs: string[] = []): Promise<void> {
  const isOffPeakSpec = specs.some((spec) => spec.includes("off-peak") || spec.includes("offpeak"));
  if (isOffPeakTeamPlanSpec(specs)) {
    delete process.env.PIXCODE_OFFPEAK_MOCK;
    const port = Number(process.env.PIXCODE_OFFPEAK_MOCK_PORT);
    if (!port)
      throw new Error("The E2E gateway is not prepared by the launcher when Team is idle.");
    await materializeOffPeakMockPixCodeBuiltinProviderConfig(port, "GLM-5.3");
    process.env.PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE =
      E2E_OFFPEAK_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE;
    return;
  }
  if (isOffPeakSpec) {
    process.env.PIXCODE_OFFPEAK_MOCK = "1";
    process.env.PIXCODE_OFFPEAK_MOCK_PORT = "45197";
    const isSubagentInheritanceSpec = isOffPeakSubagentModelInheritanceSpec(specs);
    const isInvalidTicketSpec = isOffPeakInvalidTicketSpec(specs);
    // The management case delays ready; OP10 must actually run scheduler→turn→child, so the number is ready.
    process.env.PIXCODE_OFFPEAK_MOCK_READY_DELAY_MS =
      isSubagentInheritanceSpec || isInvalidTicketSpec ? "0" : "60000";
    process.env.PIXCODE_OFFPEAK_MOCK_READY_TTL_MS = "600000";
    process.env.PIXCODE_OFFPEAK_MOCK_ACTIVE_MS = "600000";
    process.env.PIXCODE_OFFPEAK_MOCK_NEXT_POLL_S = "1";
    if (isSubagentInheritanceSpec) {
      process.env.PIXCODE_OFFPEAK_MOCK_SCENARIO = "foreground-subagents";
    } else if (isInvalidTicketSpec) {
      process.env.PIXCODE_OFFPEAK_MOCK_SCENARIO = "invalid-ticket";
    } else if (
      specs.some((spec) =>
        spec.includes("conversation-session-offpeak-create-existing-session.test.ts"),
      )
    ) {
      // The binding session reuses the existing fixed text response and retains the queued editing window; capture mode will continue
      // Forward to the upstream, which is not suitable for the offline response in this example. The fixture only matches one child marker and does not create child tasks.
      process.env.PIXCODE_OFFPEAK_MOCK_SCENARIO = "foreground-subagents";
    } else {
      delete process.env.PIXCODE_OFFPEAK_MOCK_SCENARIO;
    }
    // D39 regression spec: dedicated availability returns false + next_take_at, verify renderer
    // Use server-side snapshots to gray out early; keep availability=true for the remaining off-peak specs.
    const isLimitPreGateSpec = specs.some((spec) => spec.includes("off-peak-limit-pre-gate"));
    if (isLimitPreGateSpec) {
      process.env.PIXCODE_OFFPEAK_MOCK_AVAILABILITY_BLOCK_MS = "3600000";
    } else {
      delete process.env.PIXCODE_OFFPEAK_MOCK_AVAILABILITY_BLOCK_MS;
    }
    await materializeOffPeakMockPixCodeBuiltinProviderConfig(
      Number(process.env.PIXCODE_OFFPEAK_MOCK_PORT),
      isSubagentInheritanceSpec ? "GLM-5.3" : "GLM-5.2",
    );
    process.env.PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE =
      E2E_OFFPEAK_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE;
  } else {
    delete process.env.PIXCODE_OFFPEAK_MOCK;
    delete process.env.PIXCODE_OFFPEAK_MOCK_AVAILABILITY_BLOCK_MS;
    delete process.env.PIXCODE_OFFPEAK_MOCK_PORT;
    delete process.env.PIXCODE_OFFPEAK_MOCK_SCENARIO;
    if (INITIAL_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE) {
      process.env.PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE =
        INITIAL_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE;
    } else {
      delete process.env.PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE;
    }
  }
}

async function materializeOffPeakMockPixCodeBuiltinProviderConfig(
  port: number,
  modelId: string,
): Promise<void> {
  const sourcePath = resolve(REPO_ROOT, "config/provider/pixcode-builtin.json");
  const document = JSON.parse(await readFile(sourcePath, "utf8")) as {
    config?: {
      providerConfigRules?: {
        providerRules?: Array<{
          providerId: string;
          config: { api?: { baseUrl?: string }; builtinModelIds?: string[] };
        }>;
      };
    };
  };
  const offPeakProviderIds = ["account:pixcode-offpeak-idle-plan"];
  for (const providerId of offPeakProviderIds) {
    // Built-in has converged to the rule list; old fixtures reading providers will report missing APIs before starting.
    const offPeakProvider = document.config?.providerConfigRules?.providerRules?.find(
      (rule) => rule.providerId === providerId,
    )?.config;
    if (!offPeakProvider?.api) {
      throw new Error(`PixCode Built-in Config is missing ${providerId}.api`);
    }
    offPeakProvider.api.baseUrl = `http://127.0.0.1:${port}/api/v1/off-peak/anthropic`;
    // The single-model whitelist of the original idle fixture should be moved to the current Built-in input and cannot continue to rely on the retired one.
    // client-config models field; only the E2E isolation file is modified this time, and the production list remains unchanged.
    offPeakProvider.builtinModelIds = [modelId];
  }
  await mkdir(resolve(E2E_OFFPEAK_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE, ".."), {
    recursive: true,
  });
  await writeFile(
    E2E_OFFPEAK_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE,
    `${JSON.stringify(document, null, 2)}\n`,
    "utf8",
  );
}

// Highspeed E2E uses Host's built-in deterministic transport; injects scenarios according to spec to avoid ordinary sessions
// Cards were accidentally drawn in the default test suite. This variable must be set before Electron is started so that the Host can assemble the mock.
function configureHighspeedE2EMock(specs: string[] = []): void {
  const scenario = resolveHighspeedE2EMockScenario(specs);
  if (scenario) {
    process.env[HIGHSPEED_MOCK_SCENARIO_ENV] = scenario;
  } else {
    delete process.env[HIGHSPEED_MOCK_SCENARIO_ENV];
  }
}

async function stopCodingPlanUpgradeE2EMock() {
  const ownedBaseUrl =
    codingPlanUpgradeMockServer?.baseUrl ??
    process.env[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV]?.trim() ??
    "";
  if (!codingPlanUpgradeMockServer) {
    if (ownedBaseUrl) {
      clearCodingPlanUpgradeMockEnv(process.env, ownedBaseUrl);
    }
    restoreE2EProviderEndpointEnv();
    return;
  }
  await codingPlanUpgradeMockServer.stop();
  codingPlanUpgradeMockServer = null;
  clearCodingPlanUpgradeMockEnv(process.env, ownedBaseUrl);
  restoreE2EProviderEndpointEnv();
}

function restoreE2EProviderEndpointEnv() {
  const endpointEnv = getE2EProviderEndpointEnv(
    configuredE2ESpecs,
    e2eProviderPresetName,
    upstreamE2EHttpMode,
  );
  if (Object.keys(endpointEnv).length > 0) {
    // Reason for repair: mock cleanup will be performed in each round of beforeSession; request security capture and live-team
    // The production control plane selection must be restored or production credentials will be sent to the test domain.
    Object.assign(process.env, endpointEnv);
    return;
  }
  restoreRequestSecurityEndpointEnv(process.env, e2eProviderPresetName, upstreamE2EHttpMode);
}

async function startModelContextBudgetConfigE2EMock(specs: string[] = []) {
  const scenario = resolveModelContextBudgetConfigMockScenario(specs);
  if (!scenario) {
    await stopModelContextBudgetConfigE2EMock();
    return;
  }
  if (modelContextBudgetConfigMockServer?.scenario !== scenario) {
    await stopModelContextBudgetConfigE2EMock();
    modelContextBudgetConfigMockServer = await startModelContextBudgetConfigMockServer(scenario);
  }
  process.env.PIXCODE_BASE_URL = modelContextBudgetConfigMockServer.baseUrl;
  process.env.PIXCODE_TEST_BASE_URL = modelContextBudgetConfigMockServer.baseUrl;
  process.env.PIXCODE_ENDPOINT_ORIGIN = modelContextBudgetConfigMockServer.baseUrl;
}

async function stopModelContextBudgetConfigE2EMock() {
  if (!modelContextBudgetConfigMockServer) {
    return;
  }
  await modelContextBudgetConfigMockServer.stop();
  modelContextBudgetConfigMockServer = null;
  delete process.env.PIXCODE_BASE_URL;
  delete process.env.PIXCODE_TEST_BASE_URL;
  delete process.env.PIXCODE_ENDPOINT_ORIGIN;
}

async function startDynamicWorkflowConfigE2EMock(specs: string[] = []) {
  const scenario = resolveDynamicWorkflowConfigMockScenario(specs);
  if (!scenario) {
    await stopDynamicWorkflowConfigE2EMock();
    return;
  }
  if (dynamicWorkflowConfigMockServer?.scenario !== scenario) {
    await stopDynamicWorkflowConfigE2EMock();
    dynamicWorkflowConfigMockServer = await startDynamicWorkflowConfigMockServer(scenario);
  }
  applyDynamicWorkflowConfigMockEnv(process.env, dynamicWorkflowConfigMockServer.baseUrl);
}

async function stopDynamicWorkflowConfigE2EMock() {
  if (!dynamicWorkflowConfigMockServer) {
    return;
  }
  const baseUrl = dynamicWorkflowConfigMockServer.baseUrl;
  await dynamicWorkflowConfigMockServer.stop();
  dynamicWorkflowConfigMockServer = null;
  clearDynamicWorkflowConfigMockEnv(process.env, baseUrl);
}

async function startClientScenesE2EMockIfNeeded(specs: string[] = []) {
  if (!shouldUseClientScenesMock(specs)) {
    await stopClientScenesE2EMock();
    return;
  }
  clientScenesMockServer ??= await startClientScenesMockServer();
  applyClientScenesMockEnv(process.env, clientScenesMockServer.baseUrl);
}

async function stopClientScenesE2EMock() {
  if (!clientScenesMockServer) {
    return;
  }
  const baseUrl = clientScenesMockServer.baseUrl;
  await clientScenesMockServer.stop();
  clientScenesMockServer = null;
  clearClientScenesMockEnv(process.env, baseUrl);
}

async function startPluginCdnZipFixtureIfNeeded(specs: string[] = []) {
  if (!shouldUsePluginCdnZipMarketplaceFixture(specs)) {
    return;
  }
  pluginCdnZipFixtureServer ??= await startPluginCdnZipFixtureServer(specs);
}

async function stopPluginCdnZipFixture() {
  await stopPluginCdnZipFixtureServer(pluginCdnZipFixtureServer ?? undefined);
  pluginCdnZipFixtureServer = null;
}

async function armCurrentElectronAppQuit(stage: string) {
  currentE2EElectronAppPid = null;
  try {
    const result = (await browser.electron.execute((electron) => {
      const currentAppPid = process.pid;
      const appName = electron.app.getName();
      if (appName !== "PixCode E2E") {
        return {
          appName,
          appPid: currentAppPid,
          armedWindowCount: 0,
        };
      }

      const appWindows = electron.BrowserWindow.getAllWindows();
      let quitRequested = false;
      const requestQuitAfterDriverClose = () => {
        if (quitRequested || electron.BrowserWindow.getAllWindows().length > 0) {
          return;
        }
        quitRequested = true;
        electron.app.quit();
      };

      // Reason for repair: direct app.quit in after will cause renderer to precede ChromeDriver
      // The deleteSession disappears, and ChromeDriver then times out waiting for the invalid browsing context.
      // Here only one-time monitoring is set for the current process and current window; deleteSession first closes the window,
      // Then use the before-quit link of app.quit to recycle the host/agent. There is no cross-session timer.
      for (const appWindow of appWindows) {
        appWindow.once("closed", requestQuitAfterDriverClose);
      }
      return {
        appName,
        appPid: currentAppPid,
        armedWindowCount: appWindows.length,
      };
    })) as {
      appName?: string;
      appPid?: number;
      armedWindowCount?: number;
    };

    currentE2EElectronAppPid = typeof result.appPid === "number" ? result.appPid : null;
    if (!result.armedWindowCount) {
      writeE2ECleanupWarning(
        `${stage}: skip app quit barrier because current Electron app is ${result.appName ?? "unknown"} or has no windows`,
      );
      return;
    }
  } catch (error) {
    writeE2ECleanupWarning(`${stage}: app quit barrier failed: ${formatErrorMessage(error)}`);
  }
}

async function cleanupE2EElectronProcesses(
  stage: string,
  {
    requireExit = false,
    waitForGracefulExit = false,
  }: { requireExit?: boolean; waitForGracefulExit?: boolean } = {},
) {
  try {
    // Reason for repair: after has recorded the current Electron main PID; the regular path first waits/recycles according to the known root process,
    // Avoid each worker repeatedly starting PowerShell/CIM to scan the entire machine process tree under high concurrency.
    // The final runId/HOME scan is still a strict barrier and will capture the host/agent left after the main process exits.
    let targetPids =
      currentE2EElectronAppPid !== null && isProcessAlive(currentE2EElectronAppPid)
        ? [currentE2EElectronAppPid]
        : listCurrentE2EProcessPids();
    if (waitForGracefulExit && targetPids.length > 0) {
      // Reason for repair: ChromeDriver still holds the session when app.quit is issued, and the main process usually has to
      // You can exit after deleteSession; afterSession is the correct barrier position to wait for natural exit.
      await waitForProcessesExit(targetPids, E2E_ELECTRON_APP_QUIT_TIMEOUT_MS);
      targetPids = targetPids.filter((pid) => isProcessAlive(pid));
      if (targetPids.length === 0) {
        targetPids = listCurrentE2EProcessPids();
      }
    }
    if (targetPids.length === 0) {
      return;
    }

    writeE2ECleanupWarning(
      `${stage}: force terminating leftover Electron e2e pids=${targetPids.join(",")}`,
    );
    if (process.platform === "win32") {
      forceTerminateWindowsProcesses(targetPids);
      await waitForProcessesExit(targetPids, E2E_ELECTRON_FORCE_KILL_GRACE_MS);
    } else {
      terminatePosixProcesses(targetPids, "SIGTERM");
      await waitForProcessesExit(targetPids, E2E_ELECTRON_FORCE_KILL_GRACE_MS);
      const remainingAfterTerm = targetPids.filter((pid) => isProcessAlive(pid));
      terminatePosixProcesses(remainingAfterTerm, "SIGKILL");
      await waitForProcessesExit(remainingAfterTerm, E2E_ELECTRON_FORCE_KILL_GRACE_MS);
    }

    const remainingPids = listCurrentE2EProcessPids();
    if (remainingPids.length > 0) {
      throw new Error(`E2E process exit barrier failed, remaining pids=${remainingPids.join(",")}`);
    }
  } catch (error) {
    writeE2ECleanupWarning(
      `${stage}: leftover Electron cleanup failed: ${formatErrorMessage(error)}`,
    );
    if (requireExit) {
      throw error;
    }
  }
}

function listCurrentE2EProcessPids() {
  const detectedPids = listE2EProcessTreePids({
    chromiumProfileRootDir: E2E_CHROMIUM_USER_DATA_ROOT_DIR,
    homeDir: E2E_HOME_DIR,
    runId: E2E_RUN_ID,
  });
  if (
    currentE2EElectronAppPid !== null &&
    currentE2EElectronAppPid !== process.pid &&
    isProcessAlive(currentE2EElectronAppPid)
  ) {
    detectedPids.push(currentE2EElectronAppPid);
  }
  return [...new Set(detectedPids)];
}

async function cleanupE2EDirectory(stage: string, userDataDir: string, requireRemoved = false) {
  try {
    await rm(userDataDir, {
      force: true,
      maxRetries: process.platform === "win32" ? 3 : 1,
      recursive: true,
      retryDelay: 300,
    });
    if (existsSync(userDataDir)) {
      throw new Error(`E2E directory still exists: ${userDataDir}`);
    }
  } catch (error) {
    writeE2ECleanupWarning(
      `${stage}: E2E directory cleanup failed (${userDataDir}): ${formatErrorMessage(error)}`,
    );
    if (requireRemoved) {
      throw error;
    }
  }
}

function forceTerminateWindowsProcesses(pids: number[]) {
  if (pids.length === 0) {
    return;
  }
  try {
    // Reason for fix: Target collection contains parent-child PIDs of the same Electron tree; execute `/T` by PID
    // The same tree will be terminated recursively repeatedly, and the taskkill process creation overhead will be amplified under multiple shards.
    execFileSync("taskkill", buildWindowsTaskkillArgs(pids), {
      stdio: "ignore",
      windowsHide: true,
    });
  } catch (error) {
    const alivePids = pids.filter((pid) => isProcessAlive(pid));
    if (alivePids.length > 0) {
      writeE2ECleanupWarning(
        `taskkill failed for pids=${alivePids.join(",")}: ${formatErrorMessage(error)}`,
      );
    }
  }
}

function terminatePosixProcesses(pids: number[], signal: NodeJS.Signals) {
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch (error) {
      if (isProcessAliveError(error)) {
        writeE2ECleanupWarning(`${signal} failed for pid=${pid}: ${formatErrorMessage(error)}`);
      }
    }
  }
}

async function waitForProcessesExit(pids: number[], timeoutMs: number) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (pids.every((pid) => !isProcessAlive(pid))) {
      return true;
    }
    await waitE2EDelay(100);
  }
  return pids.every((pid) => !isProcessAlive(pid));
}

async function runE2ERendererBridgePreflight(specs: string[] = []) {
  const attempt = await waitForE2ERendererBridgePreflight();
  if (!attempt.error) {
    return;
  }

  // Bug root cause: reloadSession in hook does not wait for the old Electron process tree to exit first, and the old target is different from
  // The new session will contend for the ContextId again. Failure to start must be handed over to worker/afterSession for complete cleanup.
  throw createE2ERendererBridgePreflightError(attempt.latest, specs, attempt.error, false);
}

async function waitForE2ERendererBridgePreflight(): Promise<{
  error: unknown | null;
  latest: E2ERendererBridgePreflightResult | null;
}> {
  let latest: E2ERendererBridgePreflightResult | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await inspectE2ERendererBridgePreflight();
        return latest.ok;
      },
      {
        interval: 250,
        timeout: E2E_RENDERER_BRIDGE_PREFLIGHT_TIMEOUT_MS,
        timeoutMsg: "E2E renderer bridge preflight timed out",
      },
    );
    return { error: null, latest };
  } catch (error) {
    return { error, latest: latest as E2ERendererBridgePreflightResult | null };
  }
}

function createE2ERendererBridgePreflightError(
  lastResult: E2ERendererBridgePreflightResult | null,
  specs: string[],
  cause: unknown,
  recoveryAttempted: boolean,
): Error {
  return new Error(
    [
      "e2e-bridge-preflight infra failure",
      `reason=${lastResult?.reason ?? "unknown"}`,
      `url=${lastResult?.url ?? "unknown"}`,
      `readyState=${lastResult?.documentReadyState ?? "unknown"}`,
      `currentHandle=${lastResult?.currentHandle ?? "unknown"}`,
      `handles=${JSON.stringify(lastResult?.handles ?? [])}`,
      `candidateHandles=${JSON.stringify(lastResult?.candidateHandles ?? [])}`,
      `targets=${JSON.stringify(lastResult?.targets ?? [])}`,
      `missingBridgeMethods=${JSON.stringify(lastResult?.missingBridgeMethods ?? [])}`,
      `missingStateMethods=${JSON.stringify(lastResult?.missingStateMethods ?? [])}`,
      `recoveryAttempted=${recoveryAttempted}`,
      `specs=${JSON.stringify(specs)}`,
      `cause=${formatErrorMessage(cause)}`,
    ].join("; "),
  );
}

async function inspectE2ERendererBridgePreflight(): Promise<E2ERendererBridgePreflightResult> {
  const handles = await browser.getWindowHandles();
  const targets = await getE2EBrowserTargetInfo().catch(() => []);
  const candidates = collectE2EWebDriverPageHandleCandidates(handles, targets);
  const fallback: E2ERendererBridgePreflightResult = {
    bridgeMethods: {},
    candidateHandles: candidates.map((candidate) => candidate.handle),
    currentHandle: await browser.getWindowHandle().catch(() => null),
    documentReadyState: null,
    handle: null,
    handles,
    hasSessionBridge: false,
    missingBridgeMethods: E2E_RENDERER_BRIDGE_REQUIRED_BRIDGE_METHODS,
    missingStateMethods: E2E_RENDERER_BRIDGE_REQUIRED_STATE_METHODS,
    ok: false,
    reason:
      handles.length === 0
        ? "renderer-handle-missing"
        : candidates.length === 0
          ? "renderer-page-handle-intersection-missing"
          : "renderer-url-missing",
    stateMethods: {},
    targets,
    url: null,
  };

  let latest = fallback;
  for (const candidate of candidates) {
    const handle = candidate.handle;
    try {
      await browser.switchToWindow(handle);
      const currentHandle = await browser.getWindowHandle().catch(() => null);
      if (currentHandle !== handle) {
        latest = {
          ...fallback,
          currentHandle,
          handle,
          reason: "renderer-handle-switch-mismatch",
        };
        continue;
      }
      const result = (await browser.execute(
        (requiredBridgeMethods, requiredStateMethods) => {
          const bridge = (
            window as typeof window & {
              __pixcodeSessionStoreE2E?: Record<string, unknown> & {
                getState?: () => Record<string, unknown>;
                setState?: (...args: unknown[]) => unknown;
                subscribe?: (...args: unknown[]) => unknown;
              };
            }
          ).__pixcodeSessionStoreE2E;
          const bridgeMethods = Object.fromEntries(
            requiredBridgeMethods.map((method) => [method, typeof bridge?.[method] === "function"]),
          ) as Record<string, boolean>;
          const missingBridgeMethods = requiredBridgeMethods.filter(
            (method) => !bridgeMethods[method],
          );
          const state =
            typeof bridge?.getState === "function"
              ? (() => {
                  try {
                    return bridge.getState?.() ?? null;
                  } catch {
                    return null;
                  }
                })()
              : null;
          const stateMethods = Object.fromEntries(
            requiredStateMethods.map((method) => [
              method,
              Boolean(state && typeof state[method] === "function"),
            ]),
          ) as Record<string, boolean>;
          const missingStateMethods = requiredStateMethods.filter(
            (method) => !stateMethods[method],
          );
          const url = window.location.href;
          const isRendererUrl = url.includes("/renderer/index.html");
          const hasSessionBridge = Boolean(bridge);
          const ok =
            isRendererUrl &&
            hasSessionBridge &&
            missingBridgeMethods.length === 0 &&
            missingStateMethods.length === 0;
          const reason = !isRendererUrl
            ? "renderer-url-missing"
            : !hasSessionBridge
              ? "session-bridge-missing"
              : missingBridgeMethods.length > 0
                ? "session-bridge-method-missing"
                : missingStateMethods.length > 0
                  ? "session-state-method-missing"
                  : "ok";

          return {
            bridgeMethods,
            documentReadyState: document.readyState,
            hasSessionBridge,
            missingBridgeMethods,
            missingStateMethods,
            ok,
            reason,
            stateMethods,
            url,
          };
        },
        E2E_RENDERER_BRIDGE_REQUIRED_BRIDGE_METHODS,
        E2E_RENDERER_BRIDGE_REQUIRED_STATE_METHODS,
      )) as Omit<
        E2ERendererBridgePreflightResult,
        "candidateHandles" | "currentHandle" | "handle" | "handles" | "targets"
      >;
      latest = {
        ...result,
        candidateHandles: fallback.candidateHandles,
        currentHandle,
        handle,
        handles,
        targets,
      };
      if (latest.ok || latest.url?.includes("/renderer/index.html")) {
        // Reason for repair: The automatic focus of the electron service also reads the handle; only after
        // Updates are allowed after double verification of the ChromeDriver handle table and the actual renderer URL.
        (
          browser.electron as typeof browser.electron & {
            windowHandle?: string;
          }
        ).windowHandle = handle;
        return latest;
      }
    } catch (error) {
      latest = {
        ...fallback,
        handle,
        reason: `renderer-preflight-execute-failed:${formatErrorMessage(error)}`,
      };
    }
  }

  return latest;
}

async function getE2EBrowserTargetInfo(): Promise<E2EBrowserTargetInfo[]> {
  const puppeteer = await browser.getPuppeteer();
  return puppeteer.targets().map((target) => ({
    id: (target as unknown as { _targetId?: string })._targetId ?? null,
    type: target.type(),
    url: target.url(),
  }));
}

function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return isProcessAliveError(error);
  }
}

function isProcessAliveError(error: unknown) {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: unknown }).code !== "ESRCH",
  );
}

function writeE2ECleanupWarning(message: string) {
  process.stderr.write(`[desktop-e2e-cleanup] ${message}\n`);
}

function formatErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function armE2ERunnerExitWatchdog(exitCode: number) {
  if (e2eRunnerExitWatchdog) {
    clearTimeout(e2eRunnerExitWatchdog);
  }

  // Reason for fix: After Electron and replay server are cleaned up, WDIO CLI may still be history
  // The handle is stuck, forming an orphan process such as conversation-session; normal exit will not trigger this trap.
  e2eRunnerExitWatchdog = setTimeout(() => {
    writeE2ECleanupWarning(
      `onComplete: forcing WDIO runner exit after ${E2E_RUNNER_FORCE_EXIT_TIMEOUT_MS}ms`,
    );
    process.exit(exitCode);
  }, E2E_RUNNER_FORCE_EXIT_TIMEOUT_MS);
  e2eRunnerExitWatchdog.unref?.();
}

function forceFinalizeE2ERunnerFromGuard() {
  writeE2ECleanupWarning(
    `finalization guard: onComplete did not start within ${E2E_RUNNER_FINALIZATION_GUARD_TIMEOUT_MS}ms`,
  );
  try {
    // Bug root cause: History full run silently exits 0 after 122 workers, onComplete has no
    // Write a summary. When guard times out, it first synchronizes and preserves the failure summary of existing NDJSON, and then performs best-effort cleanup.
    e2eReporter.writeSummary(1);
  } catch (error) {
    writeE2ECleanupWarning(
      `finalization guard: summary recovery failed: ${formatErrorMessage(error)}`,
    );
  }
  armE2ERunnerExitWatchdog(1);

  const cleanupKeepAlive = setInterval(() => {}, 1000);
  void (async () => {
    try {
      await stopUpstreamE2EHttp();
      await stopCodingPlanTeamMock();
      await stopCodingPlanUpgradeE2EMock();
      await stopRequestSecurityFixture();
      await stopModelContextBudgetConfigE2EMock();
      await stopDynamicWorkflowConfigE2EMock();
      await stopPluginCdnZipFixture();
      await cleanupE2EElectronProcesses("finalization-guard");
      // Failure to retain the diagnostic scene (same as onComplete-home condition): the guard path itself is the failure ending.
      if (process.env.PIXCODE_E2E_KEEP_HOME_ON_FAIL === "1") {
        console.warn(`[e2e] finalization guard keeping failure home: ${E2E_HOME_DIR}`);
      } else {
        await cleanupE2EDirectory("finalization-guard-home", E2E_HOME_DIR);
      }
      await cleanupE2EDirectory("finalization-guard-cache", E2E_RUN_CACHE_DIR);
    } catch (error) {
      writeE2ECleanupWarning(
        `finalization guard: emergency cleanup failed: ${formatErrorMessage(error)}`,
      );
    } finally {
      clearInterval(cleanupKeepAlive);
      process.exit(1);
    }
  })();
}

async function resetE2EHome(specs: string[] = []) {
  await removeE2EHomeWithRetry();
  mkdirSync(E2E_HOME_DIR, { recursive: true });
  // Copy the official plug-in cache first, and then write the fixtures of each spec to avoid overwriting the plug-in status written by the fixture itself.
  await installOfficialPluginCacheTemplate({
    homeDir: E2E_HOME_DIR,
    templateHome: E2E_OFFICIAL_PLUGIN_CACHE_TEMPLATE_HOME,
  });
  seedE2EStartupState(specs);
  await seedRemoteOnboardingFixture({
    // Marketing pop-ups grab the focus of first onboarding; the suite independently verifies pop-up delivery starting with accounts that have completed on-boarding.
    enabled:
      process.env.PIXCODE_E2E_REMOTE_PROFILE === "1" ||
      specs.some((spec) => spec.endsWith("ui-shell/marketing/marketing-touch-delivery.test.ts")),
    specs,
    appConfigDir: E2E_APP_CONFIG_DIR,
    userId: E2E_USER_PROFILE.id,
  });
  if (workerSpecsContain(specs, PROJECT_UPGRADE_ORDER_SPEC)) {
    await seedProjectUpgradeOrderFixture(E2E_HOME_DIR, E2E_APP_SETTINGS_FILE);
  }
  if (specs.some((spec) => spec.endsWith("sidebar-rich-content-performance.test.ts"))) {
    await seedSidebarRichContentFixture({
      cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
      e2eHomeDir: E2E_HOME_DIR,
      workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
    });
  }
  if (usesProviderReadinessColdStartFixture(specs) || usesGitReviewEntryFixture(specs)) {
    // SP13 The real task row and the openable task row must be preset at the same time before the Host opens tasks-index.
    // CLI session; temporary injection within the test will bypass the real task/service resolution link of the Header and status panel.
    await seedProviderReadinessHistoryFixture({
      cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
      e2eHomeDir: E2E_HOME_DIR,
      workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
    });
  }
  if (usesTaskIndexRowAuthorityFixture(specs)) {
    // Bug root cause: TSL23 must create a cold start state of "more persistent rows than session digest" before the Host opens tasks-index;
    // The before hook of spec is too late, so only this case is placed in the isolated HOME of beforeSession.
    await seedTaskIndexRowAuthorityFixture({
      cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
      e2eHomeDir: E2E_HOME_DIR,
      workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
    });
  }
  if (specs.some((spec) => spec.includes(TASK_TITLE_MARQUEE_SPEC))) {
    await seedTaskTitleMarqueeFixture({
      cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
      e2eHomeDir: E2E_HOME_DIR,
      workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
    });
  }
  if (specs.some((spec) => spec.includes("usage-stats-app-usage.test.ts"))) {
    await seedAppUsageE2EFixture({
      cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
      e2eHomeDir: E2E_HOME_DIR,
      workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
    });
  }
  seedE2EWorkerModelStreamConfig(specs);
  await seedE2EModelConfig(specs);
  seedE2EPluginCdnZipMarketplace(specs);
  seedE2EPluginMcpSkillInstalledPlugins(specs);
  seedE2EPluginMcpSkillState(specs);
  await seedE2EWorkspacePluginState(specs);
  await seedE2EBuiltinWorkspacePluginDisable(specs);
  seedE2EBuiltInSubagentModelOverrides(specs);
  seedE2ESubagentProfiles(specs);
  await seedE2EGitReviewEntryWorkspace(specs);
  seedE2EGitCommitDialogWorkspace(specs);
  if (
    specs.some((spec) => /conversation-session-history-first(?:-migration)?\.test\.ts$/.test(spec))
  ) {
    await seedSessionHistoryFirstFixture({
      cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
      e2eHomeDir: E2E_HOME_DIR,
      workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
      providerId: e2eProviderPreset.providerId,
      modelId: e2eProviderPreset.model,
      thoughtLevel: readE2EThoughtLevel(),
      legacyTitleHandoff: specs.some((spec) =>
        spec.endsWith("conversation-session-history-first-migration.test.ts"),
      ),
    });
  }
  if (specs.some((spec) => spec.includes(HOOKS_LIFECYCLE_SPEC))) {
    // The root cause of the bug: app-server has read the workspace config when spec's before hook is running;
    // Writing Hooks within the test can only change the settings page, but cannot change the current round of agent runtime. case-local fixture
    // It must be placed in the clean HOME stage of beforeSession to ensure that the first agent process is loaded immediately after cold start.
    await installHooksLifecycleFixture();
  }
  if (workerSpecsContain(specs, "conversation-session-stop-tool-results.test.ts")) {
    // Stop The recurring Hook must be placed before app-server reads the configuration for the first time; spec.before is later than warm-up.
    await installStopToolResultsFixture();
  }
  if (specs.some((spec) => spec.includes(HOOK_TRUST_SPEC))) {
    // Same as above: the workspace-level hook trust fixture must be installed before the first agent process is cold started.
    // Otherwise, the SessionStart soft access control will not take effect in the first turn (the pending banner premise of HK05).
    await installHookTrustFixture();
  }
  if (specs.some((spec) => spec.includes(HOOK_TRUST_WORKTREE_SPEC))) {
    // Same as above: The SessionStart soft access control of the source warehouse task relies on the submitted Hook and uncommitted script modifications before cold start.
    await installHookTrustWorktreeFixture();
  }
}

async function removeE2EHomeWithRetry() {
  for (let attempt = 0; attempt <= E2E_HOME_REMOVE_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      await rm(E2E_HOME_DIR, {
        force: true,
        maxRetries: process.platform === "win32" ? 3 : 1,
        recursive: true,
        retryDelay: 500,
      });
      return;
    } catch (error) {
      if (!isRetryableRemoveError(error) || attempt === E2E_HOME_REMOVE_RETRY_DELAYS_MS.length) {
        throw error;
      }
      // Reason for repair: Windows will temporarily retain the SQLite WAL/SHM file handle; first clean up the legacy Electron/host,
      // Back off and try again to avoid beforeSession failure due to slow app exit in the last round.
      await cleanupE2EElectronProcesses(`beforeSession-remove-home-attempt-${attempt + 1}`);
      await waitE2EDelay(E2E_HOME_REMOVE_RETRY_DELAYS_MS[attempt] ?? 0);
    }
  }
}

function isRetryableRemoveError(error: unknown) {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    ["EBUSY", "ENOTEMPTY", "EPERM"].includes(String((error as { code?: unknown }).code)),
  );
}

function seedE2EPluginCdnZipMarketplace(specs: string[] = []) {
  if (!shouldUsePluginCdnZipMarketplaceFixture(specs)) {
    return;
  }
  if (!pluginCdnZipFixtureServer) {
    throw new Error("Plugin CDN zip fixture server must start before seeding marketplace");
  }
  seedPluginCdnZipMarketplaceFixture({
    e2eHomeDir: E2E_HOME_DIR,
    server: pluginCdnZipFixtureServer,
    lastUpdated: resolvePluginCdnZipMarketplaceLastUpdated(specs),
    localCatalog: specs.some((spec) => spec.includes("agent-plugin-discovery.test.ts")),
  });
}

// Write the installed_plugins.json required by the plug-in MCP skill lifecycle spec.
// `~/.pixcode/cli/plugins/installed_plugins.json`; only if spec is hit and state != not-installed
// time execution. Note that storageRoot is `<home>/.pixcode` from the agent perspective, while pluginStorageRoot
// is `<home>/.pixcode/cli/plugins`, installed_plugins.json must fall under the latter to be
// bootstrap's `listInstalledPluginRecords(pluginStorageRoot)` reads (see
// `apps/pixcode-cli/packages/adapters/src/plugins/marketplace.ts:347`).
function seedE2EPluginMcpSkillInstalledPlugins(specs: string[] = []) {
  const state = resolvePluginMcpSkillState(specs);
  if (!state || state === "not-installed" || state === "workspace-root") return;
  const templateName =
    state === "installed-enabled"
      ? "installed-plugins.enabled.template.json"
      : "installed-plugins.disabled.template.json";
  const fixturePath = resolve(DESKTOP_DIR, "test/e2e/fixtures/plugin-mcp-skill", templateName);
  const pluginRoot = resolve(DESKTOP_DIR, "test/e2e/fixtures/plugin-mcp-skill/e2e-plugin-mcp-ping");
  // Reason for repair: If the backslash of the Windows path is directly spelled into the JSON string, it will become an illegal escape (such as `\U`).
  // After the installed_plugins.json parsing fails, the entire plug-in installation record is lost; it must be replaced by JSON string encoding.
  const template = readFileSync(fixturePath, "utf-8").replaceAll(
    '"__INSTALL_PATH__"',
    JSON.stringify(pluginRoot),
  );
  // pluginStorageRoot = <home>/.pixcode/cli/plugins
  const targetDir = resolve(E2E_STORAGE_ROOT, "cli/plugins");
  mkdirSync(targetDir, { recursive: true });
  writeFileSync(resolve(targetDir, "installed_plugins.json"), template, "utf-8");
}

function shouldSeedGitCommitDialogWorkspace(specs: string[] = []) {
  return specs.some((spec) => spec.includes(GIT_COMMIT_DIALOG_UI_FLOW_SPEC));
}

function seedE2EGitCommitDialogWorkspace(specs: string[] = []) {
  if (!shouldSeedGitCommitDialogWorkspace(specs)) {
    return;
  }

  const workspacePath = resolve(E2E_HOME_DIR, "PixCodeProject");
  mkdirSync(resolve(workspacePath, "src"), { recursive: true });
  writeFileSync(resolve(workspacePath, "README.md"), "Git commit dialog E2E workspace\n", "utf-8");
  runGitE2ECommand(workspacePath, ["init"]);
  runGitE2ECommand(workspacePath, ["checkout", "-B", "main"]);
  runGitE2ECommand(workspacePath, ["config", "user.name", "PixCode E2E"]);
  runGitE2ECommand(workspacePath, ["config", "user.email", "pixcode-e2e@example.com"]);
  runGitE2ECommand(workspacePath, ["add", "README.md"]);
  runGitE2ECommand(workspacePath, ["commit", "-m", "chore: seed git commit dialog e2e"]);
  runGitE2ECommand(workspacePath, ["branch", "e2e-target"]);

  writeFileSync(
    resolve(workspacePath, "src/staged-file.ts"),
    "export const stagedGitCommitDialogE2E = true;\n",
    "utf-8",
  );
  writeFileSync(
    resolve(workspacePath, "src/unstaged-file.ts"),
    "export const unstagedGitCommitDialogE2E = true;\n",
    "utf-8",
  );
  runGitE2ECommand(workspacePath, ["add", "src/staged-file.ts"]);
}

function runGitE2ECommand(cwd: string, args: string[]) {
  execFileSync("git", args, {
    cwd,
    env: process.env,
    stdio: "ignore",
  });
}

function seedE2EStartupState(specs: string[] = []) {
  mkdirSync(E2E_APP_CONFIG_DIR, { recursive: true });
  const useFreshConversationWorkspace = specs.some((spec) =>
    spec.includes("conversation-session-conversation-workspace.test.ts"),
  );
  const legacyDefaultProjectPath = resolve(E2E_HOME_DIR, "PixCodeProject");
  const agentWarmupFixture = AGENT_WARMUP_FIXTURE_SPECS.some((marker) =>
    workerSpecsContain(specs, marker),
  );
  const agentWarmupScenario = SMALL_AGENT_WARMUP_SPECS.some((marker) =>
    workerSpecsContain(specs, marker),
  )
    ? SMALL_AGENT_WARMUP_SCENARIO
    : PASSIVE_AGENT_STARTUP_SCENARIO;
  // Default workspace + dormant workspace coexisting startup state: model regression gap spec and Agent tab residual guest spec
  // You need to run the conversation in the legacy default workspace, and then switch to another restored workspace through the sidebar.
  const defaultPlusDormantWorkspacesFixture = [
    MODEL_PROVIDER_REGRESSION_GAPS_SPEC,
    BROWSER_USE_AGENT_TAB_CLOSED_RESIDUAL_GUEST_SPEC,
  ].some((marker) => workerSpecsContain(specs, marker));
  const passiveWorkspacePaths = agentWarmupFixture
    ? seedPassiveAgentStartupWorkspaces(E2E_HOME_DIR, agentWarmupScenario.workspaceCount)
    : [];
  if (defaultPlusDormantWorkspacesFixture) {
    // Model regression gap spec requires both dormant workspace switching and legacy default workspace
    // For provider/replay helper initialization; both are put into the same lastWorkspaceSession to avoid
    // The test is directly injected into the workspace, bypassing the user-visible sidebar entrance.
    mkdirSync(legacyDefaultProjectPath, { recursive: true });
  }
  if (!useFreshConversationWorkspace && !agentWarmupFixture) {
    // The existing E2E mostly uses an open project as the frontend; the first launch of the product has been changed to conversation.
    // Test baselines to explicitly seed project sessions to avoid mistaking "old case fixtures" for new user default behavior.
    mkdirSync(legacyDefaultProjectPath, { recursive: true });
  }
  const now = Date.now();
  const codingPlanTeamSpec = shouldUseCodingPlanTeamMock(specs);
  const codingPlanUpgradeE2E = isCodingPlanUpgradeE2E(specs);
  const oauthCredentialRecoverySpec = isOAuthCredentialRecoverySpec(specs);
  const jwtExpiryReauthenticationSpec = isJwtExpiryReauthenticationSpec(specs);
  const subagentLoginCatalogStaleSpec = isSubagentCodingPlanLoginCatalogStaleSpec(specs);
  const builtInSubagentModelOverridesSpec = isBuiltInSubagentModelSelectionOverridesSpec(specs);
  const providerReadinessColdStartFixture = usesProviderReadinessColdStartFixture(specs);
  const shouldUseAccountMockAuth = codingPlanTeamSpec || codingPlanUpgradeE2E;
  const authProviderId = E2E_AUTH_PROVIDER_ID;
  writeFileSync(
    E2E_APP_SETTINGS_FILE,
    JSON.stringify(
      {
        providerFamilyDomain: "pixcode",
        providerFamilyDomainMigrated: true,
        providerFamilyDomainUpdatedAt: now,
        ...(defaultPlusDormantWorkspacesFixture
          ? {
              recentProjects: [legacyDefaultProjectPath, ...passiveWorkspacePaths],
              lastWorkspaceSession: [legacyDefaultProjectPath, ...passiveWorkspacePaths].map(
                (workspacePath) => ({
                  kind: "local" as const,
                  workspacePath,
                  workspacePurpose: "project" as const,
                }),
              ),
              lastActiveTabIndex: 0,
            }
          : agentWarmupFixture
            ? {
                recentProjects: passiveWorkspacePaths,
                lastWorkspaceSession: passiveWorkspacePaths.map((workspacePath) => ({
                  kind: "local" as const,
                  workspacePath,
                  workspacePurpose: "project" as const,
                })),
                lastActiveTabIndex: agentWarmupScenario.activeWorkspaceIndex,
              }
            : !useFreshConversationWorkspace
              ? {
                  lastWorkspaceSession: [
                    {
                      kind: "local",
                      workspacePath: legacyDefaultProjectPath,
                      workspacePurpose: "project",
                    },
                  ],
                  lastActiveTabIndex: 0,
                }
              : {}),
        ...(shouldSeedGuideInteractionBehavior(specs)
          ? {
              // Reproduction related to steer requires entering guide mode from the initial settings of the current worker;
              // If you change setting.json during operation, it will be overwritten by the app startup state, causing the queue to still run.
              pixcodeInteractionBehavior: "guide",
            }
          : {}),
        // "Sub-agent always runs in the background" is enabled by default. The playback of existing use cases is recorded in the old form (Agent can be in the foreground,
        // tools section with run_in_background), it is turned off uniformly here; the turned-on state is reserved for product defaults by special use cases.
        ...(workerSpecsContain(specs, AGENT_ALWAYS_BACKGROUND_SPEC)
          ? {}
          : { agentAlwaysBackgroundEnabled: false }),
        providerFamilyConnectionSelections: {},
        ...(upstreamCaptureProxy
          ? {
              // Reason for repair: The agent sub-process only trusts the explicit agent configuration on the settings page and does not read it.
              // Standard HTTPS_PROXY in the WDIO process; capture mode must be preset here to capture real requests.
              httpProxy: upstreamCaptureProxy.proxyUrl,
              httpProxyCaCertPath: upstreamCaptureProxy.caCertPath,
              httpProxyNoProxy: DEFAULT_E2E_NETWORK_CAPTURE_NO_PROXY,
            }
          : {}),
      },
      null,
      2,
    ),
    "utf-8",
  );
  writeFileSync(
    E2E_APP_CREDENTIALS_FILE,
    JSON.stringify(
      // Reason: The anonymous callback failure use case does not require fake JWT; the 401 expiration confirmation layer will block the tested login entrance.
      providerReadinessColdStartFixture ||
        workerSpecsContain(specs, "oauth-login-failure-cancel.test.ts")
        ? {}
        : // Bug root cause: I20 does not verify account login, but sows fake PixCode JWT; bypass request with account identity
          // It will be sent to the real control surface, 401 will then pop up the login expiration dialog box and block the target interaction.
          // This case only retains local Provider playback and does not inject irrelevant account identities.
          builtInSubagentModelOverridesSpec
          ? {}
          : subagentLoginCatalogStaleSpec
            ? {}
            : oauthCredentialRecoverySpec
              ? createCorruptOAuthCredentialSeed(authProviderId)
              : jwtExpiryReauthenticationSpec
                ? createExpiredJwtOAuthCredentialSeed(authProviderId)
                : createE2EStartupCredentialSeed({
                    specs,
                    accountMock: codingPlanTeamSpec || codingPlanUpgradeE2E,
                    remoteProfile: process.env.PIXCODE_E2E_REMOTE_PROFILE === "1",
                    legacyAuthToken: E2E_AUTH_TOKEN,
                    restoredOAuthCredentials: {
                      "oauth:active_provider": authProviderId,
                      // The account mock only covers the selected family; entraining another fake account will access the real control plane that has not been taken over.
                      [`oauth:${authProviderId}:access_token`]: E2E_AUTH_TOKEN,
                      [`oauth:${authProviderId}:user_info`]: JSON.stringify(E2E_USER_PROFILE),
                      pixcodejwttoken: E2E_AUTH_TOKEN,
                    },
                  }),
      null,
      2,
    ),
    "utf-8",
  );
  if (workerSpecsContain(specs, "credential-store-recovery.test.ts")) {
    // The container recovery project can only inject corrupted bytes into the isolated HOME and cannot reuse real user credentials.
    writeFileSync(E2E_APP_CREDENTIALS_FILE, '{"bot:fixture":"synthetic",', "utf8");
  }
}

function isOAuthCredentialRecoverySpec(specs: string[] = []) {
  return (
    workerSpecsContain(specs, OAUTH_CREDENTIAL_RECOVERY_SPEC) ||
    workerSpecsContain(specs, "credential-store-recovery.test.ts")
  );
}

function isJwtExpiryReauthenticationSpec(specs: string[] = []) {
  return workerSpecsContain(specs, JWT_EXPIRY_REAUTHENTICATION_SPEC);
}

function isSubagentCodingPlanLoginCatalogStaleSpec(specs: string[] = []) {
  return workerSpecsContain(specs, SUBAGENT_CODING_PLAN_LOGIN_CATALOG_STALE_SPEC);
}

function usesProviderReadinessColdStartFixture(specs: string[] = []) {
  return (
    workerSpecsContain(specs, PROVIDER_READINESS_AGENT_STARTUP_SPEC) ||
    workerSpecsContain(specs, WINDOWS_AGENT_METRIC_PROBE_ABSENCE_SPEC)
  );
}

function usesContextWindowColdResumeFixture(specs: string[] = []) {
  return workerSpecsContain(specs, CONTEXT_WINDOW_COLD_RESUME_SPEC);
}

function usesTaskIndexRowAuthorityFixture(specs: string[] = []) {
  return workerSpecsContain(specs, TASK_INDEX_ROW_AUTHORITY_SPEC);
}

function usesGitReviewEntryFixture(specs: string[] = []) {
  return workerSpecsContain(specs, GIT_REVIEW_ENTRY_SPEC);
}

async function seedE2EGitReviewEntryWorkspace(specs: string[] = []) {
  if (!usesGitReviewEntryFixture(specs)) return;

  const workspacePath = resolve(E2E_HOME_DIR, "PixCodeProject");
  const caseRoot = resolve(workspacePath, ".pixcode-e2e/conversation-session-git-review-entry");
  await mkdir(caseRoot, { recursive: true });
  await runGitReviewEntryCommand(workspacePath, ["init"]);
  await runGitReviewEntryCommand(workspacePath, ["checkout", "-B", "main"]);
  await writeFile(
    resolve(caseRoot, "status-panel-review.txt"),
    "status panel Git review e2e fixture\n",
    "utf8",
  );
}

async function runGitReviewEntryCommand(cwd: string, args: string[]) {
  await execFileAsync(process.env.PIXCODE_GIT_BINARY?.trim() || "git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
}

function createCorruptOAuthCredentialSeed(authProviderId: string): Record<string, string> {
  const corruptEncryptedValue = "enc:v1:bad.bad.bad";
  const corruptTokenProvider = process.env.PIXCODE_E2E_CORRUPT_OAUTH_TOKEN_PROVIDER;
  if (corruptTokenProvider === E2E_AUTH_PROVIDER_ID) {
    // Damage to the business token has bypassed the decryption and cleanup of startup recovery; this path can only be isolated if the shared JWT and data are normal.
    return {
      "oauth:active_provider": corruptTokenProvider,
      [`oauth:${corruptTokenProvider}:access_token`]: corruptEncryptedValue,
      [`oauth:${corruptTokenProvider}:refresh_token`]: "stale-refresh-token",
      [`oauth:${corruptTokenProvider}:user_info`]: JSON.stringify({
        id: "e2e-user",
        username: "Fixture User",
        displayName: "Fixture User",
      }),
      pixcodejwttoken: "e2e-valid-opaque-jwt",
      "bot:e2e:credential": "e2e-independent-bot-token",
    };
  }
  return {
    // Bugfix: This spec requires a cold start to reproduce the online state of "ciphertext exists but the current machine cannot decrypt it";
    // Simply damaging the active provider is enough to trigger OAuth session cleanup and verify that the user can still see the login entry.
    "oauth:active_provider": corruptEncryptedValue,
    [`oauth:${authProviderId}:access_token`]: "stale-access-token",
    [`oauth:${authProviderId}:refresh_token`]: "stale-refresh-token",
    [`oauth:${authProviderId}:user_info`]: JSON.stringify(E2E_USER_PROFILE),
    pixcodejwttoken: "stale-pixcode-jwt-token",
    "bot:e2e:credential": "e2e-independent-bot-token",
  };
}

function createExpiredJwtOAuthCredentialSeed(authProviderId: string): Record<string, string> {
  return {
    "oauth:active_provider": authProviderId,
    [`oauth:${authProviderId}:access_token`]: "expired-session-access-token",
    [`oauth:${authProviderId}:refresh_token`]: "expired-session-refresh-token",
    [`oauth:${authProviderId}:user_info`]: JSON.stringify(E2E_USER_PROFILE),
    // Bug regression fixture: exp=1 is explicitly earlier than any test run time; the client only parses exp,
    // The signature of this local test JWT is not verified.
    pixcodejwttoken: "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJleHAiOjF9.e2e",
  };
}

function isCodingPlanUpgradeE2E(specs: string[] = []) {
  return resolveCodingPlanUpgradeMockScenario(specs) !== null;
}

function shouldSeedGuideInteractionBehavior(specs: string[] = []) {
  return specs.some(
    (arg) =>
      arg.includes("conversation-session-running-guide-steer.test.ts") ||
      arg.includes("conversation-session-background-guide-steer.test.ts"),
  );
}

// Spec name of plug-in MCP skill life cycle spec → seed state mapping.
// State A does not write any plugin records; State B is loaded and enabled; State C is loaded but passed
// `config.json#plugins.enabledPlugins[id] = false` off. Reading order:
// PIXCODE_E2E_PLUGIN_MCP_SKILL_STATE environment variable > spec filename convention.
const PLUGIN_MCP_SKILL_SPEC_PATTERN =
  /conversation-session-plugin-mcp-skill-(not-installed|installed-enabled|installed-disabled|workspace-enabled|workspace-disabled|workspace-inherited|workspace-isolation|workspace-root|workspace-freeze)\.test\.ts/u;
const PLUGIN_MCP_SKILL_STATES = new Set([
  "not-installed",
  "installed-enabled",
  "installed-disabled",
  "workspace-enabled",
  "workspace-disabled",
  "workspace-inherited",
  "workspace-isolation",
  "workspace-root",
  "workspace-freeze",
]);

function resolvePluginMcpSkillState(
  specs: string[] = [],
):
  | "not-installed"
  | "installed-enabled"
  | "installed-disabled"
  | "workspace-enabled"
  | "workspace-disabled"
  | "workspace-inherited"
  | "workspace-isolation"
  | "workspace-root"
  | "workspace-freeze"
  | null {
  const envState = process.env.PIXCODE_E2E_PLUGIN_MCP_SKILL_STATE?.trim();
  if (envState && PLUGIN_MCP_SKILL_STATES.has(envState)) {
    return envState as Exclude<ReturnType<typeof resolvePluginMcpSkillState>, null>;
  }
  for (const arg of specs) {
    // The live skill directory use case has the same prerequisites as WPL-008: plugin installed, user and workspace configuration enabled.
    if (
      arg.includes("conversation-session-plugin-resident-freeze-cold-resume.test.ts") ||
      arg.includes("conversation-session-plugin-skill-live-catalog.test.ts")
    ) {
      return "workspace-freeze";
    }
    const match = arg.match(PLUGIN_MCP_SKILL_SPEC_PATTERN);
    if (match && match[1]) {
      return match[1] as
        | "not-installed"
        | "installed-enabled"
        | "installed-disabled"
        | "workspace-enabled"
        | "workspace-disabled"
        | "workspace-inherited"
        | "workspace-isolation"
        | "workspace-root"
        | "workspace-freeze";
    }
  }
  return null;
}

// State A does not require writing any files; B/C only requires fixtures.
// This section must be called after `seedUpstreamE2EModelConfig` because it needs to patch
// We just wrote `~/.pixcode/cli/config.json`, put `plugins.enabledPlugins[id]`
// Set to false to mean "installed but closed".
function seedE2EPluginMcpSkillState(specs: string[] = []) {
  const state = resolvePluginMcpSkillState(specs);
  if (!state || state === "not-installed" || state.startsWith("workspace-")) return;
  const configPath = resolve(E2E_CLI_CONFIG_DIR, "config.json");
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(readFileSync(configPath, "utf-8")) as Record<string, unknown>;
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !("code" in error) ||
      (error as { code?: string }).code !== "ENOENT"
    ) {
      throw error;
    }
  }

  const plugins = (config.plugins as Record<string, unknown> | undefined) ?? {};
  const enabledPlugins = (plugins.enabledPlugins as Record<string, boolean> | undefined) ?? {};
  const pluginId = "e2e-plugin-mcp-ping@e2e-fixture";
  // Bugfix: installed plugin defaultEnabled=false when candidate is constructed (see
  // apps/pixcode-cli/packages/adapters/src/plugins/index.ts:resolveCandidates);
  // resolveEnabled is determined using `config.enabledPlugins[id] ?? defaultEnabled`,
  // Therefore, the enabled state must be explicitly written as true, and cannot just "delete the field".
  if (state === "installed-disabled") {
    enabledPlugins[pluginId] = false;
  } else {
    enabledPlugins[pluginId] = true;
  }
  plugins.enabledPlugins = enabledPlugins;
  config.plugins = plugins;
  writeFileSync(configPath, JSON.stringify(config, null, 2), "utf-8");
}

// Provider Registry no longer writes CLI config; plugin fixtures must explicitly create their own config and cannot rely on model initialization side effects.
async function readOptionalE2ECliConfig(path: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return {};
    throw error;
  }
}

async function seedE2EWorkspacePluginState(specs: string[] = []) {
  const state = resolvePluginMcpSkillState(specs);
  if (!state?.startsWith("workspace-")) return;

  const workspacePath = resolve(E2E_HOME_DIR, "PixCodeProject");
  const userConfigPath = resolve(E2E_CLI_CONFIG_DIR, "config.json");
  const workspaceConfigPath = resolve(workspacePath, ".pixcode", "config.json");
  const pluginId = "e2e-plugin-mcp-ping@e2e-fixture";
  const pluginRoot = resolve(DESKTOP_DIR, "test/e2e/fixtures/plugin-mcp-skill/e2e-plugin-mcp-ping");
  await mkdir(resolve(workspacePath, ".pixcode"), { recursive: true });
  const userConfig = await readOptionalE2ECliConfig(userConfigPath);
  const userPlugins = (userConfig.plugins as Record<string, unknown> | undefined) ?? {};
  const userEnabledPlugins =
    (userPlugins.enabledPlugins as Record<string, boolean> | undefined) ?? {};
  const userOptions =
    (userPlugins.options as Record<string, Record<string, unknown>> | undefined) ?? {};
  userEnabledPlugins[pluginId] = state !== "workspace-isolation";
  userOptions[pluginId] = {
    label: "user-label",
    secret: "E2E_USER_PLUGIN_SECRET",
  };
  userPlugins.enabledPlugins = userEnabledPlugins;
  userPlugins.options = userOptions;
  userConfig.plugins = userPlugins;
  await mkdir(E2E_CLI_CONFIG_DIR, { recursive: true });
  await writeFile(userConfigPath, JSON.stringify(userConfig, null, 2), "utf-8");

  const workspaceEnabledPlugins =
    state === "workspace-inherited"
      ? {}
      : {
          [pluginId]:
            state === "workspace-enabled" ||
            state === "workspace-isolation" ||
            state === "workspace-root" ||
            state === "workspace-freeze",
        };
  const workspaceDirs = state === "workspace-root" ? [pluginRoot] : undefined;
  await writeFile(
    workspaceConfigPath,
    JSON.stringify(
      {
        plugins: {
          ...(workspaceDirs ? { dirs: workspaceDirs } : {}),
          enabledPlugins: workspaceEnabledPlugins,
          options: {
            [pluginId]: {
              label: "workspace-label",
              secret: "E2E_WORKSPACE_PLUGIN_SECRET",
            },
          },
        },
      },
      null,
      2,
    ),
    "utf-8",
  );

  if (state === "workspace-isolation") {
    await mkdir(resolve(E2E_HOME_DIR, "WorkspaceB"), { recursive: true });
  }
}

async function seedE2EBuiltinWorkspacePluginDisable(specs: string[] = []) {
  if (
    !specs.some((spec) =>
      spec.includes("conversation-session-plugin-builtin-workspace-disable.test.ts"),
    )
  ) {
    return;
  }

  const pluginId = "skill-creator@pixcode-plugins-official";
  const workspaceA = resolve(E2E_HOME_DIR, "PixCodeProject");
  const workspaceB = resolve(E2E_HOME_DIR, "WorkspaceB");
  const userConfig = await readOptionalE2ECliConfig(E2E_CLI_CONFIG_FILE);
  const userPlugins = (userConfig.plugins as Record<string, unknown> | undefined) ?? {};
  const enabledPlugins = (userPlugins.enabledPlugins as Record<string, boolean> | undefined) ?? {};
  const options =
    (userPlugins.options as Record<string, Record<string, unknown>> | undefined) ?? {};
  enabledPlugins[pluginId] = true;
  options[pluginId] = { e2e: "preserve-user-option" };
  userPlugins.enabledPlugins = enabledPlugins;
  userPlugins.options = options;
  userConfig.plugins = userPlugins;
  await mkdir(E2E_CLI_CONFIG_DIR, { recursive: true });
  await writeFile(E2E_CLI_CONFIG_FILE, `${JSON.stringify(userConfig, null, 2)}\n`, "utf-8");

  await mkdir(resolve(workspaceA, ".pixcode"), { recursive: true });
  await mkdir(workspaceB, { recursive: true });
  await writeFile(
    resolve(workspaceA, ".pixcode", "config.json"),
    `${JSON.stringify(
      {
        plugins: {
          enabledPlugins: {
            [pluginId]: false,
          },
        },
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );

  const pluginDataDir = resolve(E2E_CLI_CONFIG_DIR, "plugins", "data", pluginId);
  await mkdir(pluginDataDir, { recursive: true });
  await writeFile(
    resolve(pluginDataDir, "state.json"),
    `${JSON.stringify({ marker: "preserve-user-data" }, null, 2)}\n`,
    "utf-8",
  );
}

async function seedE2EModelConfig(specs: string[] = []) {
  if (usesContextWindowColdResumeFixture(specs)) {
    await seedContextWindowColdResumeModelConfig();
    return;
  }
  await seedUpstreamE2EModelConfig(specs);
  await seedModelOutputTokenProviders(specs);
}

interface ModelOutputTokenProviderSeed {
  apiFormat?: "openai-chat-completions" | "openai-responses";
  id: string;
  kind?: "openai" | "openai-compatible";
  models: Array<{
    contextWindow: number;
    id: string;
    limitOutput?: number;
    maxOutputTokens?: number;
  }>;
  name: string;
  supportedFormat?: "openai" | "responses";
}

function seedE2EWorkerModelStreamConfig(specs: string[] = []) {
  const modelStreamIdleTimeoutMs = resolveE2EWorkerModelStreamIdleTimeoutMs(specs);
  if (modelStreamIdleTimeoutMs === undefined) return;
  mkdirSync(E2E_CLI_CONFIG_DIR, { recursive: true });
  writeFileSync(
    E2E_CLI_CONFIG_FILE,
    JSON.stringify({ modelStream: { idleTimeoutMs: modelStreamIdleTimeoutMs } }, null, 2),
    "utf-8",
  );
}

async function seedModelOutputTokenProviders(specs: string[] = []) {
  const providerSeeds: ModelOutputTokenProviderSeed[] = [];
  if (specs.some((spec) => spec.includes(MODEL_OUTPUT_TOKEN_BUDGET_SPEC))) {
    providerSeeds.push({
      id: "output-token-budget-e2e",
      models: [
        { contextWindow: 128_000, id: "otb-default" },
        { contextWindow: 128_000, id: "otb-16k", limitOutput: 16_000 },
        { contextWindow: 128_000, id: "otb-64k", maxOutputTokens: 64_000 },
        { contextWindow: 128_000, id: "otb-runtime-refresh" },
      ],
      name: "Output Token Budget E2E",
    });
  }
  if (specs.some((spec) => spec.includes(MODEL_OUTPUT_TOKEN_PREFLIGHT_SPEC))) {
    providerSeeds.push({
      id: "output-token-preflight-e2e",
      models: [
        {
          contextWindow: 128_000,
          id: "otb-preflight-64k",
          limitOutput: 64_000,
        },
        {
          contextWindow: 64_000,
          id: "otb-preflight-smoke-64k-48k",
          limitOutput: 48_000,
        },
        {
          contextWindow: 200_000,
          id: "otb-preflight-smoke-200k-128k",
          limitOutput: 128_000,
        },
      ],
      name: "Output Token Preflight E2E",
    });
  }
  if (specs.some((spec) => spec.includes(OUTPUT_LIMIT_CONTINUE_MARKDOWN_PROTOCOLS_SPEC))) {
    providerSeeds.push(
      {
        id: "otc-protocol-chat",
        models: [{ contextWindow: 128_000, id: "otc-protocol-chat" }],
        name: "OTC Chat Completions E2E",
      },
      {
        apiFormat: "openai-responses",
        id: "otc-protocol-responses",
        kind: "openai",
        models: [{ contextWindow: 128_000, id: "otc-protocol-responses" }],
        name: "OTC Responses API E2E",
        supportedFormat: "responses",
      },
    );
  }
  if (providerSeeds.length === 0) {
    return;
  }

  const apiKey =
    upstreamE2EHttpMode === "replay"
      ? E2E_PROVIDER_REPLAY_API_KEY
      : (process.env.E2E_PROVIDER_API_KEY?.trim() ?? "");
  if (!apiKey || apiKey === "xxx") {
    throw new Error("Output-token E2E is missing an available provider API Key");
  }
  const appProviders = providerSeeds.map(
    (provider): PersonalProviderConfigSeed => ({
      // OTC11 explicitly verifies both protocols; Responses seed cannot be overridden into Chat Completions.
      apiFormat: provider.apiFormat ?? "openai-chat-completions",
      apiKey,
      baseURL: upstreamE2EBaseUrl,
      enabled: true,
      id: provider.id,
      label: provider.name,
      models: provider.models.map((model) => ({
        contextWindow: model.contextWindow,
        id: model.id,
        ...(model.maxOutputTokens === undefined && model.limitOutput === undefined
          ? {}
          : { maxOutputTokens: model.maxOutputTokens ?? model.limitOutput }),
      })),
    }),
  );
  for (const provider of appProviders) {
    await seedPersonalProviderConfig(E2E_APP_PROVIDER_CONFIG_FILE, provider);
  }
}

async function seedContextWindowColdResumeModelConfig() {
  const apiKey =
    upstreamE2EHttpMode === "replay"
      ? E2E_PROVIDER_REPLAY_API_KEY
      : (process.env.E2E_PROVIDER_API_KEY?.trim() ?? "");
  if (!apiKey || apiKey === "xxx") {
    throw new Error("context-window cold-resume is missing an available provider API Key");
  }
  const provider: PersonalProviderConfigSeed = {
    id: CONTEXT_WINDOW_COLD_RESUME_PROVIDER_ID,
    label: CONTEXT_WINDOW_COLD_RESUME_PROVIDER_NAME,
    baseURL: upstreamE2EBaseUrl,
    apiFormat: "openai-chat-completions",
    apiKey,
    enabled: true,
    models: [
      {
        id: CONTEXT_WINDOW_COLD_RESUME_MODEL_ID,
        contextWindow: CONTEXT_WINDOW_COLD_RESUME_MAX_TOKENS,
        maxOutputTokens: CONTEXT_WINDOW_COLD_RESUME_MAX_OUTPUT_TOKENS,
      },
    ],
  };
  await seedPersonalProviderConfig(E2E_APP_PROVIDER_CONFIG_FILE, provider);
  mkdirSync(E2E_APP_CONFIG_DIR, { recursive: true });
  await seedPersonalDefaultModelSelection(E2E_APP_PROVIDER_CONFIG_FILE, {
    providerId: CONTEXT_WINDOW_COLD_RESUME_PROVIDER_ID,
    modelId: CONTEXT_WINDOW_COLD_RESUME_MODEL_ID,
  });
}

function isSubagentProviderRegistryColdStartSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(SUBAGENT_PROVIDER_REGISTRY_COLD_START_SPEC));
}

function isBuiltInSubagentModelSelectionOverridesSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(BUILT_IN_SUBAGENT_MODEL_OVERRIDES_SPEC));
}

function isSettingsSubagentCreateEditPersistenceSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(SETTINGS_SUBAGENT_CREATE_EDIT_PERSISTENCE_SPEC));
}

function isSubagentRuntimeCatalogReasoningSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(SUBAGENT_RUNTIME_CATALOG_REASONING_SPEC));
}

function isOffPeakSubagentModelInheritanceSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(OFFPEAK_SUBAGENT_MODEL_INHERITANCE_SPEC));
}

function isOffPeakInvalidTicketSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(OFFPEAK_INVALID_TICKET_SPEC));
}

function isModelProviderPlanSurfaceSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(MODEL_PROVIDER_PLAN_SURFACE_SPEC));
}

function isToolErrorSurfaceSpec(specs: string[] = []) {
  return specs.some((spec) => spec.includes(TOOL_ERROR_SURFACE_SPEC));
}

function seedE2EBuiltInSubagentModelOverrides(specs: string[] = []) {
  const builtInModelSelectionOverridesSpec = isBuiltInSubagentModelSelectionOverridesSpec(specs);
  const runtimeCatalogSpec = isSubagentRuntimeCatalogReasoningSpec(specs);
  const offPeakSubagentModelInheritanceSpec = isOffPeakSubagentModelInheritanceSpec(specs);
  if (
    !builtInModelSelectionOverridesSpec &&
    !runtimeCatalogSpec &&
    !offPeakSubagentModelInheritanceSpec
  ) {
    return;
  }

  // Bug root cause: browser.reloadSession() will trigger beforeSession again. If this is unconditionally rewritten,
  // Testing the structured selection just saved through the settings page will be overwritten by the initial fixture before cold start.
  // What makes "cold recovery" actually verify is the seed, not the user persistence result. The disk is placed when the initial HOME is empty.
  if (existsSync(E2E_AGENTS_STATE_FILE)) {
    return;
  }

  const overrideSelection = runtimeCatalogSpec
    ? {
        providerId: SUBAGENT_RUNTIME_CATALOG_PROVIDER_ID,
        modelId: SUBAGENT_RUNTIME_CATALOG_MODEL,
      }
    : {
        providerId: E2E_PROVIDER_ALTERNATE_PROVIDER_ID,
        modelId: E2E_PROVIDER_SECONDARY_MODEL,
      };
  const initialGeneralPurposeSelection =
    runtimeCatalogSpec || offPeakSubagentModelInheritanceSpec
      ? overrideSelection
      : {
          providerId: e2eProviderPreset.providerId,
          modelId: e2eProviderPreset.model,
        };
  mkdirSync(E2E_APP_CONFIG_DIR, { recursive: true });
  writeFileSync(
    E2E_AGENTS_STATE_FILE,
    JSON.stringify(
      {
        builtInModelSelectionOverrides: {
          Explore: {
            ...overrideSelection,
            ...(builtInModelSelectionOverridesSpec || runtimeCatalogSpec
              ? { options: { reasoningLevel: "invalid-e2e" } }
              : {}),
          },
          "general-purpose": {
            ...initialGeneralPurposeSelection,
            ...(runtimeCatalogSpec ? { options: { reasoningLevel: "high" } } : {}),
          },
        },
        disabledAgentIds: [],
      },
      null,
      2,
    ),
    "utf-8",
  );
}

function seedE2ESubagentProfiles(specs: string[] = []) {
  if (
    specs.some((spec) =>
      /(?:conversation-session-subagent-cross-host|settings-subagent-create-edit-persistence|plugin-subagent-override-cold)\.test\.ts$/.test(
        spec,
      ),
    )
  ) {
    // The built-in documentation plugin no longer provides subagent (visual-judge has been removed); the plugin subagent overrides/clears coverage scenarios
    // Uniformly use its own inheritance model fixture plug-in.
    const pluginDir = resolve(E2E_STORAGE_ROOT, "cli/plugins");
    mkdirSync(pluginDir, { recursive: true });
    writeFileSync(
      resolve(pluginDir, "installed_plugins.json"),
      JSON.stringify({
        version: 1,
        plugins: [
          {
            id: "e2e-subagent-refresh@e2e-fixture",
            name: "e2e-subagent-refresh",
            marketplace: "e2e-fixture",
            version: "1.0.0",
            installPath: resolve(DESKTOP_DIR, "test/e2e/fixtures/subagent-refresh-plugin"),
            installedAt: "2026-09-18T00:00:00.000Z",
            updatedAt: "2026-09-18T00:00:00.000Z",
            scope: "user",
          },
        ],
      }),
    );
    const config = existsSync(E2E_CLI_CONFIG_FILE)
      ? JSON.parse(readFileSync(E2E_CLI_CONFIG_FILE, "utf8"))
      : {};
    config.plugins = {
      ...config.plugins,
      enabledPlugins: {
        ...config.plugins?.enabledPlugins,
        "e2e-subagent-refresh@e2e-fixture": true,
      },
    };
    writeFileSync(E2E_CLI_CONFIG_FILE, JSON.stringify(config));
  }
  const profileEntries: Array<{ content: string; name: string }> = [];

  if (isBuiltInSubagentModelSelectionOverridesSpec(specs)) {
    profileEntries.push({
      name: SUBAGENT_REASONING_AGENT_NAME,
      content: `---
name: ${SUBAGENT_REASONING_AGENT_NAME}
description: E2E custom subagent for reasoning effort persistence coverage.
model: custom:${E2E_PROVIDER_ALTERNATE_PROVIDER_ID}:${E2E_PROVIDER_SECONDARY_MODEL}
thoughtLevel: invalid-e2e
tools: Read
maxTurns: 1
---
You are the E2E reasoning reviewer. Reply only with the requested marker.
`,
    });
  }

  if (isSubagentRuntimeCatalogReasoningSpec(specs)) {
    profileEntries.push({
      name: SUBAGENT_RUNTIME_CATALOG_AGENT_NAME,
      content: `---
name: ${SUBAGENT_RUNTIME_CATALOG_AGENT_NAME}
description: E2E custom subagent for runtime reasoning catalog coverage.
model: custom:${SUBAGENT_RUNTIME_CATALOG_PROVIDER_ID}:${SUBAGENT_RUNTIME_CATALOG_MODEL}
thoughtLevel: invalid-e2e
tools: Read
maxTurns: 1
---
You are the E2E Claude catalog reviewer. Reply only with the requested marker.
`,
    });
  }

  if (isSubagentProviderRegistryColdStartSpec(specs)) {
    profileEntries.push({
      name: SUBAGENT_PROVIDER_REGISTRY_AGENT_NAME,
      content: `---
name: ${SUBAGENT_PROVIDER_REGISTRY_AGENT_NAME}
description: E2E subagent bound to an alternate provider for cold-start registry sync reproduction.
model: custom:${E2E_PROVIDER_ALTERNATE_PROVIDER_ID}:${E2E_PROVIDER_SECONDARY_MODEL}
thoughtLevel: high
tools: Read
maxTurns: 1
---
You are the E2E provider registry reviewer. Reply only with the requested marker.
`,
    });
  }

  if (isOffPeakSubagentModelInheritanceSpec(specs)) {
    profileEntries.push(
      {
        name: "Code Search",
        content: `---
name: Code Search
description: E2E custom foreground subagent with an explicit alternate provider model.
model: custom:${E2E_PROVIDER_ALTERNATE_PROVIDER_ID}:${E2E_PROVIDER_SECONDARY_MODEL}
tools: Read
maxTurns: 1
---
You are the E2E Code Search reviewer. Reply only with the requested marker.
`,
      },
      {
        name: "E2E OffPeak Inherit Reviewer",
        content: `---
name: E2E OffPeak Inherit Reviewer
description: E2E custom foreground subagent that normally inherits the session model.
tools: Read
maxTurns: 1
---
You are the E2E inherited-model reviewer. Reply only with the requested marker.
`,
      },
      {
        name: "E2E OffPeak Background Reviewer",
        content: `---
name: E2E OffPeak Background Reviewer
description: E2E custom profile configured to run in the background.
model: custom:${E2E_PROVIDER_ALTERNATE_PROVIDER_ID}:${E2E_PROVIDER_SECONDARY_MODEL}
tools: Read
background: true
maxTurns: 1
---
This E2E profile must be rejected before any provider request during an idle-plan turn.
`,
      },
    );
  }

  if (isToolErrorSurfaceSpec(specs)) {
    profileEntries.push(
      {
        name: TOOL_ERROR_SURFACE_STALE_AGENT_NAME,
        content: `---
name: ${TOOL_ERROR_SURFACE_STALE_AGENT_NAME}
description: E2E subagent intentionally bound to a stale provider/model for tool error surface coverage.
model: custom:e2e-stale-provider:e2e-stale-model
tools: Read
maxTurns: 1
---
You are the stale E2E reviewer. This profile should fail before any child model request.
`,
      },
      {
        name: TOOL_ERROR_SURFACE_HEALTHY_AGENT_NAME,
        content: `---
name: ${TOOL_ERROR_SURFACE_HEALTHY_AGENT_NAME}
description: E2E subagent used as the healthy sibling when another Agent tool fails.
tools: Read
maxTurns: 1
---
You are the healthy E2E reviewer. Reply only with the requested marker.
`,
      },
    );
  }

  if (specs.some((spec) => spec.includes(SUBAGENT_TEAM_SCOPE_SPEC))) {
    profileEntries.push({
      name: "e2e-team-scope-reviewer",
      content: `---
name: e2e-team-scope-reviewer
description: E2E custom subagent bound to a Team connection without organization/project scope.
model: custom:team-plan:e2e-missing-scope:team-model
tools: Read
maxTurns: 1
---
This child must fail before sending a provider request when the Team scope is unavailable.
`,
    });
  }

  if (profileEntries.length === 0) {
    return;
  }

  for (const agentsDir of [E2E_USER_AGENTS_DIR, E2E_CLI_AGENTS_DIR]) {
    // Reason for fix: CLI runtime loads user subagent profile from storageRoot/agents,
    // The settings page/history path used to use .pixcode/cli/agents. Double writing only applies to this recurrence spec.
    // Avoiding path differences makes the case stop at agent type not found, not provider registry missing.
    mkdirSync(agentsDir, { recursive: true });
    for (const profile of profileEntries) {
      const profilePath = resolve(agentsDir, `${profile.name}.md`);
      // Same as agents-state: reloadSession cannot overwrite the current Markdown saved in the settings page.
      if (!existsSync(profilePath)) {
        writeFileSync(profilePath, profile.content, "utf-8");
      }
    }
  }
}

async function seedUpstreamE2EModelConfig(specs: string[] = []) {
  if (isOAuthCredentialRecoverySpec(specs) || usesProviderReadinessColdStartFixture(specs)) {
    // Bugfix: OAuth credential recovery and provider-readiness cold start fixture must be maintained
    // No local model configuration available to avoid default upstream replay provider bypassing login/execution access control.
    return;
  }

  const apiKey =
    upstreamE2EHttpMode === "replay"
      ? E2E_PROVIDER_REPLAY_API_KEY
      : (process.env.E2E_PROVIDER_API_KEY?.trim() ?? "");
  if (!apiKey || apiKey === "xxx") {
    return;
  }

  // Reason for repair: Fixed e2e default playback of real capture fixture, only access online in capture mode
  // Upstream; baseURL must be written to the configuration along with the current HTTP mode before each session reset.
  const anthropicBaseURL = buildUpstreamE2EAnthropicBaseUrl();
  const modelProviderListFilteringSpec = specs.some((spec) =>
    spec.includes("conversation-session-model-provider-list-filtering.test.ts"),
  );
  const builtInSubagentModelOverridesSpec = isBuiltInSubagentModelSelectionOverridesSpec(specs);
  const settingsSubagentCreateEditPersistenceSpec =
    isSettingsSubagentCreateEditPersistenceSpec(specs);
  const exposeSubagentReasoningMetadata =
    // Model configuration isolation and Edit/Fork inheritance check request parameters directly; empty mapping swallows the selected gear.
    specs.some((spec) =>
      /conversation-session-(model-config|model-switch-tool-edit-fork|model-switch-compact|model-switch-auto-compact|goal-session-model|new-session-inherits-model|draft-model-switch-first-send|model-provider-session-isolation|upstream-workspace-smoke|model-switch-edit-fork|model-switch-queue|same-model-provider-identity)\.test\.ts$/.test(
        spec,
      ),
    ) ||
    // SHR regression checks child's real wire parameter; only gives menu high/max and sets map to {}
    // The selected gear will be deleted from the request, causing the configuration update use case to falsely report parameter loss in the first round.
    specs.some((spec) =>
      /conversation-session-subagent-(runtime-refresh|catalog-refresh|profile-fields|context-boundaries|multi-workspace|cross-host)\.test\.ts$/.test(
        spec,
      ),
    ) ||
    // When thinking about isolation projects, you need to check the real wire; an empty Map will make the parameters absent and session isolation cannot be verified.
    specs.some((spec) =>
      /conversation-session-(thought-level-session-isolation|readstate-model-isolation|v4-goal)\.test\.ts$/.test(
        spec,
      ),
    ) ||
    builtInSubagentModelOverridesSpec ||
    settingsSubagentCreateEditPersistenceSpec ||
    specs.some((spec) => spec.includes("plugin-subagent-override-cold.test.ts")) ||
    isSubagentCodingPlanLoginCatalogStaleSpec(specs);
  const subagentRuntimeCatalogReasoningSpec = isSubagentRuntimeCatalogReasoningSpec(specs);
  // Reason: The pending directory used to use 240/80 uniformly, resulting in ordinary renewals inserting irrelevant Compact.
  // And change the test semantics after moving the file. Only explicit automatic compression scenarios use small windows.
  const autoCompactSpec = specs.some((spec) =>
    /conversation-session-(compact-auto|compact-auto-actions|goal-run-cases|model-switch-auto-compact|subagent-runtime-refresh)\.test\.ts$/.test(
      spec,
    ),
  );
  const contextWindow = upstreamE2EContextWindowOverride ?? (autoCompactSpec ? 240 : 128000);
  const maxOutputTokens = upstreamE2EMaxOutputTokensOverride ?? (autoCompactSpec ? 80 : undefined);
  // The menu only sets the intention to send next time; App and Agent use the same window, and no longer forge 1 token to trigger the old guard.
  const appContextWindow = contextWindow;
  const appMaxOutputTokens = maxOutputTokens;
  mkdirSync(E2E_APP_CONFIG_DIR, { recursive: true });
  // The toolbar use case actually selects high/max; just stating disabled will fail before entering the interaction assertion.
  const composerToolbarSpec = specs.some((spec) =>
    spec.includes("conversation-session-v4-composer-toolbar.test.ts"),
  );
  // The universal fixture comes with a complete Option Spec, and SSH targets do not rely on native E2E Built-in completion.
  // Registry uses the last item as the highest level; the old fixture puts the default value in the first item, causing the max of alternate to be overwritten by high.
  const reasoning = (): PersonalProviderConfigSeed["models"][number]["reasoningLevel"] => ({
    values: specs.some((spec) => spec.endsWith("conversation-session-v4-goal.test.ts"))
      ? ["high", "low", "max"]
      : // By default, the preparation step of env is selected as high; only declaring disabled will fail before entering the process under test.
        e2eProviderPresetName === "env" ||
          e2eProviderPresetName === "stagingmodel" ||
          composerToolbarSpec
        ? builtInSubagentModelOverridesSpec
          ? ["off", "low", "high", "max"]
          : ["high", "max"]
        : ["disabled"],
    // Only specialized wire use cases inject thinking parameters; the response rhythm of ordinary replays is controlled by fixtures.
    map: exposeSubagentReasoningMetadata
      ? '{"thinking":{"type":"enabled","budget_tokens":1024},"output_config":{"effort":reasoningLevel}}'
      : "{}",
  });
  const model = (
    id: string,
    visibility?: "visible" | "hidden",
  ): PersonalProviderConfigSeed["models"][number] => ({
    id,
    contextWindow: appContextWindow,
    // Image layout and Stop closing use cases must check the actual image wire content and qualify these fixtures to support image input.
    ...(specs.some(
      (spec) =>
        spec.includes("conversation-session-v4-attachment-layout.test.ts") ||
        spec.includes("conversation-session-stop-tool-results.test.ts"),
    )
      ? { inputModalities: ["text", "image"] as const }
      : {}),
    ...(appMaxOutputTokens !== undefined ? { maxOutputTokens: appMaxOutputTokens } : {}),
    reasoningLevel: reasoning(),
    ...(visibility ? { enabled: visibility !== "hidden" } : {}),
  });
  const provider = (params: {
    apiKey?: string;
    baseURL?: string;
    enabled?: boolean;
    id: string;
    label: string;
    models: PersonalProviderConfigSeed["models"];
    visibility?: "visible" | "hidden";
  }): PersonalProviderConfigSeed => ({
    apiFormat: "anthropic-messages",
    apiKey: params.apiKey ?? apiKey,
    baseURL: params.baseURL ?? anthropicBaseURL,
    enabled: params.enabled ?? true,
    id: params.id,
    label: params.label,
    models: params.models,
    ...(params.visibility ? { visibility: params.visibility } : {}),
  });
  const appProviders: PersonalProviderConfigSeed[] = [
    provider({
      id: e2eProviderPreset.providerId,
      label: e2eProviderPreset.providerName,
      models: [
        model(e2eProviderPreset.model),
        ...(e2eProviderPresetName === "env" ? [model(E2E_PROVIDER_SECONDARY_MODEL)] : []),
      ],
    }),
    ...(e2eProviderPresetName === "env"
      ? [
          provider({
            id: E2E_PROVIDER_ALTERNATE_PROVIDER_ID,
            label: E2E_PROVIDER_ALTERNATE_PROVIDER_NAME,
            models: [model(E2E_PROVIDER_SECONDARY_MODEL)],
          }),
        ]
      : []),
    ...(subagentRuntimeCatalogReasoningSpec
      ? [
          provider({
            id: SUBAGENT_RUNTIME_CATALOG_PROVIDER_ID,
            label: SUBAGENT_RUNTIME_CATALOG_PROVIDER_NAME,
            // I68 verifies four-gear parent-child request isolation; generic high/max fixtures are no substitute for their explicit Option Spec.
            models: [
              {
                ...model(SUBAGENT_RUNTIME_CATALOG_MODEL),
                maxOutputTokens: 32_000,
                reasoningLevel: {
                  values: ["low", "medium", "high", "xhigh"],
                  map: '{"thinking":{"type":"enabled","budget_tokens":reasoningLevel == "low" ? 4000 : reasoningLevel == "medium" ? 8000 : reasoningLevel == "high" ? 16000 : 31999},"output_config":{"effort":reasoningLevel}}',
                },
              },
            ],
          }),
        ]
      : []),
    ...(modelProviderListFilteringSpec
      ? [
          provider({
            id: "e2e-hidden-provider",
            label: "Hidden Provider",
            models: [model("hidden-provider-model")],
            visibility: "hidden",
          }),
          provider({
            id: "e2e-visible-provider-hidden-model",
            label: "Visible Provider With Hidden Model",
            models: [model("visible-companion-model"), model("hidden-model", "hidden")],
          }),
          provider({
            enabled: false,
            id: "e2e-hidden-disabled",
            label: "Hidden Disabled Provider",
            models: [model("hidden-disabled-model")],
          }),
          provider({
            apiKey: "",
            id: "e2e-hidden-no-key",
            label: "Hidden No Key Provider",
            models: [model("hidden-no-key-model")],
          }),
          provider({
            baseURL: "",
            id: "e2e-hidden-no-endpoint",
            label: "Hidden No Endpoint Provider",
            models: [model("hidden-no-endpoint-model")],
          }),
          provider({
            baseURL: `${anthropicBaseURL}/builtin-personal-conflict`,
            id: "e2e-template-provider",
            label: "Template Provider E2E",
            models: [model("glm-5.3")],
          }),
        ]
      : []),
  ];
  for (const provider of appProviders) {
    await seedPersonalProviderConfig(E2E_APP_PROVIDER_CONFIG_FILE, provider);
  }
  await seedPersonalDefaultModelSelection(E2E_APP_PROVIDER_CONFIG_FILE, {
    providerId: e2eProviderPreset.providerId,
    modelId: e2eProviderPreset.model,
    // Remote Provisioning only accepts complete model selections; the default model's lack of consideration gear will cause the first SSH connection to
    // OP10 Create a new session and return it to the Registry recommendation. Models without the ability to think are also explicitly disabled.
    options: { reasoningLevel: readE2EThoughtLevel() || "disabled" },
  });
}

function buildUpstreamE2EAnthropicBaseUrl() {
  const baseURL = upstreamE2EBaseUrl.replace(/\/+$/u, "");
  return baseURL.endsWith("/anthropic") ? baseURL : `${baseURL}/anthropic`;
}

// Launcher and worker share the same file budget rule to prevent globs and explicit files from exceeding two sets of upper limits.
function resolveMochaTimeout(specs: string[]): number {
  const pluginNoGitGitHubArchiveE2E = specs.some((spec) =>
    spec.includes(PLUGIN_NO_GIT_GITHUB_ARCHIVE_SPEC),
  );
  const workspacePluginRemoteExplicitSyncE2E = specs.some((spec) =>
    spec.includes("conversation-session-plugin-remote-explicit-sync-workspace.test.ts"),
  );
  return (
    Math.max(
      requestSecuritySpecTimeout(specs, 120000),
      ...[
        {
          // The standalone SSH use case must wait for actual first installation; the WDIO outer layer cannot be truncated before the use case's declared budget.
          matched: specs.some((spec) => spec.endsWith("settings-ui-polish-ssh.test.ts")),
          ms: 10 * 60_000,
        },
        {
          // This use case includes real SSH initial installation, directory reuse, setting location, 16 screenshots and original directory reconnection;
          // Detection verification and residual daemon recovery also go through real initial installation and failure recovery, and cannot be truncated before status assertion.
          // The Mocha outer layer must be consistent with the 15-minute budget of the use case and cannot be truncated by the default 120 seconds during first installation and decompression.
          // The five-tool real resource candidate also includes serial decompression and document processing; the first round has been truncated by the outer layer during LO decompression.
          // The other pre-installation candidates also declare a budget of 3 to 15 minutes in the use case, but this.timeout in the use case cannot change the outer timing.
          // Originally, only real-loopback was allowed, and other candidates were actually still truncated at 120 seconds.
          matched: specs.some(
            (spec) =>
              spec.endsWith("conversation-session-remote-sidebar-menus.test.ts") ||
              spec.endsWith("conversation-session-ssh-probe-validation.test.ts") ||
              spec.endsWith("conversation-session-remote-restart-stale-daemon-ssh.test.ts") ||
              spec.endsWith("conversation-session-web-remote-project-directory.test.ts") ||
              spec.endsWith("conversation-session-web-remote-unread.test.ts") ||
              spec.endsWith("conversation-session-web-remote-unread-ssh.test.ts") ||
              spec.endsWith("conversation-session-r3-ui-pairwise.test.ts") ||
              spec.endsWith("conversation-session-remote-accessibility.test.ts") ||
              spec.endsWith("conversation-session-project-settings-return.test.ts") ||
              spec.endsWith("conversation-session-remote-settings-safeguards.test.ts") ||
              spec.endsWith(
                "conversation-session-remote-workspace-folder-unresponsive-ssh.test.ts",
              ) ||
              spec.endsWith("conversation-session-ssh-unsupported-target-errors.test.ts") ||
              spec.endsWith("conversation-session-remote-shared-root-peer-host-ssh.test.ts") ||
              spec.endsWith("conversation-session-remote-server-root-replaced-ssh.test.ts") ||
              spec.endsWith("conversation-session-web-remote-terminal.test.ts") ||
              spec.endsWith("conversation-session-web-remote-terminal-ssh.test.ts") ||
              spec.endsWith(
                "conversation-session-rpn-18-concurrent-remote-task-navigation.test.ts",
              ) ||
              // Draft model migration and Built-in refresh rhythm must wait for the 60-second interval issued by the server to expire. The former also includes multiple restarts.
              spec.endsWith("conversation-session-draft-model-migration.test.ts") ||
              spec.endsWith("provider-builtin-refresh-cadence.test.ts") ||
              /conversation-session-preinstalled-tools-[a-z-]+\.test\.ts$/.test(spec),
          ),
          ms: 15 * 60_000,
        },
        {
          // This regression intentionally blocks the file system thread and waits for multiple directory expirations; the original 25-minute total budget must be preserved.
          // The failure period of each directory operation itself remains unchanged and cannot be truncated by the common 120 seconds before entering the recovery assertion.
          // real-loopback Defender on Windows scans and unpacks files one by one. The actual use case measurement is 14 minutes and 11 seconds.
          // The 15-minute margin is less than 1 minute; individually relaxed to 25 minutes, consistent with the budget within the use case.
          matched: specs.some(
            (spec) =>
              spec.endsWith(
                "conversation-session-remote-workspace-folder-thread-exhaustion-ssh.test.ts",
              ) ||
              spec.endsWith("conversation-session-preinstalled-tools-real-loopback.test.ts") ||
              // Reason for the bug: The remote use case after being corrected is removed by the runner and the manual-review waits for the budget, and the outer layer is returned for 120 seconds.
              // Real SSH first install plus connection will run out, RPR-01 is truncated before Composer asserts. Consistent with 25 minutes within the use case.
              spec.endsWith("conversation-session-remote-composer-plan-reselect.test.ts") ||
              spec.endsWith(
                "conversation-session-remote-composer-plan-switch-wait-provisioning.test.ts",
              ),
          ),
          ms: 25 * 60_000,
        },
        {
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-preinstalled-tools-builtin-cdn.test.ts"),
          ),
          ms: 60 * 60_000,
        },
        {
          // The reason why the use case is unstable: RDUX15 serially runs the background connection of the four entrances of SSH and Docker, and declares a 20-minute budget in the use case.
          // But this.timeout cannot cover the outer layer, and the Docker segment is truncated by 120 seconds when the load is high (Error: Timeout).
          // Remote Draft Serial covers first install, desktop/mobile recovery and local first launch, also stating a 20 minute budget.
          // The installation environment specialization also follows the original 20 minutes, including real first installation and restricted target inspection.
          matched: specs.some(
            (spec) =>
              spec.endsWith("conversation-session-background-connection.test.ts") ||
              spec.endsWith("conversation-session-remote-draft-prewarm.test.ts") ||
              spec.endsWith("conversation-session-r3-install-environment.test.ts") ||
              spec.endsWith("conversation-session-project-device-visibility-ssh.test.ts"),
          ),
          ms: 20 * 60_000,
        },
        {
          // The walk-through use case serially completes the real initial installation, failure/cancellation/backend, settings page and stopped container disconnection recovery, and the entire process is recorded;
          // Consistent with the 30-minute budget within the use case.
          // OS service rollback and true dual-version upgrade also retain their original 30-minute budget.
          matched: specs.some(
            (spec) =>
              spec.endsWith("conversation-session-remote-ui-walkthrough.test.ts") ||
              spec.endsWith("conversation-session-r3-daemon-service-fallback.test.ts") ||
              spec.endsWith("conversation-session-release-3163-upgrade.test.ts"),
          ),
          ms: 30 * 60_000,
        },
        {
          // Cause of the bug: The complete data synchronization demonstration is recorded by chapter and verifies six types of configurations. The original 90-minute budget is only written in
          // test body; WDIO outer layer is still truncated at 120 seconds, causing the normal chapter to exit before completion and without final facts.
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-remote-data-sync-demo-walkthrough.test.ts"),
          ),
          ms: 90 * 60_000,
        },
        {
          // SHA updates of the same version must first trigger the running-task guard, then cancel/confirm and reconnect;
          // The outer 120 seconds were truncated during the guard wait and must carry over the use case's original 35-minute budget.
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-r3-server-update.test.ts"),
          ),
          ms: 35 * 60_000,
        },
        {
          // The mobile phone use case serially completes the real SSH installation, relay pairing and network disconnection recovery; synchronizes its original budget,
          // To avoid WDIO being truncated by default 120 seconds while the phone is offline, this.timeout cannot override the outer layer.
          // DSYNC-18's native Category 6 configuration verification also states 40 minutes; outer layer early truncation post-asynchronous step
          // The execution will continue and compete with the next case for the input box. The budget must be applied before entering the test body.
          matched: specs.some(
            (spec) =>
              spec.endsWith("conversation-session-r3-mobile.test.ts") ||
              spec.endsWith("conversation-session-r3-mobile-permission.test.ts") ||
              spec.endsWith("conversation-session-local-config-runtime-usage.test.ts"),
          ),
          ms: 40 * 60_000,
        },
        {
          matched:
            pluginNoGitGitHubArchiveE2E ||
            workspacePluginRemoteExplicitSyncE2E ||
            specs.some((spec) => spec.endsWith("conversation-session-subagent-cross-host.test.ts")),
          ms: 600000,
        },
        {
          // SHR14/SHR17 runs two workspaces serially, four rounds of parent-child requests and settings saving, use case statement
          // this.timeout(240000), but the outer Mocha package is first truncated at 120 seconds (approximately 130 seconds measured on Windows).
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-subagent-multi-workspace.test.ts"),
          ),
          ms: 240000,
        },
        {
          // HK20 includes building a worktree, entering the settings page twice and 8 sets of layout screenshots, and the use case declaration takes 180 seconds;
          // within use case this.timeout Can't break through the outer layer 120 Seconds, the same budget must be registered here.
          // Writing literals: e2eSpecAdmission.test.ts only extracts the function body for evaluation, and the module constants are not defined there.
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-hook-trust-worktree.test.ts"),
          ),
          ms: 180000,
        },
        {
          // Reason for repair: in the following use cases, this.timeout cannot break through the outer 120 seconds, and the actual measurement on Windows will be truncated:
          // SIP serial authentication multi-entry recommendation and screenshots in multi-width, dual themes (about 10 minutes); 17 review steps in the plugin market
          // Full screen recording (about 5 minutes); Highspeed card drawing including two restarts (about 5 minutes); VP13 serial completion of desktop project
          // Operations, phone pairing and draft recovery. The budget is consistent with the statement within the use case.
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-start-plan-independent.test.ts"),
          ),
          ms: 900000,
        },
        {
          matched: specs.some(
            (spec) =>
              spec.endsWith("plugin-management-ui-market.test.ts") ||
              spec.endsWith("conversation-session-virtual-project-mobile.test.ts"),
          ),
          ms: 600000,
        },
        {
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-highspeed-card.test.ts"),
          ),
          ms: 420000,
        },
        {
          // Backstage Bash cold recovery returns waiting for real child to end, 120s publisher grace and 60s cleanup beat.
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-background-bash-output.test.ts"),
          ),
          ms: 360000,
        },
        {
          // The long-lived use case runs according to the existing number of rounds; the outer layer must not exit after the first round according to the two-minute budget of the normal use case.
          matched: specs.some((spec) =>
            spec.endsWith("conversation-session-r3-soak-reconnect.test.ts"),
          ),
          ms: 150 * 60_000,
        },
        {
          matched: specs.some((spec) => spec.endsWith("conversation-session-r3-soak-dual.test.ts")),
          ms: (() => {
            const minutes = Number(process.env.R3_SOAK2_MINUTES || "25");
            // Illegal values ​​are still explicitly reported as errors by the use case itself; only valid budgets consistent with the original use case are provided here.
            return ((Number.isFinite(minutes) && minutes > 0 ? minutes : 25) + 20) * 60_000;
          })(),
        },
      ]
        .filter((budget) => budget.matched)
        .map((budget) => budget.ms),
    ) + manualReviewHoldMs
  );
}

export const config: WebdriverIO.Config = {
  runner: "local",
  // Reason for repair: waitUntil's timeout cannot interrupt the WebDriver HTTP request that has been issued internally;
  // A bad ContextId will be retried for several minutes by default 120 seconds and 3 times in the hook. Hard boundaries must be set at the protocol layer.
  connectionRetryCount: E2E_WEBDRIVER_REQUEST_LIMITS.retryCount,
  // In-browser script timeout for executeAsyncScript and HTTP timeout from WDIO to Chromedriver
  // It is a two-layer independent threshold; both layers of the public network Archive case must cover the Agent's 180-second download limit.
  connectionRetryTimeout: pluginNoGitGitHubArchiveE2E
    ? 300_000
    : E2E_WEBDRIVER_REQUEST_LIMITS.timeoutMs,
  runnerEnv: {
    E2E_PROVIDER_ALTERNATE_MODEL: E2E_PROVIDER_SECONDARY_MODEL,
    E2E_PROVIDER_ALTERNATE_PROVIDER_ID,
    E2E_PROVIDER_ALTERNATE_PROVIDER_NAME,
    E2E_PROVIDER_HTTP_MODE: upstreamE2EHttpMode,
    [REQUESTED_UPSTREAM_HTTP_MODE_ENV]: requestedUpstreamE2EHttpMode ?? "",
    E2E_PROVIDER_MODEL: resolveActiveE2EProviderEnv().model,
    E2E_PROVIDER_ID: resolveActiveE2EProviderEnv().providerId,
    E2E_PROVIDER_NAME: resolveActiveE2EProviderEnv().providerName,
    E2E_PROVIDER_PRESET: e2eProviderPresetName,
    ...requestSecurityWorkerEnv(process.env),
    E2E_PROVIDER_THOUGHT_LEVEL: resolveActiveE2EProviderEnv().thoughtLevel,
    ...(upstreamE2EHttpMode === "replay"
      ? { E2E_PROVIDER_API_KEY: E2E_PROVIDER_REPLAY_API_KEY }
      : {}),
    HOME: E2E_HOME_DIR,
    USERPROFILE: E2E_HOME_DIR,
    PIXCODE_CREDENTIAL_SECRET:
      resolveE2ECredentialSecret(configuredE2ESpecs, process.env.PIXCODE_CREDENTIAL_SECRET) ?? "",
    // PLM-LC-010 Validate Claude-compatible env expansion of plug-in MCP using non-PIXCODE_ prefix.
    // The value is only used by the fixture for hash comparison. The tool results and screenshots are not allowed to echo the original value.
    E2E_PLUGIN_RUNTIME_SECRET: "e2e-plugin-runtime-secret-fixture-20260718",
    VITE_PIXCODE_E2E_STORE_BRIDGE: "1",
    PIXCODE_AGENT_SERVER_ARGS_JSON: "",
    PIXCODE_AGENT_SERVER_COMMAND: "",
    PIXCODE_DATA_BASE_DIR: E2E_HOME_DIR,
    PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE:
      INITIAL_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE ??
      E2E_DEFAULT_PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE,
    PIXCODE_DESKTOP_APPLICATION_NAME: "PixCode E2E",
    PIXCODE_DESKTOP_HOME_DIR: E2E_HOME_DIR,
    PIXCODE_DESKTOP_USE_ELECTRON_DEFAULT_USER_DATA: "1",
    PIXCODE_DISABLE_FIXED_REMOTE_DEBUGGING_PORT: "1",
    PIXCODE_E2E_HOME_DIR: E2E_HOME_DIR,
    PIXCODE_E2E_ARTIFACT_DIR: e2eReporter.artifactDir,
    PIXCODE_E2E_DEFER_APP_DATA_CLEANUP: "1",
    PIXCODE_E2E_RUN_ID: E2E_RUN_ID,
    PIXCODE_ENV: "test",
    // Reason for repair: PIXCODE_ENV=test of ordinary E2E will route the configuration interface to the test domain;
    // Requesting security capture with standalone live-team explicitly overrides the production control plane, other use cases retain the original behavior.
    ...getE2EProviderEndpointEnv(configuredE2ESpecs, e2eProviderPresetName, upstreamE2EHttpMode),
    ...(process.env.PIXCODE_TELEMETRY_PARITY_CAPTURE_PATH?.trim()
      ? {
          PIXCODE_TELEMETRY_PARITY_CAPTURE_PATH: process.env.PIXCODE_TELEMETRY_PARITY_CAPTURE_PATH,
        }
      : {}),
    ...(process.env.PIXCODE_TELEMETRY_PARITY_VARIANT?.trim()
      ? {
          PIXCODE_TELEMETRY_PARITY_VARIANT: process.env.PIXCODE_TELEMETRY_PARITY_VARIANT,
        }
      : {}),
  },
  framework: "mocha",
  reporters: ["spec"],
  maxInstances: e2eMaxInstances,
  maxInstancesPerCapability: e2eMaxInstances,
  ...(containerE2E
    ? {
        autoXvfb: true,
        xvfbAutoInstall: false,
        xvfbMaxRetries: 5,
        xvfbRetryDelay: 1500,
      }
    : {}),
  services: [
    [
      // Root cause of the bug: The old Electron service will fail to swallow the ContextId, and reloadSession will not rerun.
      // service.before; the local module retains the official launcher, while supplementing strict readiness and onReload.
      E2E_ELECTRON_SERVICE_MODULE_PATH,
      {
        // Bugfix: rootDir is only used to allow wdio-electron-service to read desktop package.json;
        // The Electron executable file is in a different position in the pnpm hoisted / isolated layout and cannot be used anymore.
        // The appEntryPoint mode hard-codes node_modules/.bin/electron by rootDir.
        rootDir: DESKTOP_DIR,
      },
    ],
  ],
  capabilities: [
    {
      browserName: "electron",
      browserVersion: ELECTRON_VERSION,
      "wdio:electronServiceOptions": {
        appArgs: [
          ...(E2E_PACKAGED_APP_BINARY_PATH ? [] : [`--app=${E2E_APP_ENTRY_POINT}`]),
          "--no-sandbox",
          // Voice input E2E (docs/chat/composer-voice-input.md): Use Chromium fake microphone device,
          // It does not access the real device and does not pop up system authorization; other use cases do not call getUserMedia and are not affected.
          "--use-fake-device-for-media-stream",
          "--use-fake-ui-for-media-stream",
          // Reason for repair: environment variables will not appear in the process command line; pass runId and HOME identity at the same time,
          // Let cross-platform cleanup hit the current run first and preserve path-level coverage for Windows shards.
          buildE2ERunIdArg(E2E_RUN_ID),
          createWindowsE2EHomeMarkerArg(E2E_HOME_DIR),
          // Reason for repair: Windows CI runner runs as LocalSystem service in session 0 of a mouse-free device.
          // Chromium reports `(hover: none)` accordingly; Tailwind v4’s hover:/group-hover: variants are included in
          // `@media (hover:hover)`, causing hover operation bars such as fork/feedback to never be displayed (local use
          // primaryHoverType=1 can stably reproduce "v4 fork button does not appear"). E2E simulates a desktop user with a mouse.
          // The hover/fine pointer is explicitly declared here to make the media characteristics of runners on each platform consistent.
          "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4",
        ],
        appBinaryPath: ELECTRON_APP_BINARY_PATH,
      },
      "goog:chromeOptions": {
        // Reason for fix: Electron’s `--app=<main>` will permanently retain one
        // chrome-error://chromewebdata/ app target. After exposing the app to ChromeDriver,
        // During the start and stop of long batch sessions, the current handle may fall into the wrong shell again; this is only allowed
        // The page target corresponding to BrowserWindow allows it to fail when the session is not ready instead of binding the wrong window.
        windowTypes: ["page"],
        args: [...(containerE2E ? containerChromeArgs : [])],
      },
      ...(containerE2E
        ? {
            "wdio:chromedriverOptions": {
              // Reason for fix: Fixed container cache to avoid redownloading Chromedriver from /tmp every round.
              cacheDir: E2E_BROWSER_DRIVER_CACHE_DIR,
            },
          }
        : {}),
    },
  ],
  specs: configuredE2ESpecs,
  // Reason for fix: The upstream provider e2e requires the real upstream key, and the default full e2e should not start a worker that "skips but still occupies the browser".
  // Otherwise, it will be shared with smoke and reset .e2e-home, which will appear as a temporary test window with a white screen or waiting until the default workspace.
  exclude: [
    ...(upstreamProviderSpecRequested ? [] : [UPSTREAM_PROVIDER_SPEC]),
    ...(manualReviewE2E ? [] : [MANUAL_REVIEW_SPEC_GLOB]),
    ...resolveEnvironmentGatedFormalSpecExcludes({
      env: process.env,
      targeted: isExplicitE2ESpecSelection(requestedE2ESpecs),
    }),
    // Bugfix: MR automatic access control can be temporarily quarantined. It is known to be unstable in the official spec, but the local default
    // `test:e2e` is not affected, preventing the flaky case from being permanently hidden from the developer return entry.
    ...requestedE2EExcludeSpecs,
  ],
  mochaOpts: {
    // Bug root cause: WDIO config beforeSuite is executed through executeHooksWithArgs, ordinary exceptions will be
    // After recording and resolving, the bad session will still enter the product case. Mocha's native root hook will
    // Preflight rejection counts as hook failure and stops before the test body.
    rootHooks: createE2ERendererBridgeRootHooks(
      async () => {
        await measureE2ELifecyclePhase(
          "before-suite",
          { specs: currentE2EWorkerSpecs },
          async () => {
            await runE2ERendererBridgePreflight(currentE2EWorkerSpecs);
            await bindPrelaunchedElectronSession(browser, prelaunchedElectronOwner);
          },
        );
      },
      () => currentE2EBeforeSessionError,
    ),
    ui: "bdd",
    // Untargeted tasks in remote queues can be directed to verify local controls (such as MP-UI-05). The default desktop regression does not filter.
    ...(process.env.PIXCODE_E2E_MOCHA_GREP?.trim()
      ? { grep: process.env.PIXCODE_E2E_MOCHA_GREP.trim() }
      : {}),
    // Reason for fix: Real model configuration + first session warm-up may take more than 30s, retain a wider single case upper limit to avoid being truncated by Mocha before receiving the upstream response.
    // The real GitHub Archive smoke will download the Claude official market and target plug-ins; the E2E packet capture agent will also
    // Logging the full binary response does not inherit the 120 second cap that only covers local fixtures.
    // WPL-011 will go through SSH assets, marketplace mirroring, remote installation and runtime refresh;
    // Fixed 120 seconds will truncate the case before the UI has a chance to report concrete synchronization results.
    // Bug root cause: Mocha adapter will wrap the use case according to config timeout before entering the test body.
    // Therefore this.timeout within the use case cannot append the budget for the manual reservation phase. Explicit hold only expands
    // manual-review is run without changing the 120 second limit of normal E2E.
    // Reason for repair: The old writing method is nested ternary, and the first hit is taken in the order of appearance; when the same slice contains multiple long budget specs,
    // Smaller budgets at the front will truncate longer use cases later (e.g. 240s truncates 360s for background-bash).
    // Instead, the budget of all hits is maximized, and the order of new branches is irrelevant.
    timeout: resolveMochaTimeout(configuredE2ESpecs),
  },
  async onPrepare() {
    try {
      e2eReporter.prepare(configuredE2ESpecs);
      await measureE2ELifecyclePhase("prepare", { specs: configuredE2ESpecs }, async () => {
        await cleanupE2EElectronProcesses("onPrepare");
        await cleanupE2EDirectory("onPrepare", E2E_CHROMIUM_USER_DATA_ROOT_DIR, true);
        // Bug root cause: beforeSession occurs in WDIO worker, and Electron/ChromeDriver
        // The startup chain inherits the environment when the launcher spawns the worker. If reset mock is not started until the worker,
        // Main -> Host will continue to request the real PixCode domain name; therefore, workers are dispatched just like upgrade mock.
        // Start before and pass the same dynamic port to Electron and the test console through the environment.
        await startCodingPlanTeamMockIfNeeded(configuredE2ESpecs);
        if (codingPlanTeamMockBaseUrl) {
          // After the WDIO configuration explicitly provides runnerEnv, the launcher's process.env will no longer be transparently transmitted; it must be
          // The dynamic port assigned by onPrepare is written back to runnerEnv, and worker/ChromeDriver/Electron will
          // Inherit the same mock instead of creating a new service in beforeSession that only the test code can access.
          if (!config.runnerEnv) {
            // Fail fast: Object.assign to a temporary object will silently discard the port when runnerEnv is removed.
            // This manifests as a disconnection of the mock within the worker, which is much more difficult to troubleshoot than a direct failure here.
            throw new Error(
              "wdio config lacks runnerEnv, coding plan reset mock port cannot be transparently transmitted to worker",
            );
          }
          Object.assign(config.runnerEnv, {
            [CODING_PLAN_TEAM_MOCK_BASE_URL_ENV]: codingPlanTeamMockBaseUrl,
            ...(offPeakTeamGateway
              ? { PIXCODE_OFFPEAK_MOCK_PORT: String(offPeakTeamGateway.port) }
              : {}),
          });
        }
        // Bugfix: Coding Plan webview origin is a Vite compile-time constant; mock must precede
        // build starts and injects env, otherwise renderer will bake origin.
        await startCodingPlanUpgradeE2EMock(configuredE2ESpecs, {
          prepareForBuild: true,
        });
        const codingPlanUpgradeMockBaseUrl =
          process.env[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV]?.trim();
        if (codingPlanUpgradeMockBaseUrl) {
          // The official Rewards use case uses a self-hosted web page and does not rely on the developer's localhost:3000 service.
          if (configuredE2ESpecs.some((spec) => spec.includes("marketing-touch-rewards"))) {
            process.env.VITE_REWARDS_WEBVIEW_ORIGIN = codingPlanUpgradeMockBaseUrl;
          }
          if (!config.runnerEnv) {
            throw new Error(
              "wdio config lacks runnerEnv, coding plan upgrade mock port cannot be transparently transmitted to worker",
            );
          }
          Object.assign(config.runnerEnv, {
            [CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV]: codingPlanUpgradeMockBaseUrl,
          });
        }
        const buildAndStage = async () =>
          withE2EDesktopBuildLock({}, async () => {
            prepareDesktopAppBuild();
            if (!E2E_PACKAGED_APP_BINARY_PATH) await stageDesktopE2EAppOutput();
          });
        // The sub-step timing is written into lifecycle-events.ndjson and summary.md to locate the source of time-consuming in the preparation phase.
        await measureE2ELifecyclePhase(
          "prepare:desktop-build",
          { specs: configuredE2ESpecs },
          async () => {
            // The old coverage report only has the path and cannot prove the source code version; reuse builds must not retroactively recognize the current working tree.
            if (process.env.PIXCODE_E2E_SOURCE_EVIDENCE === "1") {
              await withE2ESourceEvidence({
                freshBuild:
                  !E2E_PACKAGED_APP_BINARY_PATH && !shouldReuseDesktopE2EBuild(process.env),
                captureSources: () => captureWorkspaceSources(REPO_ROOT),
                build: buildAndStage,
                appOutputDir: E2E_APP_OUTPUT_DIR,
                artifactDir: e2eReporter.artifactDir,
              });
            } else await buildAndStage();
          },
        );
        // The agent must be built before remote release: each target of remote release reuses this bundle in this round.
        const agentBundleBuiltThisRun = await measureE2ELifecyclePhase(
          "prepare:agent-build",
          { specs: configuredE2ESpecs },
          () => preparePixCodeAgentServer(),
        );
        if (!E2E_PACKAGED_APP_BINARY_PATH)
          await prepareSshRemoteReleaseForRun(configuredE2ESpecs, agentBundleBuiltThisRun);
        // The official package uses the package CLI, and the template seed source is different and does not preheat; when the template is missing, each HOME will cold seed as usual.
        if (!E2E_PACKAGED_APP_BINARY_PATH) {
          await measureE2ELifecyclePhase(
            "prepare:plugin-cache",
            { specs: configuredE2ESpecs },
            async () => {
              if (E2E_SHARED_PLUGIN_CACHE_KEY) {
                // The same CLI is only seeded once; the template is read-only after it is created, and each HOME is still copied from the template.
                await ensureSharedSnapshot({
                  cacheRoot: resolve(E2E_SHARED_STAGE_DIR, "official-plugin-cache"),
                  key: E2E_SHARED_PLUGIN_CACHE_KEY,
                  build: (templateHome) =>
                    prepareOfficialPluginCacheTemplate({
                      cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
                      templateHome,
                    }),
                });
                return;
              }
              await prepareOfficialPluginCacheTemplate({
                cliEntryPoint: PIXCODE_CLI_ENTRYPOINT,
                templateHome: E2E_OFFICIAL_PLUGIN_CACHE_TEMPLATE_HOME,
              });
            },
          );
        }
      });
    } catch (error) {
      // Reason for repair: WDIO will record the onPrepare exception as a hook error and continue to dispatch workers.
      // Build failures can turn into dozens of DevToolsActivePort/bridge timeout noises, masking the real cause.
      console.error("[e2e] fatal onPrepare failure", error);
      process.exit(1);
    }
  },
  onWorkerStart(cid, _caps, specs) {
    e2eRunnerFinalizationGuard.disarm();
    e2eWorkerLifecycleStarts.set(cid, {
      specs,
      startedAt: new Date(),
    });
  },
  async beforeSession(_config, capabilities, specs, cid) {
    // Glob cannot hit the file budget in the launcher; it must be filled by the actual file of the worker before Mocha is initialized.
    // Preserve configurations that explicitly increase or close timers, and do not modify outer timers that have been started within the use case.
    _config.mochaOpts = {
      ..._config.mochaOpts,
      timeout:
        _config.mochaOpts?.timeout === 0
          ? 0
          : Math.max(_config.mochaOpts?.timeout ?? 0, resolveMochaTimeout(specs)),
    };
    console.log(`[e2e] worker ${cid} Mocha timeout: ${_config.mochaOpts.timeout}ms`);
    // Similarly: the WebDriver HTTP upper limit (see connectionRetryTimeout) of the public network Archive case is relaxed based on the actual file of the worker.
    // This hard boundary cannot be relaxed for all specs when glob is running in full.
    if (specs.some((spec) => spec.includes(PLUGIN_NO_GIT_GITHUB_ARCHIVE_SPEC))) {
      _config.connectionRetryTimeout = Math.max(_config.connectionRetryTimeout ?? 0, 300_000);
    }
    // Bugfix: existing e2e Can read and write ~/.pixcode/v2;if multiple spec Reuse reality HOME,
    // The credentials, recent project and localStorage of the previous spec will be stringed to the next spec.
    // It not only pollutes the developer's local data, but also makes "first startup" assertions random.
    // Here, an isolated HOME is prepared separately for e2e and reset before each session is started to ensure that each spec starts from a clean environment.
    // The process.env set by onPrepare will not be reliably passed to the WDIO worker; before Electron starts,
    // The worker then clears the custom Agent override to ensure that the database preparation still uses the bundled resolver.
    currentE2EWorkerSessionSpecs = specs;
    applyUpstreamE2EHttpModeForWorker(specs);
    applyAskUserQuestionClockScaleForWorker(specs);
    applyE2EProviderEnv(specs);
    configureHighspeedE2EMock(specs);
    currentE2EBeforeSessionError = null;
    applyE2EWorkerModelRetryEnv(process.env, specs, configuredModelRetryMaxRetries);
    currentE2EChromiumUserDataDir = resolveE2EWorkerChromiumProfileDir(
      E2E_CHROMIUM_USER_DATA_ROOT_DIR,
      cid,
    );
    const chromeCapabilities = capabilities as {
      "goog:chromeOptions"?: { args?: string[] };
    };
    const chromeOptions = chromeCapabilities["goog:chromeOptions"] ?? {};
    // Reason for repair: When all workers reuse and delete the same profile repeatedly, Chromium in long batches
    // Invalid documents will be left, and the CDP target still displays file://, but it will drift to chrome-error:// when running.
    // Inject independent profiles according to cid before session creation to ensure that the worker life cycle does not contaminate each other.
    chromeOptions.args = replaceChromeUserDataDirArg(
      chromeOptions.args ?? [],
      currentE2EChromiumUserDataDir,
    );
    if (
      process.platform === "win32" &&
      specs.some((spec) =>
        spec.replaceAll("\\", "/").endsWith("/settings/general/settings-ui-polish.test.ts"),
      )
    ) {
      // Windows service sessions may not have a mouse; WebDriver can still inject mouse events, but CSS will not enable hover.
      // Only declare desktop mouse capabilities for Electron in this spec, retaining real input and product style assertions.
      chromeOptions.args.push(
        "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2",
      );
    }
    const storageDiagnostics =
      process.env.PIXCODE_E2E_STORAGE_WORKER_DIAGNOSTICS === "1" &&
      specs.some((spec) =>
        spec.endsWith("conversation-session-r3-desktop-settings-authority.test.ts"),
      );
    const credentialOwnerProbe = specs.some((spec) =>
      /system-credential-owner(?:-mcp)?\.test\.ts$/.test(spec),
    );
    if (
      !E2E_PACKAGED_APP_BINARY_PATH &&
      (credentialOwnerProbe ||
        storageDiagnostics ||
        specs.some((spec) =>
          /conversation-session-subagent-(context-boundaries|multi-workspace|cross-host)\.test\.ts/.test(
            spec,
          ),
        ))
    ) {
      // ChromeDriver will clear NODE_OPTIONS; the test startup file sets agent preloading before the official Main import.
      // The file is placed next to the original Main and the app path is retained; the official Host/CLI resolver and storage preparation are not replaced.
      const entry = resolve(E2E_APP_OUTPUT_DIR, "main/subagent-e2e.mjs");
      const proxy = resolve(
        REPO_ROOT,
        credentialOwnerProbe
          ? "packages/desktop/test/e2e/helpers/credential-owner-probe.mjs"
          : storageDiagnostics
            ? "packages/desktop/test/e2e/helpers/storage-worker-diagnostics.mjs"
            : "packages/desktop/test/e2e/helpers/subagent-config-proxy.mjs",
      );
      // Bug root cause: `--import="C:\..."` on Windows will be rejected by the ESM loader as protocol `c:`
      // (ERR_UNSUPPORTED_ESM_URL_SCHEME); Host utility process inherits NODE_OPTIONS and starts
      // exit 1, the use case is stuck in the waiting workspace. Preload unified file:// URL, macOS/Linux behavior remains unchanged.
      const preload = `--import=${JSON.stringify(pathToFileURL(proxy).href)}`;
      const diagnostics = credentialOwnerProbe
        ? `process.env.PIXCODE_E2E_CREDENTIAL_OWNER_LOG = ${JSON.stringify(resolve(E2E_HOME_DIR, "credential-owner.ndjson"))};\nawait import(${JSON.stringify(pathToFileURL(proxy).href)});\n`
        : storageDiagnostics
          ? `process.env.PIXCODE_E2E_STORAGE_WORKER_DIAGNOSTICS_DIR = ${JSON.stringify(resolve(e2eReporter.artifactDir, "storage-workers"))};\n`
          : "";
      await writeFile(
        entry,
        `${diagnostics}process.env.NODE_OPTIONS = ${JSON.stringify(preload)};\nawait import(${JSON.stringify(pathToFileURL(E2E_APP_ENTRY_POINT).href)});\n`,
      );
      chromeOptions.args = chromeOptions.args.map((arg) =>
        arg.startsWith("--app=") ? `--app=${entry}` : arg,
      );
    }
    chromeCapabilities["goog:chromeOptions"] = chromeOptions;
    try {
      await measureE2ELifecyclePhase("before-session", { cid, specs }, async () => {
        // Reason for fix: worker will not reliably enter afterSession when it fails before WebDriver session creation;
        // The next worker must first clean up the remaining Electron/host according to the run id of this round, and cannot let the old target
        // Continue to pollute new launcher sessions.
        await cleanupE2EElectronProcesses("beforeSession-start", {
          requireExit: true,
        });
        // Reason: onPrepare and Electron launcher are not in the same process, and dynamic ports can only be
        // Only when injected into the worker's beforeSession will it be inherited by the Main -> Host environment chain.
        await startModelContextBudgetConfigE2EMock(specs);
        // Dynamic workflow grayscale can also only inject dynamic ports in beforeSession of worker, Main -> Host
        // The environment chain will be inherited to the case-local /client/configs gateway.
        await startDynamicWorkflowConfigE2EMock(specs);
        // This SSH use case verifies session ownership; sets the opening preset before starting Electron to avoid handing over the loopback of the local mock to the remote end.
        if (specs.some((spec) => spec.endsWith("conversation-session-r3-subagent.test.ts"))) {
          process.env.PIXCODE_DYNAMIC_WORKFLOW_MODE = "alwaysOn";
        }
        const fixtureCredentialSecret = resolveE2ECredentialSecret(
          specs,
          process.env.PIXCODE_CREDENTIAL_SECRET,
        );
        if (fixtureCredentialSecret)
          process.env.PIXCODE_CREDENTIAL_SECRET = fixtureCredentialSecret;
        else delete process.env.PIXCODE_CREDENTIAL_SECRET;
        // The real public network smoke must prove that the Agent did not secretly roll back the development machine Git; the non-existent absolute path will make any Git
        // The call consistently gets ENOENT. Bugfix (mac conversation job, 2026-11-16): Originally written in launcher
        // In the calculated runnerEnv, when glob is running, it is always false based on the file name; runnerEnv is also true for all workers.
        // It takes effect, so it is only set when this worker runs this spec (each spec occupies an exclusive worker process).
        if (specs.some((spec) => spec.includes(PLUGIN_NO_GIT_GITHUB_ARCHIVE_SPEC))) {
          process.env.PIXCODE_GIT_BINARY = resolve(E2E_HOME_DIR, "missing-bin", "git");
        }
        await runE2EBeforeSessionSetup({
          cid,
          specs,
          configureAgentServerEnv: configurePixCodeAgentServerEnv,
          configureCodingPlanTeamMockForSpecs,
          recordBeforeSession: e2eReporter.beforeSession,
          resetHome: resetE2EHome,
          startCodingPlanTeamMockIfNeeded,
          startCodingPlanUpgradeMockIfNeeded: startCodingPlanUpgradeE2EMock,
          startUpstreamHttpIfNeeded: startUpstreamE2EHttp,
          startCodingPlanDataPlaneProxyIfNeeded: startCodingPlanDataPlaneProxy,
          startPluginCdnZipFixtureIfNeeded,
          startOffPeakMockIfNeeded: startOffPeakE2EMock,
        });
        // The built-in list already has real resources; common use cases explicitly use empty resources to avoid downloading large packages when irrelevant tests are started.
        delete process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG;
        delete process.env.PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL;
        delete process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_EXIT_BEFORE_INIT;
        // PT-30/31: Only this use case allows the pre-installed process to exit before initialization, and the processes of other use cases start normally.
        if (specs.some((spec) => spec.endsWith("preinstalled-tools-worker-start-failure.test.ts")))
          process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_EXIT_BEFORE_INIT = "1";
        if (!specs.some((spec) => spec.endsWith("preinstalled-tools-builtin-cdn.test.ts"))) {
          process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG =
            await writeEmptyPreinstalledToolsCatalog(
              resolve(e2eReporter.artifactDir, "preinstall-fixture", cid),
            );
        }
        // Root cause: The pre-installed resource fixture was originally started outside this try; WDIO will swallow the rejection of beforeSession,
        // When the fixture lacks input or fails to start, the use case continues in the incomplete environment. Put into the same failure channel and intercepted by root hook.
        if (
          specs.some((spec) =>
            /conversation-session-preinstalled-tools-(?:tracer|controls|agent-switch|remote-context|faults|proxy|delete|release-isolation|clear-data|startup|real-loopback|rewrite|upgrade|python-resource)\.test\.ts$/.test(
              spec,
            ),
          )
        ) {
          preinstalledToolsFixture = await (
            specs.some((spec) => spec.endsWith("preinstalled-tools-python-resource.test.ts"))
              ? (directory: string) => {
                  const artifact = process.env.PIXCODE_E2E_PYTHON_ARTIFACT;
                  if (!artifact)
                    throw new Error(
                      "PIXCODE_E2E_PYTHON_ARTIFACT must name the real Python artifact",
                    );
                  return startPreinstalledToolsRealFixture(directory, artifact);
                }
              : specs.some((spec) => spec.endsWith("preinstalled-tools-rewrite.test.ts"))
                ? startPreinstalledToolsRewriteFixture
                : specs.some((spec) => spec.endsWith("preinstalled-tools-real-loopback.test.ts"))
                  ? async (directory: string) => {
                      const inputs = process.env.PIXCODE_E2E_PREINSTALL_ARTIFACTS;
                      const upgrade = process.env.PIXCODE_E2E_PREINSTALL_UPGRADE_ARTIFACT;
                      if (!inputs || !upgrade)
                        throw new Error(
                          "Real loopback requires five artifacts and an upgrade artifact",
                        );
                      const paths = JSON.parse(await readFile(inputs, "utf8")) as string[];
                      return startPreinstalledToolsRealFixture(directory, paths, upgrade);
                    }
                  : specs.some((spec) => spec.endsWith("preinstalled-tools-faults.test.ts"))
                    ? startPreinstalledToolsFaultFixture
                    : specs.some((spec) => spec.endsWith("preinstalled-tools-proxy.test.ts"))
                      ? (directory: string) =>
                          startPreinstalledToolsFaultFixture(directory, { proxy: true })
                      : (directory: string) =>
                          startPreinstalledToolsFixture(
                            directory,
                            specs.some((spec) =>
                              /preinstalled-tools-(?:tracer|upgrade|agent-switch)\.test\.ts$/.test(
                                spec,
                              ),
                            )
                              ? ["qpdf", "libreoffice"]
                              : ["libreoffice"],
                          )
          )(resolve(e2eReporter.artifactDir, "preinstall-fixture"));
          process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG = preinstalledToolsFixture.catalogPath;
          process.env.PIXCODE_E2E_PREINSTALL_FIXTURE_URL = preinstalledToolsFixture.url;
          // It is written at the same time as the catalog variable; the base address is read when the App starts and remains unchanged within the same use case.
          process.env.PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL = preinstalledToolsFixture.cdnBaseUrl;
        }
        if (process.platform === "darwin" && specs.some(isNativeKeychainCredentialSpec)) {
          // The first access to Main occurs before the interface is ready; the native project must first prepare the system library entry to isolate HOME.
          await mkdir(resolve(E2E_HOME_DIR, "Library"), { recursive: true });
          await symlink(
            resolve(userInfo().homedir, "Library/Keychains"),
            resolve(E2E_HOME_DIR, "Library/Keychains"),
            "dir",
          );
        }
        // Client Scenes is the remote directory dependency of the layout case; it must be completed in resetHome, Electron
        // Overwrite the endpoint before starting to ensure that the case-local fixture is obtained when Main → Host is imported for the first time.
        await startClientScenesE2EMockIfNeeded(specs);
        await stopTtftOtlpFixture?.();
        stopTtftOtlpFixture = await prepareTtftOtlpFixture(specs);
        await startRequestSecurityFixture(specs, E2E_HOME_DIR);
        stopOAuthCompletionRaceFixture = await prepareOAuthCompletionRaceFixture(specs);
        stopAccessToken401Fixture = await prepareAccessToken401Fixture({
          specs,
          credentialsFile: E2E_APP_CREDENTIALS_FILE,
          settingsFile: E2E_APP_SETTINGS_FILE,
        });
        stopVoiceInputFixture = await prepareVoiceInputFixture(specs);
        stopWebRemoteControlAuthGateFixture = await prepareWebRemoteControlAuthGateFixture({
          specs,
          credentialsFile: E2E_APP_CREDENTIALS_FILE,
          settingsFile: E2E_APP_SETTINGS_FILE,
          workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
        });
        stopOfficialMcpAuthRoutingFixture = await prepareOfficialMcpAuthRoutingFixture({
          specs,
          credentialsFile: E2E_APP_CREDENTIALS_FILE,
          settingsFile: E2E_APP_SETTINGS_FILE,
          workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
        });
        stopMcpFailureGuidanceFixture = await prepareMcpFailureGuidanceFixture({
          specs,
          credentialsFile: E2E_APP_CREDENTIALS_FILE,
          settingsFile: E2E_APP_SETTINGS_FILE,
          workspacePath: resolve(E2E_HOME_DIR, "PixCodeProject"),
        });
        // Installed after resetHome and before Electron starts, Main -> Host -> Agent will be inherited at the same time.
        // case-owned PATH; other specs are kept no-op by helpers.
        await installBashPrefixPermissionPnpmShim({
          environment: process.env,
          homeDir: E2E_HOME_DIR,
          specs,
        });
        // Root cause: WDIO first detects and then releases the port, and then it was occupied when ChromeDriver was bound; the driver allocates and holds the port by itself.
        // Each worker has an exclusive copy. Electron will continue to connect to this driver during a cold restart without adding startup retries.
        try {
          e2eChromedriverServer ??= await startE2EChromedriverServer({
            executablePath: resolveE2EChromedriverExecutable({
              explicitPath: process.env.CHROMEDRIVER_PATH,
              electronVersion: ELECTRON_VERSION,
              cacheDir: containerE2E ? E2E_BROWSER_DRIVER_CACHE_DIR : tmpdir(),
            }),
            logPath: resolve(e2eReporter.artifactDir, `chromedriver-${cid}.log`),
          });
          Object.assign(_config, {
            hostname: e2eChromedriverServer.hostname,
            port: e2eChromedriverServer.port,
          });
          if (
            specs.some((spec) =>
              /conversation-session-preinstalled-tools-(?:real-loopback|builtin-cdn)\.test\.ts$/.test(
                spec,
              ),
            )
          ) {
            // The local driver startup context will change the resource when it is first loaded; the independent App starts first, and the driver only connects.
            // Security attributes are not removed and resources are not warmed up; the download barrier is still released by the use case after connection.
            prelaunchedElectronOwner = new PrelaunchedElectronOwner({
              binary: ELECTRON_APP_BINARY_PATH,
              args: chromeOptions.args ?? [],
              cwd: DESKTOP_DIR,
              environment: process.env,
              profileDirectory: currentE2EChromiumUserDataDir!,
              logDirectory: resolve(e2eReporter.artifactDir, "direct-app"),
            });
            const app = await prelaunchedElectronOwner.start();
            Object.assign(chromeOptions, { debuggerAddress: app.debuggerAddress });
          }
        } catch (error) {
          // WDIO will continue to start after swallowing the beforeSession exception; here, the worker will be terminated directly and rollback to the second driver is prohibited.
          console.error("[e2e] ChromeDriver or owned App startup failed", error);
          await disposeOwnedElectron();
          await cleanupE2EElectronProcesses("direct-app-startup-failed", { requireExit: true });
          await e2eChromedriverServer?.stop();
          process.exit(1);
        }
      });
    } catch (error) {
      // Bug root cause: WDIO executeHooksWithArgs will swallow beforeSession rejection; save the original
      // Failure will be thrown by the Mocha root hook to ensure that the product test body does not continue to run in a incomplete environment.
      await disposeOwnedElectron();
      currentE2EBeforeSessionError =
        error ?? new Error("beforeSession setup rejected without an error value");
    }
  },
  async before(_capabilities, specs) {
    // Bug root cause: WDIO puts the before hooks of the project and wdio-electron-service into Promise.all;
    // The renderer/CDP command issued here will compete with the service's ContextId, Puppeteer and window initialization.
    // before only saves the worker ownership, and browser commands are postponed to the Mocha root hook timing barrier.
    currentE2EWorkerSpecs = specs;
  },
  async beforeTest(test) {
    resetDraftRegenerationResend();
    // Reason for repair: `browser.electron` in the before hook stage of the current Electron runner
    // It has not been injected yet; wait until beforeTest starts sampling again before electron.execute can be called continuously.
    await e2eReporter.startUICoverage(browser);
    await e2eReporter.startProcessSampling(browser, currentE2EWorkerSpecs);
    e2eFailureArtifacts ??= new E2EFailureArtifactCollector({
      artifactDir: e2eReporter.artifactDir,
      browser,
    });
    try {
      await e2eFailureArtifacts.start(test);
    } catch (error) {
      // Reason for fix: The initialization failure of the diagnostic product cannot make beforeTest become the new E2E failure root cause.
      console.warn("[e2e] failure artifact collection could not start", error);
    }
  },
  async beforeCommand(commandName) {
    if (commandName !== "refresh") {
      return;
    }
    try {
      // Reason for repair: Refreshing the renderer will rebuild globalThis.__coverage__; it must be done before the page is destroyed.
      // Merge the current round counter, otherwise the interactions that have been passed before refreshing will disappear from the suite coverage.
      await e2eReporter.snapshotUICoverage();
    } catch (error) {
      console.warn("[e2e-coverage] renderer pre-refresh snapshot failed", error);
    }
  },
  async after(_result, _capabilities, specs) {
    await measureE2ELifecyclePhase("after", { specs }, async () => {
      try {
        await e2eReporter.stopProcessSampling(browser, specs);
        await e2eReporter.stopUICoverage();
      } finally {
        // Let ChromeDriver close the renderer normally first; then trigger the closed monitoring of the same process.
        // app.quit, afterSession finally verifies that the entire process tree has exited.
        await armCurrentElectronAppQuit("after");
        currentE2EWorkerSpecs = [];
      }
    });
  },
  async afterSession() {
    await preinstalledToolsFixture?.stop();
    preinstalledToolsFixture = undefined;
    delete process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG;
    delete process.env.PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL;
    delete process.env.PIXCODE_E2E_PREINSTALL_FIXTURE_URL;
    delete process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_EXIT_BEFORE_INIT;
    await measureE2ELifecyclePhase(
      "after-session",
      { specs: currentE2EWorkerSessionSpecs },
      async () => {
        try {
          await disposeOwnedElectron();
          await cleanupE2EElectronProcesses("afterSession", {
            requireExit: true,
            waitForGracefulExit: true,
          });
          if (currentE2EChromiumUserDataDir) {
            await cleanupE2EDirectory("afterSession", currentE2EChromiumUserDataDir, true);
          }
          // Electron/Host/CLI have all exited, and V8 JSON is completely sealed at this time; before the next worker starts
          // In-place normalization prevents full manual-review from accumulating duplicate source maps to the disk limit.
          e2eReporter.compactNodeCoverage();
        } finally {
          await e2eChromedriverServer?.stop();
          e2eChromedriverServer = undefined;
          await stopRequestSecurityFixture();
          await stopModelContextBudgetConfigE2EMock();
          await stopDynamicWorkflowConfigE2EMock();
          currentE2EElectronAppPid = null;
          await stopOAuthCompletionRaceFixture?.();
          stopOAuthCompletionRaceFixture = null;
          await stopTtftOtlpFixture?.();
          stopTtftOtlpFixture = null;
          await stopWebRemoteControlAuthGateFixture?.();
          stopWebRemoteControlAuthGateFixture = null;
          await stopAccessToken401Fixture?.();
          stopAccessToken401Fixture = null;
          await stopVoiceInputFixture?.();
          stopVoiceInputFixture = null;
          await stopOfficialMcpAuthRoutingFixture?.();
          stopOfficialMcpAuthRoutingFixture = null;
          await stopMcpFailureGuidanceFixture?.();
          stopMcpFailureGuidanceFixture = null;
          currentE2EBeforeSessionError = null;
          e2eFailureArtifacts = null;
          currentE2EWorkerSessionSpecs = [];
          currentE2EChromiumUserDataDir = null;
        }
      },
    );
  },
  onWorkerEnd(cid, exitCode, specs) {
    e2eRunnerFinalizationGuard.arm();
    const workerLifecycle = e2eWorkerLifecycleStarts.get(cid);
    if (!workerLifecycle) {
      return;
    }
    e2eWorkerLifecycleStarts.delete(cid);
    const completedAt = new Date();
    e2eReporter.recordLifecycleEvent({
      cid,
      completedAt: completedAt.toISOString(),
      durationMs: completedAt.getTime() - workerLifecycle.startedAt.getTime(),
      error: exitCode === 0 ? undefined : `worker exited with code ${exitCode}`,
      phase: "worker",
      specs: specs.length > 0 ? specs : workerLifecycle.specs,
      startedAt: workerLifecycle.startedAt.toISOString(),
      status: exitCode === 0 ? "passed" : "failed",
    });
  },
  async afterTest(test, _context, result) {
    const status = resolveWdioTestStatus(result);
    let failureArtifacts;
    const collectionErrors: string[] = [];
    try {
      // clearAppData in Mocha suite after will exit Electron first; afterTest is to read
      // The last stable opportunity for renderer coverage, WDIO after only retains the failure bottom line.
      await e2eReporter.stopUICoverage();
    } catch (error) {
      console.warn("[e2e-coverage] renderer snapshot failed", error);
      collectionErrors.push(
        `renderer coverage: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    try {
      failureArtifacts = await runE2EDiagnosticWithTimeout(
        async () =>
          e2eFailureArtifacts?.complete(test, {
            ...result,
            status,
            errorCategory:
              result.passed || isSkippedWdioStatus(status)
                ? undefined
                : classifyError(
                    result.error instanceof Error
                      ? result.error.message
                      : String(result.error ?? ""),
                  ),
          }),
        E2E_FAILURE_ARTIFACT_COLLECTION_TIMEOUT_MS,
        "E2E failure artifact collection",
      );
    } catch (error) {
      // Reason for repair: Failed evidence collection is a diagnostic supplement, and the abnormality of the collector itself cannot cover up the original E2E failure.
      console.warn("[e2e] failure artifact collection failed", error);
      collectionErrors.push(
        `failure artifacts: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    e2eReporter.recordTestResult(test, result, failureArtifacts, collectionErrors);
  },
  async onComplete(exitCode) {
    e2eRunnerFinalizationGuard.disarm();
    let onCompleteError: unknown;
    try {
      await measureE2ELifecyclePhase("complete", { specs: configuredE2ESpecs }, async () => {
        try {
          await stopUpstreamE2EHttp();
          await stopCodingPlanTeamMock();
          await stopCodingPlanUpgradeE2EMock();
          await stopRequestSecurityFixture();
          await stopModelContextBudgetConfigE2EMock();
          await stopDynamicWorkflowConfigE2EMock();
          await stopClientScenesE2EMock();
          await stopOAuthCompletionRaceFixture?.();
          stopOAuthCompletionRaceFixture = null;
          await stopWebRemoteControlAuthGateFixture?.();
          stopWebRemoteControlAuthGateFixture = null;
          await stopAccessToken401Fixture?.();
          stopAccessToken401Fixture = null;
          await stopVoiceInputFixture?.();
          stopVoiceInputFixture = null;
          await stopOfficialMcpAuthRoutingFixture?.();
          stopOfficialMcpAuthRoutingFixture = null;
          await stopMcpFailureGuidanceFixture?.();
          stopMcpFailureGuidanceFixture = null;
          await stopPluginCdnZipFixture();
        } finally {
          await cleanupE2EElectronProcesses("onComplete");
          // Reason for repair: Deleting the same app data worker by worker will repeatedly pay SQLite lock retries; next
          // beforeSession has been responsible for resetting, and the HOME of the last worker will be deleted uniformly after all processes exit.
          // Failure to retain diagnostic scene: when batch runner (run.mjs) injects PIXCODE_E2E_KEEP_HOME_ON_FAIL=1,
          // If the run fails, HOME is retained (setting.json/credentials/db is the key evidence of the failure.
          // r3-rerun §49 was deleted because home was deleted and settings could only be reversed from run.log). PASS behavior remains unchanged.
          if (exitCode !== 0 && process.env.PIXCODE_E2E_KEEP_HOME_ON_FAIL === "1") {
            console.warn(`[e2e] keeping failure home for diagnosis: ${E2E_HOME_DIR}`);
          } else {
            await cleanupE2EDirectory("onComplete-home", E2E_HOME_DIR, true);
          }
          await cleanupE2EDirectory("onComplete", E2E_RUN_CACHE_DIR);
        }
      });
    } catch (error) {
      onCompleteError = error;
    } finally {
      e2eReporter.writeSummary(exitCode);
      armE2ERunnerExitWatchdog(exitCode);
    }
    if (onCompleteError) {
      throw onCompleteError;
    }
  },
};
