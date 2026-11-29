import { describe, expect, it } from "vitest";
import { modelTextRequestJsonSchema } from "../src/model/index.js";

// docs/dynamic-workflow/concurrency.md "One ticket per request attempt": The admission port is a runtime-only request field; the ticket is also
// The status event sink for this attempt (extends ModelStatusSink).
describe("ModelRequestAdmission", () => {
  it("is a runtime-only request field and stays out of the model request JSON schema", () => {
    const properties = (modelTextRequestJsonSchema as { properties: Record<string, unknown> })
      .properties;
    expect(properties).not.toHaveProperty("modelRequestAdmission");
  });
});
