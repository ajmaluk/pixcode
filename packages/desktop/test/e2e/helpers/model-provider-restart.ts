import { DatabaseSync } from "node:sqlite";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  PIXCODE_AGENT_PROVIDER,
  encodeCustomModelValue,
  onboardingRecordFileSchema,
  type ProviderFamilyConnectionSelection,
} from "@pixcode/shared";
import { TID_CHAT_MODEL_SELECT_TRIGGER, TID_V4_MODEL_CONFIG } from "@pixcode/shared/test-ids";
import { getE2EAppDataPaths } from "./desktop-app.js";
import { getUpstreamApiKey } from "./upstream-provider.js";
import { waitForSqliteTable } from "./e2e-sqlite-readiness.js";
import { resolveSeededReplayBaseUrl } from "./custom-openai-provider-store.js";
import {
  restartIntoWorkspacePreservingProfile as restartIntoWorkspacePreservingProfileFixture,
  restartIntoWorkspaceRestoringPreferences,
  type ModelProviderRestartOptions,
} from "./model-provider-restart-runtime.js";
import {
  seedPersonalProviderConfig,
  type PersonalProviderConfigSeed,
  type SeedReplayProviderModel,
} from "./model-provider-restart-config.js";
import { getV4DraftThoughtState } from "./v4-conversation.js";
import { skipOccupationOnboardingIfPresent } from "./occupation-onboarding.js";

const paths = getE2EAppDataPaths();
const SETTINGS_FILE = join(paths.appDataDir, "setting.json");
const CREDENTIALS_FILE = paths.credentialsFile;
// The device-level boot record follows dataBaseDir, which is appDataDir under E2E isolation HOME.
const ONBOARDING_RECORD_FILE = join(paths.appDataDir, "onboarding-record.json");
const ACCOUNT_PROVIDER_E2E_USER_ID = "account-provider-e2e-user";
async function currentComposerRecentKey(): Promise<string> {
  return browser.execute((workspacePath) => {
    // The first draft may not yet have a navigation cache; read the current draft owner directly, without using old workspace keys or guessing projects.
    const state = (
      window as Window & {
        __pixcodeSessionStoreE2E?: {
          getState(): { workspaces: Record<string, { draftProjectId?: string | null }> };
        };
      }
    ).__pixcodeSessionStoreE2E?.getState().workspaces[workspacePath];
    if (!state) throw new Error(`Current workspace draft state is not ready: ${workspacePath}`);
    return `pixcode-composer-recent:v2:${JSON.stringify(["desktop", "local", state.draftProjectId ?? null])}`;
  }, paths.workspace);
}

export { seedTurboAgentStartupModel } from "./model-provider-restart-runtime.js";

// Legacy fixture IDs: PixCode no longer ships builtin PixCode/account provider providers, but older
// e2e helpers still seed account-provider snapshots with stable local IDs.
export const E2E_ACCOUNT_PLAN_PROVIDER_ID = "e2e-account-team-coding-plan";
export const E2E_ACCOUNT_START_PROVIDER_ID = "e2e-account-start-plan";
export const E2E_ACCOUNT_API_PROVIDER_ID = "openai";
export const E2E_PLAN_FIRST_MODEL = "GLM-5.3";
export const E2E_PLAN_DEFAULT_MODEL = "GLM-5.2";
export const E2E_PLAN_NON_DEFAULT_MODEL = "GLM-5.3-Flash";
export const E2E_PLAN_TURBO_MODEL = "GLM-5-Turbo";

export async function seedAccountProviderConnectionSelection(
  selection: ProviderFamilyConnectionSelection,
) {
  await writeJsonPatch(SETTINGS_FILE, {
    providerFamilyConnectionSelections: {
      "account-provider": selection,
    },
    providerFamilyDomain: "account-provider",
    providerFamilyDomainMigrated: true,
  });
}

/** Turn off the "Experience package has available quota" pre-submission recommendation for use cases that do not verify the recommendation. */
export async function seedStartPlanRecommendationDismissed() {
  await writeJsonPatch(SETTINGS_FILE, { startPlanRecommendationDismissed: true });
}

