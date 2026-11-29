import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test from "node:test";
import {
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
  PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV,
} from "@pixcode/provider-node";
import {
  SEA_PIXCODE_BUILTIN_PROVIDER_CONFIG_ASSET_KEY,
  prepareCliProviderRuntimeEnv,
} from "../src/provider-runtime-env.js";

const temporaryDirectories: string[] = [];

test.afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

test("preserves explicitly injected provider runtime paths", async () => {
  const prepared = await prepareCliProviderRuntimeEnv({
    argv: ["--prompt", "hello"],
    env: {
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: "/injected/pixcode-builtin.json",
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: "/injected/personal.json",
    },
  });

  assert.deepEqual(prepared, {
    [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: "/injected/pixcode-builtin.json",
    [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: "/injected/personal.json",
  });
});

test("resolves the development PixCode Built-in Config and shared Personal Config", async () => {
  const root = await temporaryDirectory();
  const entrypoint = join(root, "apps/pixcode-cli/packages/cli/src/main.ts");
  const pixcodeBuiltinFilePath = join(root, "config/provider/pixcode-builtin.json");
  await mkdir(dirname(entrypoint), { recursive: true });
  await mkdir(dirname(pixcodeBuiltinFilePath), { recursive: true });
  // The package configuration is located according to the real path of the entry (after parsing the soft link), and the entry file must actually exist.
  await writeFile(entrypoint, "");
  await writeFile(pixcodeBuiltinFilePath, EMPTY_RELEASE);

  const prepared = await prepareCliProviderRuntimeEnv({
    argv: ["tui"],
    dataBaseDir: join(root, "home"),
    entrypoint,
    env: {},
    appVersion: "test-version",
    platform: "test-platform",
  });

  assertActiveConfigPath(prepared[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV], join(root, "home"));
  assert.equal(
    prepared[PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV],
    join(root, "home/.pixcode/v2/provider_config.json"),
  );
  const activeFilePath = prepared[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV];

  const loginPrepared = await prepareCliProviderRuntimeEnv({
    argv: ["login"],
    dataBaseDir: join(root, "home"),
    entrypoint,
    env: {},
    appVersion: "test-version",
    platform: "test-platform",
  });
  assert.equal(loginPrepared[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV], activeFilePath);
  const logoutPrepared = await prepareCliProviderRuntimeEnv({
    argv: ["logout"],
    dataBaseDir: join(root, "home"),
    entrypoint,
    env: {},
    appVersion: "test-version",
    platform: "test-platform",
  });
  assert.equal(logoutPrepared[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV], activeFilePath);
  // The temporary directory itself may be through a soft link (/tmp, /var in macOS), and the real path is reported with the package configuration.
  assert.equal(
    prepared.PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE,
    await realpath(pixcodeBuiltinFilePath),
  );
  await assert.rejects(access(join(dirname(activeFilePath!), "pixcode-builtin-refresh.json")));
});

test("materializes the SEA config in the fixed environment resource path, separate from downloads", async () => {
  const root = await temporaryDirectory();
  const pixcodeBuiltinContent = EMPTY_RELEASE;
  let reads = 0;
  const prepared = await prepareCliProviderRuntimeEnv({
    argv: ["--prompt", "hello"],
    dataBaseDir: root,
    env: {},
    sea: {
      getAsset(key, encoding) {
        assert.equal(key, SEA_PIXCODE_BUILTIN_PROVIDER_CONFIG_ASSET_KEY);
        assert.equal(encoding, "utf8");
        reads += 1;
        return pixcodeBuiltinContent;
      },
      isSea: () => true,
    },
    appVersion: "test-version",
    platform: "test-platform",
  });

  const pixcodeBuiltinFilePath = prepared[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV];
  assert.ok(pixcodeBuiltinFilePath);
  assertActiveConfigPath(pixcodeBuiltinFilePath, root);
  assert.deepEqual(
    JSON.parse(await readFile(pixcodeBuiltinFilePath, "utf8")),
    JSON.parse(pixcodeBuiltinContent),
  );
  assert.equal(reads, 1);
  const resource = join(
    root,
    ".pixcode",
    "v2",
    "runtime",
    "provider",
    "bundled",
    "pixcode-builtin.json",
  );
  assert.notEqual(resource, pixcodeBuiltinFilePath);
  assert.deepEqual(JSON.parse(await readFile(resource, "utf8")), JSON.parse(pixcodeBuiltinContent));
  assert.equal(prepared.PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE, resource);
  await assert.rejects(access(join(dirname(pixcodeBuiltinFilePath), "pixcode-builtin-refresh.json")));
});

test("does not resolve provider assets for commands that do not run Core", async () => {
  assert.deepEqual(
    await prepareCliProviderRuntimeEnv({
      argv: ["doctor", "--json"],
      env: {},
    }),
    {},
  );
  for (const flag of ["--help", "-h", "--version", "-v"]) {
    assert.deepEqual(
      await prepareCliProviderRuntimeEnv({
        argv: [flag],
        env: {},
      }),
      {},
    );
  }
});

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-provider-runtime-"));
  temporaryDirectories.push(directory);
  return directory;
}

function assertActiveConfigPath(filePath: string | undefined, dataBaseDir: string): void {
  assert.ok(filePath);
  // You cannot use slash regularization to mistakenly reject Windows; the layer-by-layer verification still includes environment, platform, version, and Endpoint.
  assert.equal(
    dirname(dirname(filePath)),
    join(dataBaseDir, ".pixcode", "v2", "runtime", "provider", "test-platform", "test-version"),
  );
  assert.match(basename(dirname(filePath)), /^endpoint-[a-f0-9]{32}$/u);
  assert.equal(basename(filePath), "pixcode-builtin.json");
}

const EMPTY_RELEASE =
  '{"schemaVersion":1,"revision":1,"config":{"providerConfigRules":{"templateRules":[],"providerRules":[]},"modelConfigRules":{"modelRules":[],"modelApiRules":[],"providerSiteRules":[],"templateModelRules":[],"builtinProviderModelRules":[]}}}';
