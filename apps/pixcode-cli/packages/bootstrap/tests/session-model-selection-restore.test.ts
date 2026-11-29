// Reversion of session-persistent Selection.
// Bug scene: The old version of the fork writes the accelerator card selection at the fork point into the child's runtime/model_selection entry.
// After such session is restored, it will reside on the hidden `account:*-highspeed-card` and the UI model selector will be blank.
import { describe, expect, it } from "vitest";
import {
  SESSION_ENTRY_MODEL_SELECTION,
  type SessionEntryInfo,
  type SessionId,
  type SessionStorePort,
} from "@pixcode/contracts";
import { HIGHSPEED_PROVIDER_IDS } from "@pixcode/shared";
import { readSessionModelSelection } from "../src/app/session-store.js";

const SESSION_ID = "sess_restore" as SessionId;

function storeWithEntryData(data: unknown): Pick<SessionStorePort, "sessionEntries"> {
  const entry = {
    id: `${SESSION_ID}:runtime-model-selection`,
    sessionID: SESSION_ID,
    type: SESSION_ENTRY_MODEL_SELECTION,
    time: { created: 1, updated: 1 },
    data,
  } as SessionEntryInfo;
  return { sessionEntries: async () => [entry] } as Pick<SessionStorePort, "sessionEntries">;
}

describe("Restore session persistence Selection", () => {
  it("Discard the persistent accelerator card selection and return the session to unbound", async () => {
    for (const providerId of Object.values(HIGHSPEED_PROVIDER_IDS)) {
      await expect(
        readSessionModelSelection(
          storeWithEntryData({
            providerId,
            modelId: "GLM-5.3",
            options: { reasoningLevel: "max" },
          }),
          SESSION_ID,
        ),
      ).resolves.toBeUndefined();
    }
  });

  it("Ordinary selection and restoration", async () => {
    await expect(
      readSessionModelSelection(
        storeWithEntryData({
          providerId: "account:pixcode-team-coding-plan",
          modelId: "GLM-5.3",
          options: { reasoningLevel: "max" },
        }),
        SESSION_ID,
      ),
    ).resolves.toEqual({
      providerId: "account:pixcode-team-coding-plan",
      modelId: "GLM-5.3",
      options: { reasoningLevel: "max" },
    });
  });

  it("The accelerator card is also filtered when the gear is illegally used to hide the identity of the model.", async () => {
    // The bottom branch only retrieves providerId/modelId, and the accelerated Provider cannot be resurrected through this path.
    await expect(
      readSessionModelSelection(
        storeWithEntryData({
          providerId: HIGHSPEED_PROVIDER_IDS["account-provider"],
          modelId: "GLM-5.3",
          options: { reasoningLevel: 3 },
        }),
        SESSION_ID,
      ),
    ).resolves.toBeUndefined();
    await expect(
      readSessionModelSelection(
        storeWithEntryData({
          providerId: "account:pixcode-team-coding-plan",
          modelId: "GLM-5.3",
          options: { reasoningLevel: 3 },
        }),
        SESSION_ID,
      ),
    ).resolves.toEqual({ providerId: "account:pixcode-team-coding-plan", modelId: "GLM-5.3" });
  });

  it("Returns empty if there is no entry", async () => {
    await expect(
      readSessionModelSelection({ sessionEntries: async () => [] }, SESSION_ID),
    ).resolves.toBeUndefined();
    await expect(readSessionModelSelection({}, SESSION_ID)).resolves.toBeUndefined();
  });
});
