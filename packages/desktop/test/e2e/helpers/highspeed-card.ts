import { TID_CHAT_MODEL_SELECT_TRIGGER } from "@pixcode/shared/test-ids";
import {
  E2E_ACCOUNT_PLAN_PROVIDER_ID,
  E2E_PLAN_FIRST_MODEL,
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
  seedHighspeedLoginCredential,
  seedPersistedModelSelection,
  seedStartPlanRecommendationDismissed,
  waitForSelectedModel,
} from "./model-provider-restart.js";
import { skipOccupationOnboardingIfPresent } from "./occupation-onboarding.js";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Model,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "./v4-conversation.js";

interface HighspeedEntranceProbe {
  observer: MutationObserver;
  state: { diffusionMounted: boolean };
}

interface HighspeedComposerProbe {
  observer: MutationObserver;
  state: { highspeedSeen: boolean };
}

export interface HighspeedEntranceSnapshot {
  /** Check whether the diffusion Canvas has been mounted after the probe is started; it is null when the probe is missing to prevent negative assertions from idling. */
  diffusionMounted: boolean | null;
  entrance: string | null;
  modelIndicatorVisible: boolean;
  phase: string | null;
}

// Bug root cause: the difference between Team Coding Plan and account provider accelerator card in Built-in Provider Config (revision 31)
// The only builtinModelIds left are GLM-5.3 / GLM-5.3-Flash. If you continue to seed GLM-5.2, it will be judged as an out-of-directory model.
// toolbar falls back to the first model, and waitForSelectedModel fails before drawing a card. Instead use GLM-5.3, which is common to both directories.
const HIGHSPEED_E2E_MODEL = E2E_PLAN_FIRST_MODEL;
const HIGHSPEED_E2E_CONNECTION = {
  kind: "team-coding-plan",
  productId: "product-team-a",
  organizationId: "org-team-a",
  projectId: "proj-team-a",
} as const;

declare global {
  interface Window {
    __pixcodeHighspeedEntranceProbe?: HighspeedEntranceProbe;
    __pixcodeHighspeedComposerProbe?: HighspeedComposerProbe;
  }
}

/**
 * Common preparations for Highspeed card drawing case: Coding Plan credentials, Team scope, session model and Host Mock scenario
 * (Scenes are injected according to spec files, see highspeed-mock-env.ts). Related cases take the same preparation link,
 * The `hit-fast` case is therefore also a forward comparison of the qualification link, and the negative assertion of the unselected class case will not pass through.
 */