export async function readAccountProviderConnectionSelection(): Promise<
  ProviderFamilyConnectionSelection | undefined
> {
  const settings = await readJson(SETTINGS_FILE);
  const selections = settings.providerFamilyConnectionSelections;
  if (!selections || typeof selections !== "object" || Array.isArray(selections)) {
    return undefined;
  }
  return (selections as { "account-provider"?: ProviderFamilyConnectionSelection })[
    "account-provider"
  ];
}

/**
 * Reason for repair: wdio's default login identity is pixcode-e2e-user, and the boot record only belongs to it; seed's account provider OAuth
 * After changing to account-provider-e2e-user, the product clicks "New Identity Unanswered Guide" and the career guide pops up late after the workspace is ready.
 * Override the Provider/Model menu (HS-E2E, I29, SIP, R95C of Windows CI all stop at the boot page).
 * These use cases do not validate the boot, and the seed identity is written along with the "boot closed" eligibility decision, as opposed to a real user.
 * Turns off boot equivalence; inherits the deviceMid of a file if it already exists and keeps a record of other identities.
 */
async function seedOnboardingDismissedFor(userId: string) {
  const current = await readJson(ONBOARDING_RECORD_FILE);
  const entries = Array.isArray(current.entries) ? current.entries : [];
  const decisions = (Array.isArray(current.decisions) ? current.decisions : []).filter(
    (decision) => (decision as { userId?: unknown }).userId !== userId,
  );
  const record = onboardingRecordFileSchema.parse({
    version: 2,
    deviceMid: typeof current.deviceMid === "string" ? current.deviceMid : "pixcode-e2e-device",
    entries,
    decisions: [
      ...decisions,
      {
        userId,
        status: "dismissed",
        reason: "user_closed",
        decidedAt: new Date().toISOString(),
      },
    ],
  });
  await mkdir(dirname(ONBOARDING_RECORD_FILE), { recursive: true });
  await writeFile(ONBOARDING_RECORD_FILE, JSON.stringify(record, null, 2), "utf-8");
}

export async function seedAccountProviderOAuthCredential() {
  await seedOnboardingDismissedFor(ACCOUNT_PROVIDER_E2E_USER_ID);
  await writeJsonPatch(CREDENTIALS_FILE, {
    "oauth:active_provider": "account-provider",
    "oauth:account-provider:access_token": "e2e-account-provider-oauth-token",
    "oauth:account-provider:user_info": JSON.stringify({
      displayName: "account provider E2E",
      id: ACCOUNT_PROVIDER_E2E_USER_ID,
      username: "account-provider-e2e-user",
    }),
  });
}

/**
 * After switching to the implanted account provider identity and restarting, wait for the career guidance determination of this identity to be finalized; when guidance is needed, skip it according to the real UI.
 * Reason for repair: When settings already have a career, the main interface is rendered first without waiting for judgment; the new identity has no boot record and no local tasks.
 * It is determined that guidance is needed to return later, and the entire guidance page covers the main interface. On Windows, the main interface is ready earlier than the judgment result.
 * Then the model selector cannot be clicked. There are only two facts to determine the outcome: the boot page has appeared, or the local boot record already has the identity.
 * (Answer, close or remain a user). You cannot regard the main interface being visible as ready, nor can you use fixed wait to guess the timing.
 */
export async function settleAccountProviderIdentityOnboarding() {
  await browser.waitUntil(
    async () =>
      (await $('[data-testid="onboarding-page"]').isExisting()) ||
      (await hasOnboardingIdentityRecord(ACCOUNT_PROVIDER_E2E_USER_ID)),
    {
      timeout: 30_000,
      timeoutMsg: "Occupation onboarding decision for the account provider identity did not settle",
    },
  );
  await skipOccupationOnboardingIfPresent();
}

