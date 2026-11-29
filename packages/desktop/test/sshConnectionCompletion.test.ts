import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureSSHProjectDirectoryStep, waitForSSHDirectoryStep } from "#e2e/helpers/ssh-remote-p0";

vi.mock("#e2e/helpers/desktop-app", () => ({}));
vi.mock("#e2e/helpers/custom-openai-provider-store", () => ({}));
vi.mock("#e2e/helpers/v4-conversation", () => ({
  startNewV4Draft: vi.fn(() => {
    throw new Error(
      "a project selection flow is still running; must not create a draft and reopen the wizard",
    );
  }),
}));

type Step =
  | "install"
  | "connecting"
  | "directory"
  | "project-form"
  | "closing-form"
  | "project-picker"
  | "project-picker-loading"
  | "project-picker-error"
  | "closed"
  | "error"
  | "updating"
  | "unexpected-confirm";

function installBrowserFixture(initialStep: Step, followingSteps: Step[] = []) {
  let step = initialStep;
  const install = {
    textContent: "Install and continue",
    disabled: false,
    getClientRects: () => [1],
    click: vi.fn(() => {
      step = "closed";
    }),
  };
  const dialog = { querySelectorAll: () => (step === "install" ? [install] : []) };
  const confirmation = {
    disabled: false,
    getClientRects: () => [1],
    closest: () => ({ dataset: { confirmIntent: "source-server-force-update" } }),
    click: vi.fn(),
  };
  const document = {
    querySelectorAll: () =>
      ["project-form", "closing-form"].includes(step)
        ? [
            {
              closest: () => ({
                getAttribute: () => (step === "project-form" ? "open" : "closed"),
              }),
            },
          ]
        : [],
    querySelector: (selector: string) => {
      if (selector === '[data-testid="ssh-dialog"]')
        return [
          "closed",
          "project-picker",
          "project-picker-loading",
          "project-picker-error",
        ].includes(step)
          ? null
          : dialog;
      if (selector === '[data-testid="remote-project-new"]' && step.startsWith("project-picker"))
        return {
          disabled: step !== "project-picker",
          closest: () => ({
            querySelector: () =>
              step === "project-picker-error"
                ? {
                    getClientRects: () => [1],
                    innerText: "SourceServerWorkspaceIdentityConflictError: /work",
                  }
                : null,
          }),
        };
      if (selector === '[data-testid="ssh-success"]' && step === "directory") {
        return { getClientRects: () => [1] };
      }
      if (selector === '[data-testid="ssh-error"]' && ["error", "updating"].includes(step)) {
        return {
          getClientRects: () => [1],
          innerText: step === "updating" ? "Updating\nCancel connection" : "Authentication failed",
        };
      }
      if (
        selector === '[data-testid="ssh-dialog"] [data-remote-connection-status="connecting"]' &&
        step === "updating"
      ) {
        return { getClientRects: () => [1] };
      }
      if (selector === '[data-testid="confirm-dialog-confirm"]' && step === "unexpected-confirm") {
        return confirmation;
      }
      return null;
    },
  };
  const waitUntil = vi.fn(
    async (predicate: () => Promise<boolean>, options: { timeoutMsg: string }) => {
      // Virtual polling only controls browser boundaries; a separate VM executes the actual helper callbacks, avoiding duplication of the state machine under test.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (await predicate()) return;
        step = followingSteps.shift() ?? step;
      }
      throw new Error(options.timeoutMsg);
    },
  );
  vi.stubGlobal("browser", {
    execute: async (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
      runInNewContext(`(${fn.toString()})(...args)`, { document, args }),
    waitUntil,
  });
  return { install, confirmation };
}

afterEach(() => vi.unstubAllGlobals());

describe("Waiting for SSH connection to complete", () => {
  it("Returns closed when the wizard is actually closed and there is no project selection page", async () => {
    installBrowserFixture("closed");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).resolves.toBe("closed");
  });

  it("It can be completed even after the wizard is closed after initial installation is confirmed.", async () => {
    const { install } = installBrowserFixture("install");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).resolves.toBe("closed");
    expect(install.click).toHaveBeenCalledOnce();
  });

  it("The directory page still returns the independent directory completion state", async () => {
    installBrowserFixture("directory");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).resolves.toBe("directory");
  });

  it("The project selection page replaces the connection wizard and continues the current process, no longer opening the blocked sidebar.", async () => {
    installBrowserFixture("project-picker");
    await expect(
      ensureSSHProjectDirectoryStep(
        { host: "127.0.0.1", port: 43210, username: "dev", password: "fixture" },
        "E2E_SSH_COMPLETION",
      ),
    ).resolves.toBeUndefined();
  });

  it("Don't treat the connection wizard disappearing as complete while the project list is still loading", async () => {
    installBrowserFixture("project-picker-loading");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).rejects.toThrow(
      "SSH deployment/connection did not finish",
    );
  });

  it("Do not announce success in advance during connection", async () => {
    installBrowserFixture("connecting");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).rejects.toThrow(
      "SSH deployment/connection did not finish",
    );
  });

  it("Project list error immediately brings up the original cause without waiting for the new project button which was disabled by the error", async () => {
    installBrowserFixture("project-picker-error");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).rejects.toThrow(
      "SourceServerWorkspaceIdentityConflictError: /work",
    );
  });

  it("The connection error directly carries the original reason for failure", async () => {
    installBrowserFixture("error");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).rejects.toThrow(
      "SSH connection failed: Authentication failed",
    );
  });

  it("The error panel during the upgrade continues to wait until the directory entry is ready before it is completed.", async () => {
    installBrowserFixture("updating", ["updating", "directory"]);
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).resolves.toBe("directory");
  });

  it("Error still reported immediately after upgrade fails", async () => {
    installBrowserFixture("updating", ["error"]);
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).rejects.toThrow(
      "SSH connection failed: Authentication failed",
    );
  });

  it("The original deployment timeout boundary is retained when the upgrade is not completed.", async () => {
    installBrowserFixture("updating");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).rejects.toThrow(
      "SSH deployment/connection did not finish",
    );
  });

  it("Do not confirm installation and actions other than boundary prompts", async () => {
    const { confirmation } = installBrowserFixture("unexpected-confirm");
    await expect(waitForSSHDirectoryStep("E2E_SSH_COMPLETION")).rejects.toThrow(
      "unexpected confirmation intent: source-server-force-update",
    );
    expect(confirmation.click).not.toHaveBeenCalled();
  });
});

it("After the existing device connection is completed, return to the open project form, and the directory intention can continue.", async () => {
  installBrowserFixture("project-form");
  await expect(waitForSSHDirectoryStep("E2E_PROJECT_FORM")).resolves.toBe("directory");
});
it("Do not misjudge unfinished connections as completed when the original form is being closed.", async () => {
  installBrowserFixture("closing-form");
  await expect(waitForSSHDirectoryStep("E2E_PROJECT_FORM")).rejects.toThrow(
    "SSH deployment/connection did not finish",
  );
});
