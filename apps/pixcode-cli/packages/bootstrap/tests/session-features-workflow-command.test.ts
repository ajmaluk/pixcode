import { describe, expect, it } from "vitest";

import { withApp, featureEntries } from "./session-features-workflow-command-fixture.js";

describe("emits workflow_cmd when `/workflow` expands", () => {
  it("the first turn is `/workflow`: the metric precedes persisting the session, and the entry is backfilled by the first persistence", async () => {
    await withApp({ dynamicWorkflowEnabled: true }, async ({ app, seen, sessionStore }) => {
      await app.submitPrompt("/workflow ship it");
      expect(seen).toEqual([["workflow_cmd"]]);
      expect(await featureEntries(sessionStore, app.sessionId)).toEqual([
        { features: ["workflow_cmd"] },
      ]);
    });
  });

  it("When grayscale is turned off, commands are not expanded or tagged.", async () => {
    await withApp({ dynamicWorkflowEnabled: false }, async ({ app, seen, sessionStore }) => {
      await app.submitPrompt("/workflow ship it");
      expect(seen).toEqual([undefined]);
      expect(await featureEntries(sessionStore, app.sessionId)).toEqual([]);
    });
  });
});