async function hasOnboardingIdentityRecord(userId: string): Promise<boolean> {
  let raw: string;
  try {
    raw = await readFile(ONBOARDING_RECORD_FILE, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  const record = JSON.parse(raw) as {
    entries?: { userId?: string | null }[];
    decisions?: { userId?: string | null }[];
  };
  return [...(record.entries ?? []), ...(record.decisions ?? [])].some(
    (item) => item.userId === userId,
  );
}

/** Complete login JWT for E2E that requires Highspeed gateway authentication. */
export async function seedHighspeedLoginCredential() {
  await writeJsonPatch(CREDENTIALS_FILE, {
    pixcodejwttoken: "e2e-highspeed-pixcode-jwt",
  });
}

/**
 * Complete pixcode JWT for E2E that needs to actually enter the account provider Start Plan.
 *
 * Start Plan shares OAuth user identity with Personal Coding Plan, but requests authorization to read
 * `pixcodejwttoken`; Only the seed business access token will cause the menu to judge the Start Plan as unauthenticated.
 */
export async function seedAccountProviderStartPlanCredential() {
  await seedOnboardingDismissedFor(ACCOUNT_PROVIDER_E2E_USER_ID);
  await writeJsonPatch(CREDENTIALS_FILE, {
    "oauth:active_provider": "account-provider",
    "oauth:account-provider:access_token": "e2e-account-provider-oauth-token",
    "oauth:account-provider:user_info": JSON.stringify({
      displayName: "account provider E2E",
      id: ACCOUNT_PROVIDER_E2E_USER_ID,
      username: "account-provider-e2e-user",
    }),
    pixcodejwttoken: "e2e-account-provider-start-plan-jwt",
  });
}

export async function seedReplayProvider(params: {
  apiFormat?: PersonalProviderConfigSeed["apiFormat"];
  apiKey?: string;
  baseURL?: string;
  enabled?: boolean;
  id: string;
  models: readonly SeedReplayProviderModel[];
  name: string;
  templateId?: string;
}) {
  const baseURL = params.baseURL ?? (await resolveSeededReplayBaseUrl());
  if (!baseURL) {
    throw new Error("No replay Base URL is available; cannot seed the model provider restart case");
  }
  const provider: PersonalProviderConfigSeed = {
    id: params.id,
    label: params.name,
    ...(params.templateId ? { templateId: params.templateId } : {}),
    // The model rules of the built-in account provider are matched by anthropic-messages; if using OpenAI Chat Completions
    // Format override connection configuration, GLM builtin model rules will not hit, model is in Registry
    // due to lack of completeness option/properties filtered,UI The program model is not visible in the menu.
    apiFormat:
      params.apiFormat ??
      (params.id.startsWith("account:") ? "anthropic-messages" : "openai-chat-completions"),
    apiKey: params.apiKey ?? getUpstreamApiKey(),
    baseURL,
    enabled: params.enabled ?? true,
    models: params.models.map((input) =>
      typeof input === "string"
        ? { id: input }
        : {
            contextWindow: input.contextWindow,
            id: input.id,
            maxOutputTokens: input.maxOutputTokens ?? input.limit?.output,
            // Preserve the level declared by the scene to avoid rejecting the saved high/max preference after returning to disabled.
            reasoningLevel: input.reasoningLevel,
          },
    ),
  };
  await seedPersonalProviderConfig(paths.configFile, provider);
}

export async function seedPersistedModelSelection(params: {
  modelId: string;
  providerId: string;
  reasoningLevel: string;
}) {
  const key = await currentComposerRecentKey();
  await browser.execute(
    (recentKey, selection, appProvider) => {
      const previous = JSON.parse(window.localStorage.getItem(recentKey) ?? "{}");
      window.localStorage.setItem(
        recentKey,
        JSON.stringify({
          ...previous,
          modelSelection: {
            providerId: selection.providerId,
            modelId: selection.modelId,
            options: { reasoningLevel: selection.reasoningLevel },
          },
        }),
      );
      window.localStorage.setItem("pixcode-last-agent-provider", appProvider);
    },
    key,
    params,
    PIXCODE_AGENT_PROVIDER,
  );
}

export async function readLastSelectedAgentConfig() {
  const key = await currentComposerRecentKey();
  return await browser.execute((recentKey) => {
    const raw = window.localStorage.getItem(recentKey);
    if (!raw) return null;
    const recent: unknown = JSON.parse(raw);
    // Recent is extended to save models and permissions side by side; restart assertions are also compatible with old pure model seeds.
    const record = recent && typeof recent === "object" && !Array.isArray(recent) ? recent : null;
    const selection =
      record && "modelSelection" in record ? record.modelSelection : (record ?? recent);
    const candidate =
      selection && typeof selection === "object" && !Array.isArray(selection)
        ? (selection as {
            providerId?: unknown;
            modelId?: unknown;
            options?: { reasoningLevel?: unknown };
          })
        : null;
    if (
      !candidate ||
      typeof candidate.providerId !== "string" ||
      typeof candidate.modelId !== "string" ||
      candidate.providerId.length === 0 ||
      candidate.modelId.length === 0
    ) {
      return null;
    }
    return {
      schemaVersion: 1,
      model: `${candidate.providerId}/${candidate.modelId}`,
      thoughtLevel: candidate.options?.reasoningLevel ?? null,
    };
  }, key);
}

export async function waitForLastSelectedAgentConfig(params: {
  model: string;
  thoughtLevel: string;
}) {
  let latest: Awaited<ReturnType<typeof readLastSelectedAgentConfig>> = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await readLastSelectedAgentConfig();
        return Boolean(
          latest?.model.includes(params.model) && latest.thoughtLevel === params.thoughtLevel,
        );
      },
      {
        timeout: 30000,
        timeoutMsg: `last-selected config did not converge to ${params.model}/${params.thoughtLevel}`,
      },
    );
  } catch {
    const storedAgentPreferences = await browser.execute(() =>
      Object.fromEntries(
        Object.entries(window.localStorage).filter(([key]) =>
          key.startsWith("pixcode-last-agent-"),
        ),
      ),
    );
    throw new Error(
      `last-selected config did not converge to ${params.model}/${params.thoughtLevel}; actual=${JSON.stringify(latest)}, all preferences=${JSON.stringify(storedAgentPreferences)}`,
    );
  }
  return latest;
}

