import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLoginSelection, formatLoginResult } from "../src/command-center/login-flow.js";
import { runLoginCommand } from "../src/login-command.js";
import type { RunDependencies } from "../src/cli-types.js";

test("login selection offers only the PixCode account sign-in", () => {
  const selection = buildLoginSelection("en-US");
  assert.equal(selection.items.length, 1);
  assert.equal(selection.items[0]?.command, "/login pixcode");
  assert.equal(selection.items[0]?.id, "pixcode");
});

test("formatLoginResult reports the PixCode account and credentials path", () => {
  const text = formatLoginResult({
    credentialsPath: "/tmp/credentials.json",
    providerId: "supabase",
    user: { email: "user@example.test", user_id: "user-1" },
  });
  assert.match(text, /Signed in to PixCode as user@example\.test\./u);
  assert.match(text, /Credentials: \/tmp\/credentials\.json/u);
});

function createRunContext() {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    ctx: {
      stderr: { write: (chunk: string) => stderr.push(chunk) },
      stdout: { write: (chunk: string) => stdout.push(chunk) },
    },
    stderr,
    stdout,
  };
}

function createDeps(): RunDependencies {
  return {
    cwd: () => "/tmp",
    env: {},
    loadDotenv: () => ({ error: undefined, path: "" }) as never,
    loginPixCodeSupabaseCli: async () => ({
      credentialsPath: "/tmp/credentials.json",
      providerId: "supabase" as const,
      user: { email: "user@example.test", user_id: "user-1" },
    }),
  } as unknown as RunDependencies;
}

test("pixcode login defaults to the PixCode account sign-in", async () => {
  const { ctx, stdout } = createRunContext();
  const code = await runLoginCommand(
    ctx as never,
    { json: false, verbose: false } as never,
    createDeps(),
    true,
    [],
  );
  assert.equal(code, 0);
  assert.match(stdout.join(""), /Login successful as user@example\.test\./u);
});

test("pixcode login rejects removed provider arguments", async () => {
  const { ctx, stderr } = createRunContext();
  const code = await runLoginCommand(
    ctx as never,
    { json: false, verbose: false } as never,
    createDeps(),
    true,
    ["legacy-provider"],
  );
  assert.equal(code, 1);
  assert.match(stderr.join(""), /Usage: pixcode login \[supabase\]/u);
});
