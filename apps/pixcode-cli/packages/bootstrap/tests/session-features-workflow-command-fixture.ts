import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import {
  SESSION_ENTRY_SESSION_FEATURES,
  getCurrentModelInvocationContext,
  type ModelRequestSessionFeature,
} from "@pixcode/contracts";
import { createRegistryBackedTestApp as createPixCodeApp } from "./helpers/registry-backed-test-app.js";

// Assembly layer half of docs/design/v2/model/session-features-header.md: expansion of built-in `/workflow`
// (Built-in prompt resolver of create-app.ts) Hitting workflow_cmd precedes executeTurn, so the round of typing the command
// Bring it on the first model request; grayscale is turned off and the command is not opened when it is not expanded.

export async function withApp(
  runtimeConfig: Record<string, unknown>,
  run: (input: {
    app: Awaited<ReturnType<typeof createPixCodeApp>>;
    seen: Array<readonly ModelRequestSessionFeature[] | undefined>;
    sessionStore: Awaited<ReturnType<typeof createSqliteSessionStore>>;
  }) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "pixcode-session-features-"));
  const sessionStore = await createSqliteSessionStore({ dbPath: ":memory:" });
  const seen: Array<readonly ModelRequestSessionFeature[] | undefined> = [];
  try {
    const app = await createPixCodeApp({
      env: {},
      modelExecutor: {
        async generateText() {
          seen.push(getCurrentModelInvocationContext()?.modelRequestSessionFeatures);
          return {
            finishReason: "stop",
            text: "ok",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          } as never;
        },
      },
      runtimeConfig: {
        workingDirectory: root,
        titleGeneration: { enabled: false },
        ...runtimeConfig,
      },
      sessionStore,
      skipUserConfig: true,
    });
    try {
      await run({ app, seen, sessionStore });
    } finally {
      await app.close();
    }
  } finally {
    sessionStore.close();
    await rm(root, { force: true, recursive: true });
  }
}

export async function featureEntries(
  sessionStore: Awaited<ReturnType<typeof createSqliteSessionStore>>,
  sessionId: string,
) {
  const entries = await sessionStore.sessionEntries?.({
    sessionID: sessionId as never,
    type: SESSION_ENTRY_SESSION_FEATURES,
  });
  return (entries ?? []).map((entry) => entry.data);
}