export async function seedGlobalAgentReasoningLevel(thoughtLevel: string) {
  const databasePath = join(paths.storageRoot, "cli", "db", "db.sqlite");
  // Bug root cause: workspace UI ready does not mean Agent DB migration ready; open writable DB directly
  // It will be unable to open when the parent directory has not been created, and it may even preemptively generate an empty library that lacks schema.
  await waitForSqliteTable(databasePath, "local_setting");
  const db = new DatabaseSync(databasePath);
  const now = Date.now();
  try {
    db.exec("pragma busy_timeout = 5000");
    // Root cause of the bug: Agent SQLite within the same spec will retain the last explicit thought across cases.
    // Only seed renderer localStorage cannot isolate cross-model defaults. Here, the Agent side front-end state is fixed,
    // Avoid I39's GLM high leaking to I42 and let the use case actually verify Turbo enabled → GLM default.
    db.prepare(`
      insert into local_setting (
        scope, scope_id, namespace, key, value, schema_version, time_created, time_updated
      ) values (?, ?, ?, ?, ?, ?, ?, ?)
      on conflict(scope, scope_id, namespace, key) do update set
        value = excluded.value,
        schema_version = excluded.schema_version,
        time_updated = excluded.time_updated
    `).run(
      "user",
      "default",
      "model",
      "reasoningLevel",
      JSON.stringify({ level: thoughtLevel }),
      1,
      now,
      now,
    );
  } finally {
    db.close();
  }
}

export async function waitForDraftThoughtLevelState(params: {
  current: string;
  values: readonly string[];
  timeoutMsg?: string;
}) {
  let latest: Awaited<ReturnType<typeof getV4DraftThoughtState>> | null = null;
  await browser.waitUntil(
    async () => {
      // Bugfix: The legacy workspace directory may still belong to the previous model; the current value and capability set are read first in V4
      // Projection of the current model to avoid misjudgment of Turbo binary state as off/high/max of the old model.
      latest = await getV4DraftThoughtState(paths.workspace);
      const actualValues = [...latest.values].sort();
      const expectedValues = [...params.values].sort();
      return (
        latest.current === params.current &&
        JSON.stringify(actualValues) === JSON.stringify(expectedValues)
      );
    },
    {
      timeout: 30000,
      timeoutMsg: params.timeoutMsg ?? `draft thought did not converge to ${params.current}`,
    },
  );
  return latest;
}

