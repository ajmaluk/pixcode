export const CODING_PLAN_TEAM_MOCK_BASE_URL_ENV = "PIXCODE_CODING_PLAN_TEAM_MOCK_BASE_URL";
export const CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV = "PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL";

type MutableEnvironment = Record<string, string | undefined>;

export function isOffPeakTeamPlanSpec(specs: readonly string[]) {
  return specs.some((spec) => spec.endsWith("conversation-session-off-peak-team-plan.test.ts"));
}

const CODING_PLAN_COMMON_ENV_KEYS = [
  "PIXCODE_BASE_URL",
  "PIXCODE_ENDPOINT_ORIGIN",
  "PIXCODE_TEST_BASE_URL",
  "PIXCODE_E2E_CODING_PLAN_MOCK_URL",
] as const;

const CODING_PLAN_TEAM_SPEC_MARKERS = [
  "conversation-session-toolsearch",
  // Native MCP returns to the simulated plan login state, and the account control plane must also remain local.
  "conversation-session-mcp-async-startup-wait.test.ts",
  "conversation-session-tool-discovery-card.test.ts",
  // Remote navigation acceptance does not rely on online announcements; it isolates the account control surface to avoid marketing pop-ups blocking connection interactions.
  "conversation-session-rpn-project-navigation.test.ts",
  "conversation-session-ssh-disconnect-experience.test.ts",
  "conversation-session-ssh-remote-cold-reconnect.test.ts",
  "conversation-session-r3-mixed-entries.test.ts",
  "conversation-session-r3-mobile.test.ts",
  // Switch the remote Composer back to the active package: the local machine and the container (via SSH reverse tunnel) share the same account mock.
  "conversation-session-remote-composer-plan-reselect.test.ts",
  "conversation-session-remote-composer-plan-switch-wait-provisioning.test.ts",
  // Simulating the login state to access the online account interface will trigger a 401 pop-up window, blocking the real hover of the logo and screenshots.
  "settings-ui-polish.test.ts",
  "settings-ui-polish-ssh.test.ts",
  "side-pane-tabs-responsive-interactions.test.ts",
  "conversation-session-share-tool-presentation.test.ts",
  // The publishing entrance requires login; omitting this use case will seed anonymous accounts, and even the share button will not be displayed.
  "conversation-session-share-publish-import.test.ts",
  // The sharing pop-up window only tests Desktop interaction, and account and package bypass requests must be kept locally.
  "conversation-session-share-popover.test.ts",
  "conversation-session-start-plan-independent.test.ts",
  // Create buried points to return and reuse the local account control surface to avoid initialization/sending access to the real package and login services.
  "conversation-session-create-telemetry.test.ts",
  "conversation-session-automation-run-title-stable.test.ts",
  "coding-plan-team-usage.test.ts",
  "coding-plan-entitlement-presentation.test.ts",
  "provider-family-responsive.test.ts",
  "provider-builtin-refresh-failure.test.ts",
  // The Start use case for new domestic accounts requires that both Start balance and profile fall on the isolated account control plane.
  "start-plan-cn-unlinked-login.test.ts",
  // Store login area use cases are seeded in sequence to create synthetic logins; account bypass requests must stay local,
  // Otherwise, online 401 will pop up the login expiration dialog box and block the store.
  "plugin-store-login-region.test.ts",
  // Bugfix: The case of refreshing the sub-agent catalog after logging in shares the team mock with the package usage case.
  // This entry must be retained when extracting the spec judgment, otherwise the worker will lack the mock before the business assertion when running alone.
  "subagent-coding-plan-login-catalog-stale.test.ts",
  "conversation-session-model-provider-restart-recovery.test.ts",
  "conversation-session-model-provider-settings-transition.test.ts",
  "conversation-session-model-provider-effective-selection.test.ts",
  // The account package branch for draft model migration requires an activated personal/team package and injectable client/configs.
  "conversation-session-draft-model-migration-account-plan.test.ts",
  "conversation-session-worker-effective-selection.test.ts",
  "highspeed-owner-compat.test.ts",
  "highspeed-owner-ui-race.test.ts",
  "conversation-session-model-provider-turbo-recovery.test.ts",
  "conversation-session-model-provider-turbo-switch.test.ts",
  // The Highspeed card drawing case must be qualified according to the rights and interests of the Coding Plan. When there is no team mock, the card drawing entrance will not be exposed.
  "conversation-session-highspeed-card.test.ts",
  "conversation-session-highspeed-card-draw-timeout.test.ts",
  "conversation-session-highspeed-card-draw-miss.test.ts",
  // The return case during the creation period also relies on the same Team rights; missing allocation will cause the fake account to request the real control plane.
  // Login expiration popup blocks workspace before Highspeed assertion.
  "conversation-session-highspeed-card-fallback-unlocks-model.test.ts",
  "conversation-session-highspeed-card-admission-retains-draft.test.ts",
  "conversation-session-highspeed-queue-edit.test.ts",
  "conversation-session-model-provider-plan-surface.test.ts",
  // Bug reason: Continuous die cutting playback also seeded the simulated login state; when the control plane was not isolated, online 401
  // A login expiration pop-up window will be triggered, covering the second round of model menu, resulting in failure unrelated to die cutting.
  "conversation-session-active-model-context.test.ts",
  // The project Token's network disconnection recovery requires the certificate replacement fault switch on the team account control plane and the default package data plane recovery.
  "conversation-session-project-token-network-retry.test.ts",
  "conversation-session-off-peak-team-plan.test.ts",
  // Bug reason: There is only a ticket collection gateway mock and no account control plane. The current Registry will correctly determine that there is no idle time.
  // model, causing OffPeakCreate not to be exposed. Reuse the normal account parsing front-end and do not insert static lists into the product.
  "conversation-session-offpeak-create.test.ts",
  "conversation-session-offpeak-create-existing-session.test.ts",
  "conversation-session-offpeak-subagent-model-inheritance.test.ts",
  "conversation-session-off-peak-invalid-ticket.test.ts",
  "off-peak-create-manage.test.ts",
  // The homepage layout and quota access control also rely on the Registry's account model facts, and the account retrieval gateway does not provide these data.
  "off-peak-automations-home-layout.test.ts",
  "off-peak-limit-pre-gate.test.ts",
] as const;

