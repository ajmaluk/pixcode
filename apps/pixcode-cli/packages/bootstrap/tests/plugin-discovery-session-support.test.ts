import { describe, expect, it } from "vitest";
import { PLUGIN_DISCOVERY_INPUT } from "@pixcode/contracts";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import {
  inputIntentMetadata,
  inputIntentMetadataFromCanonical,
} from "../src/pixcode-protocol-v4/commands/input-intent.js";

describe("plugin discovery input admission", () => {
  it.each(["createSession", "sendText"] as const)(
    "keeps %s support on the initiating input only",
    (type) => {
      const command: CommandEnvelope = {
        type,
        commandId: "cmd",
        sessionId: type === "createSession" ? null : "s",
        issuedAt: 0,
        clientId: "app",
        payload: {},
      };
      const options = { text: "mail", requestedDelivery: "startNow" as const };
      const supported = inputIntentMetadata({ ...command, pluginDiscoveryUi: true }, options);
      const legacy = inputIntentMetadata(command, options);
      expect(supported[PLUGIN_DISCOVERY_INPUT]).toBe(true);
      expect(legacy[PLUGIN_DISCOVERY_INPUT]).toBeUndefined();
      // Admission stamps each call with Date.now(); comparing the serialized snapshots must not
      // depend on the two calls landing in the same millisecond under a loaded parallel suite.
      // JSON also drops the symbol-keyed plugin discovery flag, which the separate assertions above cover.
      const comparableSnapshot = (value: typeof supported) => {
        const snapshot = JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
        delete snapshot.admittedAt;
        return snapshot;
      };
      expect(comparableSnapshot(supported)).toEqual(comparableSnapshot(legacy));
      expect(
        inputIntentMetadataFromCanonical(command, {
          ...supported,
          text: "retry",
          kind: "sendText",
        })[PLUGIN_DISCOVERY_INPUT],
      ).toBeUndefined();
    },
  );
});
