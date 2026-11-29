import { describe, expect, it } from "vitest";
import {
  buildCliPixCodeSourceHeaders,
  createRuntimeAiSdkModelExecutionConfig,
} from "../src/model-config.js";
import { createModelAdapter, type CreateModelAdapterOptions } from "../src/model-factory.js";

describe("createModelAdapter", () => {
  it("Adapter creation refused when execution infrastructure configuration is missing", () => {
    expect(() => createModelAdapter({ env: {} } as CreateModelAdapterOptions)).toThrow(
      "requires executionConfig",
    );
  });
});

describe("createRuntimeAiSdkModelExecutionConfig", () => {
  it("Assembling source headers, network and routing infrastructure", () => {
    const endpointRoutingPort = {
      async resolve(url: string) {
        return { routed: false, url };
      },
    };
    const config = createRuntimeAiSdkModelExecutionConfig(
      { PIXCODE_APP_VERSION: "3.9.0", PIXCODE_ENV: "test" },
      {
        endpointRoutingPort,
        network: {
          caCertFile: "/tmp/test-ca.pem",
          httpProxy: "http://proxy.example.com",
          noProxy: "localhost",
        },
        sourceTitle: "electron",
      },
    );
    expect(config).toMatchObject({
      defaultHeaders: {
        "User-Agent": "PixCode/3.9.0",
        "X-PixCode-App-Version": "3.9.0",
        "X-Title": "PixCode@electron",
      },
      endpointRoutingPort,
      network: {
        caCertFile: "/tmp/test-ca.pem",
        httpProxy: "http://proxy.example.com",
        noProxy: "localhost",
      },
    });
  });

  it("Filter empty network configurations", () => {
    expect(createRuntimeAiSdkModelExecutionConfig({}, { network: {} })).not.toHaveProperty(
      "network",
    );
  });
});

describe("buildCliPixCodeSourceHeaders", () => {
  it("Generate runtime source header, not inferred from model or provider", () => {
    expect(
      buildCliPixCodeSourceHeaders(
        { PIXCODE_APP_VERSION: "3.9.0", PIXCODE_ENV: "production" },
        { sourceTitle: "cli" },
      ),
    ).toMatchObject({
      "User-Agent": "PixCode/3.9.0",
      "X-Title": "PixCode@cli",
      "X-PixCode-App-Version": "3.9.0",
    });
  });

  it("X-Client-Language preferentially uses the interface language issued by Desktop.", () => {
    expect(
      buildCliPixCodeSourceHeaders({ PIXCODE_CLIENT_LANGUAGE: " ja-JP " }, { sourceTitle: "electron" }),
    ).toMatchObject({ "X-Client-Language": "ja-JP" });
  });

  it("When the interface language is empty or contains non-printing characters, the process falls back to Intl", () => {
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
    for (const value of ["", "  ", "ko\u0001KR"]) {
      expect(
        buildCliPixCodeSourceHeaders({ PIXCODE_CLIENT_LANGUAGE: value }, { sourceTitle: "cli" }),
      ).toMatchObject({ "X-Client-Language": intlLocale });
    }
  });
});