export async function waitForV4DraftModelConfig(params: { model: string; thought: string }) {
  let latest: { model: string | null; thought: string | null } | null = null;
  await browser.waitUntil(
    async () => {
      latest = await browser.execute((configTestId) => {
        const config = document.querySelector<HTMLElement>(`[data-testid="${configTestId}"]`);
        return {
          model: config?.dataset.model?.trim() || null,
          thought: config?.dataset.thought?.trim() || null,
        };
      }, TID_V4_MODEL_CONFIG);
      const modelMatches =
        latest.model === params.model || latest.model?.endsWith(`/${params.model}`) === true;
      return modelMatches && latest.thought === params.thought;
    },
    {
      timeout: 30000,
      timeoutMsg: `V4 draft config did not converge to ${params.model}/${params.thought}`,
    },
  );
  return latest;
}

export async function waitForPlanModelIoRequest(expectedText: string) {
  const debugDir = join(paths.homeDir, ".pixcode", "cli", "debug");
  let matched: { model?: string; thinking?: { type?: string } } | null = null;
  await browser.waitUntil(
    async () => {
      const files = await readdir(debugDir).catch(() => []);
      for (const file of files.filter(
        (item) => item.startsWith("model-io-") && item.endsWith(".jsonl"),
      )) {
        const content = await readFile(join(debugDir, file), "utf-8").catch(() => "");
        for (const line of content.split("\n")) {
          if (!line.includes(expectedText)) continue;
          try {
            const record = JSON.parse(line) as {
              querySource?: string;
              request?: { body?: { model?: string; thinking?: { type?: string } } };
            };
            if (record.querySource === "main_turn" && record.request?.body) {
              matched = record.request.body;
              return true;
            }
          } catch {
            // Model IO may read half a line while appending, just try again in the next round.
          }
        }
      }
      return false;
    },
    { timeout: 30000, timeoutMsg: `Plan model IO request was not found: ${expectedText}` },
  );
  return matched as { model?: string; thinking?: { type?: string } } | null;
}

export async function restartIntoWorkspace(options: ModelProviderRestartOptions = {}) {
  await restartIntoWorkspaceRestoringPreferences(paths.workspace, options);
}

export async function restartIntoWorkspacePreservingProfile() {
  await restartIntoWorkspacePreservingProfileFixture(paths.workspace);
}

export async function waitForSelectedModel(providerId: string, modelId: string) {
  const expected = encodeCustomModelValue(providerId, modelId);
  const recentKey = await currentComposerRecentKey();
  let actual: string | null = null;
  let storedConfig: string | null = null;
  try {
    await browser.waitUntil(
      async () => {
        const snapshot = await browser.execute(
          (value, triggerTestId, key) => {
            const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
            return {
              actual: trigger?.dataset.modelCurrentValue ?? null,
              matched: trigger?.dataset.modelCurrentValue === value,
              storedConfig: window.localStorage.getItem(key),
            };
          },
          expected,
          TID_CHAT_MODEL_SELECT_TRIGGER,
          recentKey,
        );
        actual = snapshot.actual;
        storedConfig = snapshot.storedConfig;
        return snapshot.matched;
      },
      {
        timeout: 30000,
        timeoutMsg: `toolbar did not select ${expected}`,
      },
    );
  } catch (error) {
    throw new Error(
      `toolbar did not select ${expected}，actual=${actual}, storedConfig=${storedConfig}`,
      { cause: error },
    );
  }
}

async function writeJsonPatch(file: string, patch: Record<string, unknown>) {
  const current = await readJson(file);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ ...current, ...patch }, null, 2), "utf-8");
}

async function readJson(file: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(file, "utf-8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}
