// After exporting the logs, each JSONL (model-io replay, CLI log) line is still valid JSON and the key does not appear in the archive.
// Root cause: Export desensitization used text regularization to directly change the JSON text. The replacement result contained unescaped quotes or naked placeholders, and the entire line could not be parsed.
// Formal use case (converted from manual-review/pending on 2026-11-09), no model request is issued. Run alone:
//   pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/feedback/logs/export-logs-jsonl-redaction.test.ts'
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_TASK_SETTINGS_BUTTON,
  TID_WORKSPACE_HELP_MENU_TRIGGER,
} from "@pixcode/shared/test-ids";
import yauzl from "yauzl";
import { DEFAULT_WORKSPACE, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";

const ROLLOUT_FILE = "model-io-e2e-redaction.jsonl";
// Text lines that cannot be parsed (app/CLI text logs) follow another set of rules and are covered by a separate file.
const RAW_LOG_FILE = "e2e-redaction-raw.log";
const REDACTED = "***REDACTED***";
// Pure numeric password: The numbers under the sensitive key must be desensitized, and this string of numbers will not appear elsewhere in the archive.
const NUMERIC_SECRET = 123456;
// The quotes and backslashes in the connection string password are content rather than JSON syntax. The tag string itself does not contain special characters,
// In JSONL, there is no way to escape the includes check due to escaping.
const CONNECTION_PASSWORD_MARKERS = {
  single: "e2e-conn-pw-single",
  double: "e2e-conn-pw-double",
  backslash: "e2e-conn-pw-backslash",
  rawSingle: "e2e-conn-pw-raw-single",
  rawEscaped: "e2e-conn-pw-raw-escaped",
  rawDoubleQuotes: "e2e-conn-pw-raw-double-quotes",
};
// Other credential forms in the original text: query value with two double quotes, object value under sensitive key, Bearer with backslash.
const RAW_TEXT_MARKERS = {
  query: "e2e-raw-query-token",
  object: "e2e-raw-object-secret",
  bearer: "e2e-raw-bearer-token",
};
// Credentials are placed in object keys (connection strings, URLs with tokens, Bearer): keys must also be desensitized in value form.
const KEY_MARKERS = {
  connection: "e2e-key-conn-pw",
  query: "e2e-key-query-token",
  bearer: "e2e-key-bearer-token",
};
// Objects with credentials as the key under the sensitive parent field: the key itself is the credential, and does not have the form of connection string, URL, Bearer, etc.
const SENSITIVE_PARENT_KEY_MARKERS = {
  map: "e2e-sensitive-map-key",
  array: "e2e-sensitive-array-key",
  collideA: "e2e-sensitive-collide-key-a",
  collideB: "e2e-sensitive-collide-key-b",
};
// The top level is a line of JSON string, with the inner credentials escaped once.
const TOP_LEVEL_STRING_MARKER = "e2e-top-level-string-password";
// Lines that need to be rewritten: integers above 2^53, `1.50` type of writing and `__proto__` keys must be left intact.
const PRESERVED_LITERALS_MARKER = "e2e-preserved-literals-password";
// Sensitive values ​​in ultra-deep JSONL rows: the entire row is replaced with a placeholder row, and the original value cannot be archived.
const DEEP_JSON_MARKER = "e2e-deep-json-password";
const DEEP_JSON_LEVELS = 5000;
// Large objects under sensitive parent fields: all keys are desensitized to the same placeholder, and serial number allocation is O(n²) if tried from scratch one by one.
// This line will cause the main process to be synchronized and stuck for tens of seconds, and the export cannot wait for archiving (the 30-second export limit below is the time-consuming budget).
const LARGE_SENSITIVE_KEY_PREFIX = "e2e-large-sensitive-key-";
const LARGE_SENSITIVE_KEY_COUNT = 30_000;
const SECRETS = [
  "e2e-secret-token-value",
  "e2e-query-key-value",
  "e2e-bearer-token-value",
  "e2e-nested-api-key",
  "e2e-db-password",
  ...Object.values(CONNECTION_PASSWORD_MARKERS),
  ...Object.values(RAW_TEXT_MARKERS),
  ...Object.values(KEY_MARKERS),
  ...Object.values(SENSITIVE_PARENT_KEY_MARKERS),
  TOP_LEVEL_STRING_MARKER,
  PRESERVED_LITERALS_MARKER,
  DEEP_JSON_MARKER,
  LARGE_SENSITIVE_KEY_PREFIX,
];
const connectionString = (password: string) => `postgres://admin:${password}@db.example.com/app`;
const REDACTED_CONNECTION_STRING = `postgres://${REDACTED}:${REDACTED}@db.example.com/app`;

// Construct samples to cover forms that once invalidated rows: numeric counts, object values, URL queries, escaped Bearers in JSON,
// JSON, connection strings and subsequent fields nested in strings; and numbers (direct values, array elements) under sensitive keys.
const ROLLOUT_LINES = [
  {
    usage: {
      cache_read_input_tokens: 5,
      cache_creation_input_tokens: 7,
      completion_tokens_details: { reasoning_tokens: 0 },
      prompt_tokens_details: { cached_tokens: 3 },
      prompt_cache_hit_tokens: 4,
    },
    max_output_tokens: 8192,
    maxOutputTokens: 4096,
  },
  { hasAuth: true, authType: null, auth: { scheme: "bearer", token: SECRETS[0] } },
  { url: `https://api.example.com/v1/models?key=${SECRETS[1]}`, status: 200 },
  {
    body: JSON.stringify({ headers: { Authorization: `Bearer ${SECRETS[2]}` } }),
    tail: "end",
  },
  { body: JSON.stringify({ api_key: SECRETS[3], model: "glm" }) },
  { dsnHint: `postgres://admin:${SECRETS[4]}@db.example.com/app`, email: "dev@example.com" },
  { password: NUMERIC_SECRET },
  { token: [NUMERIC_SECRET] },
  // The connection string in the ordinary field, the password contains single quotes/double quotes/backslashes, and is placed in message, nested JSON string and long text respectively.
  { message: connectionString(`ex'${CONNECTION_PASSWORD_MARKERS.single}`), next: "keep" },
  {
    body: JSON.stringify({
      url: connectionString(`ex"${CONNECTION_PASSWORD_MARKERS.double}`),
      model: "glm",
    }),
  },
  {
    message: `failed: ${connectionString(`ex\\${CONNECTION_PASSWORD_MARKERS.backslash}`)} (retry)`,
  },
  {
    [connectionString(KEY_MARKERS.connection)]: { ok: 1 },
    [`https://api.example.com/x?token=${KEY_MARKERS.query}&page=2`]: 1,
    [`Bearer ${KEY_MARKERS.bearer}`]: true,
  },
  JSON.stringify({ password: TOP_LEVEL_STRING_MARKER, model: "glm" }),
  {
    token: { [SENSITIVE_PARENT_KEY_MARKERS.map]: { expiresAt: 12345 } },
    credentials: [{ [SENSITIVE_PARENT_KEY_MARKERS.array]: true }],
    secrets: {
      [SENSITIVE_PARENT_KEY_MARKERS.collideA]: "v1",
      [SENSITIVE_PARENT_KEY_MARKERS.collideB]: "v2",
    },
    plain: { keep: "me", n: 1 },
  },
];
// JSON.stringify cannot write integers above 2^53 and `1.50`. This line writes text directly.
const PRESERVED_LITERALS_LINE = `{"requestId":9223372036854775807,"ts":1.50,"__proto__":{"a":1},"password":"${PRESERVED_LITERALS_MARKER}"}`;
const LARGE_SENSITIVE_LINE = JSON.stringify({
  token: Object.fromEntries(
    Array.from({ length: LARGE_SENSITIVE_KEY_COUNT }, (_, index) => [
      `${LARGE_SENSITIVE_KEY_PREFIX}${index}`,
      { expiresAt: index },
    ]),
  ),
  n: 1,
});
// 5000 levels of nesting: Level-by-level recursion will cause stack overflow and interrupt the entire export. Spell the text directly, and the test process does not do JSON.stringify on it.
// Otherwise, the WDIO worker's stack overflows first. Written in the last line of the rollout file.
const DEEP_JSON_LINE = `${"[".repeat(DEEP_JSON_LEVELS)}${JSON.stringify({ password: DEEP_JSON_MARKER })}${"]".repeat(DEEP_JSON_LEVELS)}`;

// Original text line (cannot be parsed):
// - The password contains single quotes; the password in the truncated JSON contains escaped `\"`, and the subsequent owner field cannot be swallowed by the connection string rule;
// - Password and query values ​​contain two unescaped double quotes;
// - Object values ​​under sensitive keys (inner key names are not sensitive), and Bearers with backslashes in the values.
const RAW_LOG_LINES = [
  `[info] connect ${connectionString(`ex'${CONNECTION_PASSWORD_MARKERS.rawSingle}`)} failed`,
  `[info] cfg {"url":"${connectionString(`ex\\"${CONNECTION_PASSWORD_MARKERS.rawEscaped}`)}","owner":"dev@example.com"`,
  `[info] connect ${connectionString(`p"a"s${CONNECTION_PASSWORD_MARKERS.rawDoubleQuotes}`)} failed`,
  `[info] GET https://api.example.com/v1/x?token=p"a"s${RAW_TEXT_MARKERS.query}&page=2`,
  `{"token":{"value":"${RAW_TEXT_MARKERS.object}"},"n":1`,
  `[info] header Bearer ab\\${RAW_TEXT_MARKERS.bearer} sent`,
];

function readZipEntries(archivePath: string): Promise<Map<string, string>> {
  return new Promise((resolve, reject) => {
    yauzl.open(archivePath, { lazyEntries: true }, (openError, zip) => {
      if (openError || !zip) return reject(openError ?? new Error("Could not open the archive"));
      const entries = new Map<string, string>();
      zip.on("error", reject);
      zip.on("end", () => resolve(entries));
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName.endsWith("/")) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream)
            return reject(streamError ?? new Error("Could not read the entry"));
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("error", reject);
          stream.on("end", () => {
            entries.set(entry.fileName, Buffer.concat(chunks).toString("utf8"));
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}

function findEntry(entries: Map<string, string>, suffix: string): string {
  for (const [name, content] of entries) if (name.endsWith(suffix)) return content;
  throw new Error(`The archive has no ${suffix}`);
}

async function enterWorkspace(): Promise<void> {
  await browser.waitUntil(
    async () => {
      if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
      return $(`[data-testid="${TID_TASK_SETTINGS_BUTTON}"]`).isExisting();
    },
    { timeout: 30_000, timeoutMsg: "Did not enter the workspace after closing the onboarding" },
  );
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
}

async function exportLogsFromHelpMenu(): Promise<string> {
  // Only the system file browser is intercepted, and the menu, preload, IPC and main process packaging and desensitization all use real links.
  const reveal = await browser.electron.mock("shell", "showItemInFolder");
  await reveal.mockReturnValue(undefined);
  try {
    const triggers = await $$(`[data-testid="${TID_WORKSPACE_HELP_MENU_TRIGGER}"]`);
    for (const trigger of triggers) {
      if (await trigger.isDisplayed()) {
        await trigger.waitForClickable();
        await trigger.click();
        break;
      }
    }
    await $('[role="menu"]').waitForDisplayed();
    // The interface language of the isolated HOME is not fixed, and the same menu item is positioned according to both Chinese and English copywriting.
    for (const item of await $$('[role="menuitem"]')) {
      // zh-CN locale copy: the menu-item matcher accepts the localized zh-CN text.
      if (/Export logs|导出日志/.test(await item.getText())) {
        await item.click();
        break;
      }
    }
    await browser.waitUntil(
      async () => {
        await reveal.update();
        return reveal.mock.calls.length === 1;
      },
      { timeout: 30_000, timeoutMsg: "Clicking Export logs did not produce an archive" },
    );
    return String(reveal.mock.calls[0]?.[0]);
  } finally {
    await reveal.mockRestore();
  }
}

describe("Export log JSONL desensitization", () => {
  const homeDir = process.env.PIXCODE_E2E_HOME_DIR;
  const rolloutDir = homeDir ? join(homeDir, ".pixcode", "cli", "rollout") : "";
  const cliLogDir = homeDir ? join(homeDir, ".pixcode", "cli", "log") : "";

  before(async () => {
    if (!homeDir)
      throw new Error("Missing PIXCODE_E2E_HOME_DIR; cannot place samples in an isolated HOME");
    await mkdir(rolloutDir, { recursive: true });
    await writeFile(
      join(rolloutDir, ROLLOUT_FILE),
      `${[
        ...ROLLOUT_LINES.map((line) => JSON.stringify(line)),
        PRESERVED_LITERALS_LINE,
        LARGE_SENSITIVE_LINE,
        DEEP_JSON_LINE,
      ].join("\n")}\n`,
      "utf8",
    );
    await mkdir(cliLogDir, { recursive: true });
    await writeFile(join(cliLogDir, RAW_LOG_FILE), `${RAW_LOG_LINES.join("\n")}\n`, "utf8");
    await enterWorkspace();
  });

  after(async () => {
    if (rolloutDir) await rm(join(rolloutDir, ROLLOUT_FILE), { force: true });
    if (cliLogDir) await rm(join(cliLogDir, RAW_LOG_FILE), { force: true });
  });

  it("ELR-01 Each line of JSON.parse passes, keys are replaced, non-sensitive context remains", async function () {
    this.timeout(90_000);
    const archivePath = await exportLogsFromHelpMenu();
    expect(archivePath).toMatch(/pixcode-logs-[^/\\]+\.zip$/);
    const entries = await readZipEntries(archivePath);
    const exported = findEntry(entries, `rollout/${ROLLOUT_FILE}`);

    const lines = exported.split("\n").filter((line) => line.length > 0);
    expect(lines).toHaveLength(ROLLOUT_LINES.length + 3);
    const parsed = lines.map((line, index) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch (error) {
        throw new Error(`Line ${index + 1} after export is not valid JSON: ${String(error)}`);
      }
    });
    // All entries in the entire archive must not contain impersonation credentials, not just the files containing the samples.
    for (const [name, content] of entries) {
      for (const secret of SECRETS) {
        expect({ name, leaked: content.includes(secret) }).toEqual({ name, leaked: false });
      }
    }
    // Pure numbers may occasionally appear in other entries (pid, time), only check in the sample file.
    expect(exported).not.toContain(String(NUMERIC_SECRET));

    // The count is retained as it is (the usage key in the whitelist cannot be accidentally damaged due to "numeric desensitization under sensitive keys");
    // Boolean and null under sensitive keys cannot carry credentials and are retained. You can see whether they are configured during troubleshooting.
    expect(parsed[0]).toEqual(ROLLOUT_LINES[0]);
    expect(parsed[1]).toMatchObject({ hasAuth: true, authType: null });
    expect(parsed[2]).toMatchObject({ status: 200 });
    expect(parsed[3]).toMatchObject({ tail: "end" });
    // Nested JSON strings can still be parsed after desensitization.
    expect(JSON.parse(String(parsed[4]?.body))).toMatchObject({ model: "glm" });
    expect(parsed[5]).toMatchObject({ email: "dev@example.com" });
    // The numbers under the sensitive keys are replaced with string placeholders, and the array elements inherit the sensitivity of the parent key.
    expect(parsed[6]).toEqual({ password: REDACTED });
    expect(parsed[7]).toEqual({ token: [REDACTED] });
    // The quotes and backslashes in the decoded string are the password content: the entire password is desensitized, and the scheme, host and adjacent fields are retained.
    expect(parsed[8]).toEqual({ message: REDACTED_CONNECTION_STRING, next: "keep" });
    expect(JSON.parse(String(parsed[9]?.body))).toEqual({
      url: REDACTED_CONNECTION_STRING,
      model: "glm",
    });
    expect(parsed[10]).toEqual({ message: `failed: ${REDACTED_CONNECTION_STRING} (retry)` });
    // The credentials in the object key are desensitized in value form, and the scheme, host and non-sensitive parts are retained.
    expect(parsed[11]).toEqual({
      [REDACTED_CONNECTION_STRING]: { ok: 1 },
      [`https://api.example.com/x?token=${REDACTED}&page=2`]: REDACTED,
      [`Bearer ${REDACTED}`]: true,
    });
    // Top-level JSON string line: The inner JSON is desensitized by structure and then encoded back to a string.
    expect(JSON.parse(String(parsed[12]))).toEqual({ password: REDACTED, model: "glm" });
    // The keys under the sensitive parent field are also replaced with placeholders (including objects in the array), and duplicate names and serial numbers do not overwrite each other;
    // The Boolean value remains unchanged, and the ordinary objects under the non-sensitive parent field remain unchanged.
    expect(parsed[13]).toEqual({
      token: { [REDACTED]: { [REDACTED]: REDACTED } },
      credentials: [{ [REDACTED]: true }],
      secrets: { [REDACTED]: REDACTED, [`${REDACTED} (2)`]: REDACTED },
      plain: { keep: "me", n: 1 },
    });
    // The numbers in the rewritten line are written back as the original literals, and the `__proto__` keys are not swallowed by the prototype setter.
    expect(lines[ROLLOUT_LINES.length]).toBe(
      `{"requestId":9223372036854775807,"ts":1.50,"__proto__":{"a":1},"password":"${REDACTED}"}`,
    );
    // Large sensitive objects: Each key is replaced with a placeholder and has a different serial number, and none is lost; the value is desensitized as usual, and adjacent fields are retained.
    const largeToken = parsed[ROLLOUT_LINES.length + 1]?.token as Record<string, unknown>;
    const largeKeys = Object.keys(largeToken);
    expect(largeKeys).toHaveLength(LARGE_SENSITIVE_KEY_COUNT);
    expect(largeKeys[0]).toBe(REDACTED);
    expect(largeKeys[LARGE_SENSITIVE_KEY_COUNT - 1]).toBe(
      `${REDACTED} (${LARGE_SENSITIVE_KEY_COUNT})`,
    );
    expect(largeToken[REDACTED]).toEqual({ [REDACTED]: REDACTED });
    expect(parsed[ROLLOUT_LINES.length + 1]).toMatchObject({ n: 1 });
    // The entire line of super-deep lines is replaced with a description placeholder that can still be parsed, and the export is not interrupted.
    expect(parsed[ROLLOUT_LINES.length + 2]).toMatchObject({
      exportRedaction: expect.stringContaining("nested deeper than"),
    });

    // Original text line: password replaced; owner in truncated JSON not eaten by connection string rules.
    const rawLines = findEntry(entries, `cli/log/${RAW_LOG_FILE}`)
      .split("\n")
      .filter((line) => line.length > 0);
    expect(rawLines).toEqual([
      `[info] connect ${REDACTED_CONNECTION_STRING} failed`,
      `[info] cfg {"url":"${REDACTED_CONNECTION_STRING}","owner":"dev@example.com"`,
      `[info] connect ${REDACTED_CONNECTION_STRING} failed`,
      `[info] GET https://api.example.com/v1/x?token=${REDACTED}&page=2`,
      `{"token":"${REDACTED}","n":1`,
      `[info] header Bearer ${REDACTED} sent`,
    ]);
  });
});