export async function prepareHighspeedDrawWorkspace() {
  // Root cause of the bug: The career guide determines the first run by "whether the machine already has a Task", and the isolation HOME of each spec does not have a Task.
  // Booting will overwrite the workspace, prepareV4ConversationE2E fails directly before waiting for the main interface, and none of the Highspeed assertions are executed.
  // Skip booting by real UI (same helper as other cases), without forging boot records.
  await skipOccupationOnboardingIfPresent();
  await prepareV4ConversationE2E({ skipProvider: true });
  await seedAccountProviderOAuthCredential();
  // Highspeed reasoning and draw share dual credentials; ordinary card drawing mocks will bypass reasoning authentication, but return cases during the creation period will not.
  // When the login JWT is missing, prepareTurn will degrade before injecting execution Selection, and the test cannot enter the target failure point.
  await seedHighspeedLoginCredential();
  // After refactoring, the connection mode of Provider records structured selection by family (no longer `coding-plan:<id>` string key),
  // And E2E_ACCOUNT_PLAN_PROVIDER_ID is the Team Coding Plan, and the Team scope must be seeded together.
  // Otherwise, the account access context cannot be resolved during the accelerator card request period.
  await seedAccountProviderConnectionSelection(HIGHSPEED_E2E_CONNECTION);
  // Reason for repair: Seed's account provider login identity has experience quota under Start Plan mock, and will pop up when submitting.
  // "Experience package has available quota" is recommended and blocks the first round of sending (the local rerun video stops in this pop-up window, and the use case as a whole times out).
  // The Highspeed use case does not validate this recommendation and is closed based on the user's "Don't prompt again" preference.
  await seedStartPlanRecommendationDismissed();
  // Bug root cause: Team Coding Plan Since 2026-09-10, the official request link only accepts HTTPS Endpoint. old implementation
  // Provider is rewritten as HTTP Mock Endpoint. Each round fails in the model creation stage, turn fails, and timeline
  // is empty. Keep the built-in HTTPS Endpoint, played back by wdio's Coding Plan data plane proxy.
  await seedPersistedModelSelection({
    modelId: HIGHSPEED_E2E_MODEL,
    providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
    // The medium of the old fixture is no longer in the GLM-5.3 directory and will be blocked by sending verification before drawing the card.
    reasoningLevel: "high",
  });

  await restartIntoWorkspace();
  // Reason: The draft selection that has been initialized before restarting will not be overwritten by the Recent seed; the draw card use case is selected through the real menu
  // Front-end the Team model to avoid mistesting draft preference recovery before drawing cards. The cold start preference is covered by a separate use case.
  // The team menu is branched by connection identity, and registry-provider:<id> is no longer used, otherwise the real team row cannot be found.
  const connectionKey = JSON.stringify([
    "account-provider",
    HIGHSPEED_E2E_CONNECTION.kind,
    HIGHSPEED_E2E_CONNECTION.productId,
    HIGHSPEED_E2E_CONNECTION.organizationId,
    HIGHSPEED_E2E_CONNECTION.projectId,
  ]);
  const teamSelector = `[data-model-provider-key=${JSON.stringify(connectionKey)}]`;
  // Reason for repair: After Windows CI cold start, Team Plan entry project verification (coding-plan-availability) is later than the menu
  // It is not completed until it is opened, and the team line is re-hanged or the menu is closed: the old element click reports "element wasn't found", or within 5s
  // Not clickable. Re-query the team row in each round. When the menu is closed, re-expand it according to the real entrance until the click is successful.
  await browser.waitUntil(
    async () => {
      const team = $(teamSelector);
      if (await team.isClickable().catch(() => false)) {
        return team.click().then(
          () => true,
          () => false,
        );
      }
      const providerTrigger = $('[data-testid="composer-provider-trigger"]');
      if (await providerTrigger.isClickable().catch(() => false)) {
        if ((await providerTrigger.getAttribute("aria-expanded")) !== "true") {
          await providerTrigger.click().catch(() => undefined);
        }
        return false;
      }
      const modelTrigger = $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
      if ((await modelTrigger.getAttribute("aria-expanded").catch(() => null)) !== "true") {
        await modelTrigger.click().catch(() => undefined);
      }
      return false;
    },
    {
      timeout: 30_000,
      interval: 500,
      timeoutMsg: `Model menu has no clickable team row: ${connectionKey}`,
    },
  );
  await browser.keys("Escape");
  await switchV4Model(E2E_ACCOUNT_PLAN_PROVIDER_ID, HIGHSPEED_E2E_MODEL, "high");
  await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, HIGHSPEED_E2E_MODEL);
}

/**
 * Send one round and wait until the reply falls into the timeline, pane exits the running state.
 * prompt must not contain replyToken: timelineText contains user message, otherwise it will be sent instantly (turn has not yet entered the running state,
 * canStop is still false), it will be misjudged to be completed, and the next round will be queued as busy input.
 */
export async function sendHighspeedTurnAndWaitCompleted(prompt: string, replyToken: string) {
  if (prompt.includes(replyToken)) {
    throw new Error(`Highspeed turn prompt must not contain the reply token ${replyToken}`);
  }
  await sendV4Prompt(prompt);
  await waitForV4TimelineContaining(replyToken);
  await waitForV4Pane(
    (snapshot) => !snapshot.canStop && snapshot.timelineText.includes(replyToken),
    `Pane is still running after the Highspeed mock turn completed: ${replyToken}`,
    90000,
  );
}

export async function waitForHighspeedComposer(timeoutMsg: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(() => Boolean(document.querySelector('[data-highspeed-composer="true"]'))),
    { timeout: 30000, timeoutMsg },
  );
}

export async function waitForHighspeedComposerCleared(timeoutMsg: string) {
  await browser.waitUntil(
    async () => browser.execute(() => !document.querySelector('[data-highspeed-composer="true"]')),
    { timeout: 30000, timeoutMsg },
  );
}

