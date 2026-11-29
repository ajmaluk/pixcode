import { describe, expect, it } from "vitest";
import { createE2EStartupCredentialSeed } from "#e2e/helpers/e2e-startup-credentials";

const restoredOAuthCredentials = {
  "oauth:active_provider": "supabase",
  "oauth:zai:access_token": "fake-access-token",
  "oauth:zai:user_info": "{}",
  pixcodejwttoken: "fake-pixcode-jwt",
};

describe("desktop e2e startup credentials", () => {
  it.each([
    undefined,
    [],
    ["./test/e2e/**/*.test.ts"],
    ["/repo/packages/desktop/test/e2e/new-unregistered-feature.test.ts"],
    ["C:\\repo\\packages\\desktop\\test\\e2e\\new-unregistered-feature.test.ts"],
    ["/repo/packages/desktop/test/e2e/browser/design/browser-human-viewport-preference.test.ts"],
    ["/repo/packages/desktop/test/e2e/browser/permissions/browser-permission-prompt.test.ts"],
  ])("defaults to no account when no account fixture is declared: %j", (specs) => {
    expect(
      createE2EStartupCredentialSeed({
        specs,
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });

  it("explicit account mock keeps OAuth, does not inject JWT, and does not mutate input", () => {
    const fixture = Object.freeze({ ...restoredOAuthCredentials });
    expect(
      createE2EStartupCredentialSeed({
        specs: ["coding-plan-team-usage.test.ts"],
        accountMock: true,
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials: fixture,
      }),
    ).toEqual({
      auth_token: "fake-auth-token",
      "oauth:active_provider": "supabase",
      "oauth:zai:access_token": "fake-access-token",
      "oauth:zai:user_info": "{}",
    });
    expect(fixture.pixcodejwttoken).toBe("fake-pixcode-jwt");
  });

  it("remote replay stays anonymous and ignores the local account mock", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: ["provider-family-responsive.test.ts"],
        remoteProfile: true,
        accountMock: true,
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });
  it.each([
    "automations-custom-monthly-interval.test.ts",
    "automations-custom-yearly-schedule.test.ts",
    "automations-workflows-hub.test.ts",
  ])("local automation spec %s does not seed a fake account that blocks forms", (spec) => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [`/repo/packages/desktop/test/e2e/${spec}`],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });

  it("sidebar close/restore does not seed a fake identity that blocks interaction", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: ["/repo/packages/desktop/test/e2e/ui-shell/panels/side-pane-scope.test.ts"],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });
  it("remote runner Personal Provider replay does not seed a fake identity that reaches the real control plane", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: ["conversation-session-r3-ack-loss.test.ts"],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
        remoteProfile: true,
      }),
    ).toEqual({});
  });
  it.each([
    "conversation-session-r3-live-account-provider-team.test.ts",
    "conversation-session-share-ssh-artifact.test.ts",
  ])("real account import spec %s does not mix in the default fake OAuth identity", (spec) => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [
          `/repo/packages/desktop/test/e2e/conversation-session/manual-review/pending/${spec}`,
        ],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });
  it.each([
    "conversation-session-offpeak-subagent-model-inheritance.test.ts",
    "conversation-session-off-peak-invalid-ticket.test.ts",
    "conversation-session-off-peak-team-plan.test.ts",
    "coding-plan-upgrade-webview-refresh-provider.test.ts",
    "marketing-touch-rewards.test.ts",
  ])("%s keeps the JWT needed for local Start balance/request auth", (spec) => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [spec],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }).pixcodejwttoken,
    ).toBe("fake-pixcode-jwt");
  });
  it("provider-responsive spec keeps the JWT needed by the local balance mock", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [
          "/repo/packages/desktop/test/e2e/settings/providers/provider-family-responsive.test.ts",
        ],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }).pixcodejwttoken,
    ).toBe("fake-pixcode-jwt");
  });
  it("provider-only cold-restore spec does not seed a fake login state that reaches the account control plane", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [
          "/repo/packages/desktop/test/e2e/conversation-session/runtime/conversation-session-unbound-resume.test.ts",
        ],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });

  it.each([
    "conversation-session-preview-image-actions.test.ts",
    "conversation-session-v4-composer-toolbar.test.ts",
    "conversation-session-draft-model-switch-first-send.test.ts",
    "conversation-session-composer-draft-switching.test.ts",
    "conversation-session-ssh-provisioning-failure.test.ts",
    "conversation-session-local-conversation-identity.test.ts",
    "conversation-session-empty-completion-retry.test.ts",
    "command-center-focus.test.ts",
    "project-native-directory-picker.test.ts",
    "shortcut-settings-key-search.test.ts",
    "shortcut-settings-rebind.test.ts",
    "conversation-session-settings-connection-completion.test.ts",
    "conversation-session-project-device-selection.test.ts",
    "conversation-session-project-settings-return.test.ts",
    "conversation-session-background-connection.test.ts",
    "conversation-session-remote-project-handoff.test.ts",
    "conversation-session-web-remote-project-directory.test.ts",
    "conversation-session-web-remote-unread.test.ts",

    "conversation-session-existing-remote-project.test.ts",
    "conversation-session-chat-device-return.test.ts",
  ])("local interaction spec %s does not seed an unrelated account identity", (spec) => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [`/repo/packages/desktop/test/e2e/conversation-session/${spec}`],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });

  it.each([
    "conversation-session-automation-cron-create.test.ts",
    "conversation-session-fork-merged-assistant.test.ts",
    "conversation-session-goal-run-cases.test.ts",
    "conversation-session-running-guide-steer.test.ts",
    "conversation-session-tool-cross-product.test.ts",
    "conversation-session-assistant-preview-cards.test.ts",
    "conversation-session-v4-fork-edit-branch.test.ts",
  ])("fork/goal/tool spec %s does not seed an unrelated account identity", (spec) => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [`/repo/packages/desktop/test/e2e/conversation-session/${spec}`],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });

  it("ordinary conversation spec injects neither OAuth display state nor JWT", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [
          "/repo/packages/desktop/test/e2e/conversation-session/queue/conversation-session-v4-sendnow.test.ts",
        ],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({});
  });

  it("JWT 401 auto-logout spec keeps the full restored OAuth fixture", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: ["/repo/packages/desktop/test/e2e/auth-config/session/jwt-401-auto-logout.test.ts"],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({
      auth_token: "fake-auth-token",
      ...restoredOAuthCredentials,
    });
  });

  it("Start Plan manual claim spec keeps the PixCode JWT needed by the claim API", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [
          "/repo/packages/desktop/test/e2e/ui-shell/marketing/marketing-touch-entitlement.test.ts",
        ],
        legacyAuthToken: "fake-auth-token",
        restoredOAuthCredentials,
      }),
    ).toEqual({
      auth_token: "fake-auth-token",
      ...restoredOAuthCredentials,
    });
  });

  it("share popover interaction has a local mock account state", () => {
    expect(
      createE2EStartupCredentialSeed({
        specs: [
          "./test/e2e/conversation-session/sharing/conversation-session-share-popover.test.ts",
        ],
        legacyAuthToken: "legacy",
        restoredOAuthCredentials: { pixcodejwttoken: "local-only" },
      }).pixcodejwttoken,
    ).toBe("local-only");
  });
});
