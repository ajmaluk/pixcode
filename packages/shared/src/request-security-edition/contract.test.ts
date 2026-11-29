import { describe, expect, it } from "vitest";
import {
  requiresRequestVerification,
  requestVerificationInteractionAvailable,
} from "./contract.js";

describe("request verification edition contract", () => {
  it("Ordinary accounts do not require interaction, and enabling configuration obeys the issuance policy.", () => {
    expect(requiresRequestVerification({ mode: "individual-coding-plan" })).toBe(false);
    expect(requiresRequestVerification({ mode: "start-plan" }, { enabled: true })).toBe(
      requestVerificationInteractionAvailable,
    );
  });
  it("There is no interaction when explicitly closing or skipping, and the undelivered configuration is not implicitly released.", () => {
    expect(requiresRequestVerification({ mode: "start-plan" }, { enabled: false })).toBe(false);
    expect(
      requiresRequestVerification(
        { mode: "start-plan" },
        { enabled: true, skipModelRequest: true },
      ),
    ).toBe(false);
    expect(requiresRequestVerification({ mode: "start-plan" })).toBe(
      requestVerificationInteractionAvailable,
    );
    expect(requiresRequestVerification({ mode: "start-plan" }, null)).toBe(
      requestVerificationInteractionAvailable,
    );
  });
});