export function shouldPrepareCodingPlanTeamMock(specs: readonly string[]) {
  return specs.some((spec) => {
    const normalized = spec.replaceAll("\\", "/").replace(/^\.\//u, "");
    return (
      // The scenario glob has not been expanded in the launcher, and the shared mock needs to be started in advance; the worker still decides whether to use it based on specific use cases.
      (/^test\/e2e\/(?:\*\*\/|conversation-session\/|settings\/providers\/|automations\/|coding-plan\/|ui-shell\/)/u.test(
        normalized,
      ) &&
        /[*?[{]/u.test(normalized)) ||
      CODING_PLAN_TEAM_SPEC_MARKERS.some((marker) => normalized.includes(marker))
    );
  });
}

export function applyCodingPlanTeamMockEnv(environment: MutableEnvironment, baseUrl: string) {
  environment[CODING_PLAN_TEAM_MOCK_BASE_URL_ENV] = baseUrl;
  environment.PIXCODE_ENV = "test";
  for (const key of CODING_PLAN_COMMON_ENV_KEYS) {
    environment[key] = baseUrl;
  }
}

/**
 * Bug reason: When team mock only takes over the PixCode control plane, the synthetic login account bypass request may still hit the real business domain.
 * A rejected 401 will clear the login status and pop up the login expiration dialog box.
 * Correction: Seed synthetic login use cases and point the business domain to the same team mock; mock returns 404 for uncovered paths.
 * It will not be regarded as a failed login. Must be written into the worker environment before Electron starts: the application is pulled up by ChromeDriver,
 * If you change process.env in the use case, the cold start application cannot be passed. It only takes effect for use cases in the list to avoid changing the business domains of other use cases.
 */
const BUSINESS_TEAM_MOCK_SPEC_MARKERS = ["plugin-store-login-region.test.ts"] as const;

export function applyBusinessTeamMockEnv(
  environment: MutableEnvironment,
  baseUrl: string,
  specs: readonly string[],
) {
  const owned = {
    PIXCODE_BUSINESS_BASE_URL: baseUrl,
    PIXCODE_BUSINESS_LOGIN_URL: `${baseUrl}/api/auth/login`,
    PIXCODE_OAUTH_USERINFO_URL: `${baseUrl}/api/oauth/userinfo`,
  };
  const needed = specs.some((spec) =>
    BUSINESS_TEAM_MOCK_SPEC_MARKERS.some((marker) => spec.replaceAll("\\", "/").includes(marker)),
  );
  for (const [key, value] of Object.entries(owned)) {
    if (needed) environment[key] = value;
    else if (environment[key] === value) delete environment[key];
  }
}

export function clearCodingPlanTeamMockEnv(environment: MutableEnvironment, baseUrl: string) {
  clearOwnedEnvironmentValues(environment, baseUrl, [...CODING_PLAN_COMMON_ENV_KEYS]);
  if (environment[CODING_PLAN_TEAM_MOCK_BASE_URL_ENV] === baseUrl) {
    delete environment[CODING_PLAN_TEAM_MOCK_BASE_URL_ENV];
  }
}

export function applyCodingPlanUpgradeMockEnv(environment: MutableEnvironment, baseUrl: string) {
  environment[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV] = baseUrl;
  for (const key of CODING_PLAN_COMMON_ENV_KEYS) {
    environment[key] = baseUrl;
  }
  environment.VITE_CODING_PLAN_WEBVIEW_ORIGIN = baseUrl;
}

export function shouldReuseDesktopE2EBuild(environment: MutableEnvironment): boolean {
  // The child shard's dynamic ports are built later than the parent; build decisions and source code evidence must share this criterion.
  return (
    environment.PIXCODE_E2E_SKIP_BUILD === "1" &&
    !environment[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV]?.trim()
  );
}

export function clearCodingPlanUpgradeMockEnv(environment: MutableEnvironment, baseUrl: string) {
  clearOwnedEnvironmentValues(environment, baseUrl, [
    ...CODING_PLAN_COMMON_ENV_KEYS,
    "VITE_CODING_PLAN_WEBVIEW_ORIGIN",
  ]);
  if (environment[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV] === baseUrl) {
    delete environment[CODING_PLAN_UPGRADE_MOCK_BASE_URL_ENV];
  }
}

function clearOwnedEnvironmentValues(
  environment: MutableEnvironment,
  baseUrl: string,
  keys: readonly string[],
) {
  const ownedValues = new Set([baseUrl, `${baseUrl}/api/monitor/usage/quota/limit`]);
  for (const key of keys) {
    if (ownedValues.has(environment[key] ?? "")) {
      delete environment[key];
    }
  }
}
