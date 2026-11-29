import { describe, expect, it } from "vitest";
import { tryCreateProviderBusinessModelErrorFromMetadata } from "../src/runtime/helpers/model-errors.js";

// Regression: The code field in the upstream response used to be a whole multi-line script, which was used as a business code to spell out the error details (provider_code=<script>).
describe("provider business code shape", () => {
  it("does not treat a multi-line script in code as a provider business code", () => {
    const error = tryCreateProviderBusinessModelErrorFromMetadata({
      gateway: { code: "const root = process.env.PIXCODE_PLUGIN_ROOT;\nawait run();" },
    });

    expect(error).toBeUndefined();
  });

  it("keeps numeric provider business codes", () => {
    const error = tryCreateProviderBusinessModelErrorFromMetadata({
      gateway: { code: 3007, msg: "denied" },
    });

    expect(error?.context).toMatchObject({ providerCode: "3007" });
  });
});
