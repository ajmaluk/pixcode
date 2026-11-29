import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  resetCapturedPixCodeAgentTelemetryEnvForTest,
  sanitizePixCodeRuntimeEnvInPlace,
} from "@pixcode/shared";
import { afterEach, describe, expect, it } from "vitest";
import { preparePixCodeTelemetryEnv } from "../src/telemetry-bootstrap.js";

describe("preparePixCodeTelemetryEnv", () => {
  afterEach(() => {
    resetCapturedPixCodeAgentTelemetryEnvForTest();
  });

  it("Asynchronously prepare identity from process capture area, but do not write OTLP credentials back to business env", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-bootstrap-telemetry-"));
    try {
      const env: NodeJS.ProcessEnv = {
        OTEL_EXPORTER_OTLP_HEADERS: "x-arms-license-key=secret",
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "https://arms.example/v1/traces",
        PIXCODE_HOME: root,
      };
      sanitizePixCodeRuntimeEnvInPlace(env);

      const prepared = await preparePixCodeTelemetryEnv(env);

      expect(prepared.OTEL_EXPORTER_OTLP_HEADERS).toBeUndefined();
      expect(prepared.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBeUndefined();
      expect(prepared.PIXCODE_TELEMETRY_DEVICE_MID).toMatch(/^[0-9a-f-]{36}$/u);
      const state = JSON.parse(
        await readFile(join(root, "v2", "telemetry-state.json"), "utf8"),
      ) as Record<string, unknown>;
      expect(state.deviceMid).toBe(prepared.PIXCODE_TELEMETRY_DEVICE_MID);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});
