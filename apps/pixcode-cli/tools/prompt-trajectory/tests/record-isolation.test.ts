import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { access, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { PromptTrajectoryFixture } from "../src/fixture.js";
import { recordPromptTrajectoryFromFixture } from "../src/record.js";
import type { RequestEntry, TrajectoryJsonlEntry } from "../src/types.js";

// This file runs real recording and relies on the built bootstrap dist like the `record` command.
// The temporary directory points to the sandbox where you are testing yourself: the isolation home directory and workspace used for recording are both placed in the sandbox and will be deleted as a whole after completion.

const ENV_KEYS = ["HOME", "USERPROFILE", "PIXCODE_STORAGE_DIR", "TMPDIR", "TMP", "TEMP"] as const;
const ISOLATED_HOME_PREFIX = "pixcode-prompt-trajectory-home-";

function fixture(overrides: Partial<PromptTrajectoryFixture> = {}): PromptTrajectoryFixture {
  return {
    name: "record-isolation",
    model: {
      apiKey: "test-key",
      apiKeyRequired: false,
      id: "mock/mock-model",
      kind: "openai-compatible",
      upstreamBaseURL: "http://127.0.0.1:9/v1",
    },
    runtimeConfig: { mode: "yolo", modelStreaming: "off" },
    mockResponses: [
      {
        id: "mock-response",
        object: "chat.completion",
        created: 0,
        model: "mock-model",
        choices: [
          { index: 0, finish_reason: "stop", message: { role: "assistant", content: "done" } },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      },
    ],
    steps: [{ type: "submitPrompt", text: "hello recorder" }],
    ...overrides,
  };
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

describe("prompt trajectory recording environment", () => {
  const previousEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
  let sandbox: string;
  let runIndex = 0;

  before(async () => {
    sandbox = await mkdtemp(join(tmpdir(), "pixcode-prompt-trajectory-record-test-"));
    for (const key of ["TMPDIR", "TMP", "TEMP"] as const) process.env[key] = sandbox;
  });

  after(async () => {
    for (const [key, value] of previousEnv) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(sandbox, { recursive: true, force: true });
  });

  const isolatedHomes = async () =>
    (await readdir(sandbox)).filter((name) => name.startsWith(ISOLATED_HOME_PREFIX));

  const record = async (input: PromptTrajectoryFixture) => {
    runIndex += 1;
    const outDir = join(sandbox, `out-${runIndex}`);
    await recordPromptTrajectoryFromFixture({ fixture: input, outDir });
    return outDir;
  };

  const firstRequestToolNames = async (outDir: string) => {
    const entries = (await readFile(join(outDir, "trajectory.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as TrajectoryJsonlEntry);
    const request = entries.find((entry): entry is RequestEntry => entry.kind === "request");
    ok(request, "the recording did not write out a request");
    const tools = request.bodyWithoutMessages.tools as Array<{ function?: { name?: string } }>;
    return tools.map((tool) => tool.function?.name);
  };

  it("writes the session store under an isolated home and restores the environment afterwards", async () => {
    const home = join(sandbox, "user-home");
    const storage = join(sandbox, "user-storage");
    process.env.HOME = home;
    delete process.env.USERPROFILE;
    process.env.PIXCODE_STORAGE_DIR = storage;
    const homesBefore = await isolatedHomes();

    await record(fixture());

    // The session library during recording falls in the newly created isolation home directory. Neither the home directory nor the storage directory before recording have been created.
    const created = (await isolatedHomes()).filter((name) => !homesBefore.includes(name));
    equal(created.length, 1);
    ok(await exists(join(sandbox, created[0]!, ".pixcode", "cli", "db", "db.sqlite")));
    equal(await exists(home), false);
    equal(await exists(storage), false);
    // Restore the original value; the variables that did not exist before must be deleted, and the string "undefined" cannot be left.
    equal(process.env.HOME, home);
    equal(Object.hasOwn(process.env, "USERPROFILE"), false);
    equal(process.env.PIXCODE_STORAGE_DIR, storage);
  });

  it("restores the environment when recording fails", async () => {
    const home = join(sandbox, "failing-home");
    const profile = join(sandbox, "failing-profile");
    process.env.HOME = home;
    process.env.USERPROFILE = profile;
    delete process.env.PIXCODE_STORAGE_DIR;

    await rejects(record({ name: "missing-model", steps: [] }), /missing upstreamBaseURL/u);

    deepStrictEqual(
      [process.env.HOME, process.env.USERPROFILE, Object.hasOwn(process.env, "PIXCODE_STORAGE_DIR")],
      [home, profile, false],
    );
  });

  it("exposes WebSearch only when the fixture declares native web search", async () => {
    process.env.HOME = join(sandbox, "web-search-home");

    // Capabilities only come from the fixture's modelProperties written into the Registry's model declaration.
    const withSearch = await firstRequestToolNames(
      await record(fixture({ modelProperties: { supportsNativeWebSearch: true } })),
    );
    const withoutSearch = await firstRequestToolNames(await record(fixture()));

    ok(withSearch.includes("WebSearch"));
    equal(withoutSearch.includes("WebSearch"), false);
    deepStrictEqual(
      withSearch.filter((name) => name !== "WebSearch"),
      withoutSearch,
    );
  });
});
