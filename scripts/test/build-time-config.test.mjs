import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { createBuildTimeConfigDefines, resolveBuildTimeConfig } from "../build-time-config.mjs";

const dir = await mkdtemp(join(tmpdir(), "pixcode-build-time-config-"));
after(() => rm(dir, { recursive: true, force: true }));

async function writeDefaults(name, content) {
  const path = join(dir, name);
  await writeFile(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
}

test("When there is no private default configuration and no environment variables, all three capabilities are turned off.", async () => {
  const config = await resolveBuildTimeConfig({}, { defaultsPath: join(dir, "missing.json") });
  assert.deepEqual(config, {
    armsRumEndpoint: "",
    telemetryReportEndpoint: "",
    autoUpdateEnabled: false,
  });
});

test("Private default configuration enables three capabilities", async () => {
  const defaultsPath = await writeDefaults("defaults.json", {
    PIXCODE_ARMS_RUM_ENDPOINT: " https://rum.example.com/x ",
    PIXCODE_TELEMETRY_REPORT_ENDPOINT: "https://report.example.com/event",
    PIXCODE_AUTO_UPDATE: "1",
  });
  assert.deepEqual(await resolveBuildTimeConfig({}, { defaultsPath }), {
    armsRumEndpoint: "https://rum.example.com/x",
    telemetryReportEndpoint: "https://report.example.com/event",
    autoUpdateEnabled: true,
  });
});

test("Environment variables take precedence over private default configurations, and explicit empty strings turn off individual capabilities.", async () => {
  const defaultsPath = await writeDefaults("override.json", {
    PIXCODE_ARMS_RUM_ENDPOINT: "https://rum.example.com/x",
    PIXCODE_TELEMETRY_REPORT_ENDPOINT: "https://report.example.com/event",
    PIXCODE_AUTO_UPDATE: "true",
  });
  const config = await resolveBuildTimeConfig(
    {
      PIXCODE_ARMS_RUM_ENDPOINT: "",
      PIXCODE_TELEMETRY_REPORT_ENDPOINT: "https://other.example.com/event",
      PIXCODE_AUTO_UPDATE: "0",
    },
    { defaultsPath },
  );
  assert.deepEqual(config, {
    armsRumEndpoint: "",
    telemetryReportEndpoint: "https://other.example.com/event",
    autoUpdateEnabled: false,
  });
});

test("If the private default configuration format is incorrect, an error will be reported directly and will not be closed silently.", async () => {
  const defaultsPath = await writeDefaults("broken.json", "[1]");
  await assert.rejects(resolveBuildTimeConfig({}, { defaultsPath }), /must be a JSON object/i);
});

test("define is injected as JSON literal", () => {
  assert.deepEqual(
    createBuildTimeConfigDefines({
      armsRumEndpoint: "https://rum.example.com/x",
      telemetryReportEndpoint: "",
      autoUpdateEnabled: true,
    }),
    {
      __PIXCODE_ARMS_RUM_ENDPOINT__: '"https://rum.example.com/x"',
      __PIXCODE_TELEMETRY_REPORT_ENDPOINT__: '""',
      __PIXCODE_AUTO_UPDATE_ENABLED__: "true",
    },
  );
});