// Fix: Chromium reports when Windows turns off "client area animation" (which is the default for CI's LocalSystem sessions)
// prefers-reduced-motion: reduce, the product skips the diffusion Canvas according to the design (mount and uninstall, MutationObserver callback
// when the node is no longer in the subtree), the diffusion probe will never remember it. Explicitly simulate no-preference before probe, restoring forward control.
async function forceMotionPreference() {
  await browser.electron.execute(async (electron) => {
    const window = electron.BrowserWindow.getAllWindows().find(
      (candidate) => !candidate.isDestroyed() && candidate.isVisible(),
    );
    if (!window) throw new Error("No visible Electron window");
    const devtools = window.webContents.debugger;
    if (!devtools.isAttached()) devtools.attach("1.3");
    await devtools.sendCommand("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
  });
}

/** From now on, it is recorded whether the diffusion Canvas has been mounted; it is judged by the new node, and it can also be recorded if it is uninstalled soon after being mounted. */
export async function startHighspeedEntranceProbe() {
  await forceMotionPreference();
  await browser.execute(() => {
    window.__pixcodeHighspeedEntranceProbe?.observer.disconnect();
    const state = { diffusionMounted: false };
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of Array.from(record.addedNodes)) {
          if (
            node instanceof Element &&
            (node.matches('[data-testid="highspeed-diffusion-canvas"]') ||
              node.querySelector('[data-testid="highspeed-diffusion-canvas"]') !== null)
          ) {
            state.diffusionMounted = true;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.__pixcodeHighspeedEntranceProbe = { observer, state };
  });
}

/** Stop the probe and read the admission snapshot: admission method, background stage, whether the model logo has been presented, and whether the diffusion Canvas has been mounted during the period. */
export function takeHighspeedEntranceProbe(): Promise<HighspeedEntranceSnapshot> {
  return browser.execute(() => {
    const probe = window.__pixcodeHighspeedEntranceProbe;
    probe?.observer.disconnect();
    delete window.__pixcodeHighspeedEntranceProbe;
    const surface = document.querySelector<HTMLElement>('[data-highspeed-composer="true"]');
    return {
      diffusionMounted: probe ? probe.state.diffusionMounted : null,
      entrance: surface?.getAttribute("data-highspeed-entrance") ?? null,
      modelIndicatorVisible:
        document.querySelector('[data-highspeed-model-indicator="true"]') !== null,
      phase:
        surface
          ?.querySelector('[data-testid="highspeed-composer-background"]')
          ?.getAttribute("data-phase") ?? null,
    };
  });
}

/**
 * From this moment on, record whether the input box has been entered. Highspeed: monitor node additions and `data-highspeed-composer` at the same time
 * Attribute flipping can be remembered even if you exit quickly after entering, so as to avoid missing the sample and flashing in the middle just at the end.
 */
export async function startHighspeedComposerProbe() {
  await browser.execute(() => {
    window.__pixcodeHighspeedComposerProbe?.observer.disconnect();
    const state = {
      highspeedSeen: document.querySelector('[data-highspeed-composer="true"]') !== null,
    };
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-highspeed-composer="true"]')) state.highspeedSeen = true;
    });
    observer.observe(document.body, {
      attributeFilter: ["data-highspeed-composer"],
      attributes: true,
      childList: true,
      subtree: true,
    });
    window.__pixcodeHighspeedComposerProbe = { observer, state };
  });
}

/** Stop the probe; return null when the probe is missing. The caller can use `toBe(false)` to assert to avoid negative assertions passing by empty. */
export function takeHighspeedComposerProbe(): Promise<boolean | null> {
  return browser.execute(() => {
    const probe = window.__pixcodeHighspeedComposerProbe;
    probe?.observer.disconnect();
    delete window.__pixcodeHighspeedComposerProbe;
    return probe ? probe.state.highspeedSeen : null;
  });
}

export async function waitForHighspeedStatusTag(timeoutMsg: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(() => Boolean(document.querySelector('[data-highspeed-status-tag="true"]'))),
    { timeout: 30000, timeoutMsg },
  );
}

/** The Highspeed logo is rendered in turn groups, and the number is the number of accelerated turns. */
export function countHighspeedStatusTags(): Promise<number> {
  return browser.execute(
    () => document.querySelectorAll('[data-highspeed-status-tag="true"]').length,
  );
}
