import { describe, expect, it } from "vitest";
import {
  applyProtocolPresentationSurface,
  applyProtocolProviderRegistry,
} from "../src/pixcode-protocol-entrypoint.js";

describe("protocol presentation surface", () => {
  it("injects the process presentation surface without dropping session runtime config", () => {
    const options = applyProtocolPresentationSurface(
      {
        runtimeConfig: {
          mode: "plan",
          presentationSurface: "terminal",
        },
        sourceTitle: "electron",
      },
      "pixcode_desktop",
    );

    expect(options.runtimeConfig).toMatchObject({
      mode: "plan",
      presentationSurface: "pixcode_desktop",
    });
    expect(options.sourceTitle).toBe("electron");
  });

  it("keeps manual protocol servers on the terminal surface by default", () => {
    const options = applyProtocolPresentationSurface({}, "terminal");

    expect(options.runtimeConfig?.presentationSurface).toBe("terminal");
  });

  it("Directly as the Provider source of fact when the process Registry is installed", () => {
    const providerRegistry = {} as NonNullable<Parameters<typeof applyProtocolProviderRegistry>[1]>;
    const configuredDefaultModelSelection = {
      providerId: "deepseek",
      modelId: "deepseek-v4-flash",
    };

    const options = applyProtocolProviderRegistry(
      {},
      providerRegistry,
      configuredDefaultModelSelection,
    );

    expect(options.providerRegistry).toBe(providerRegistry);
    expect(options.configuredDefaultModelSelection).toEqual(configuredDefaultModelSelection);
  });
});
