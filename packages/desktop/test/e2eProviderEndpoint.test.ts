import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveRuntimePixCodeEndpointOrigin } from "@pixcode/shared";
import {
  getE2EProviderEndpointEnv,
  shouldUseProductionE2EProviderEndpoint,
} from "#e2e/helpers/e2e-provider-endpoint";

// Whether the common use case cuts the control plane belongs to the request security implementation (the open source version is empty); here only the public helper is authenticated and delegated as is.
const requestSecurityEnv = vi.hoisted(() => ({ current: {} as Record<string, string> }));
vi.mock("#e2e/helpers/request-security-edition/index", () => ({
  requestSecurityEndpointEnv: () => requestSecurityEnv.current,
}));

const ordinary = "conversation-session-v4-sendnow.test.ts";
const liveShare = "conversation-session-share-ssh-artifact.test.ts";

afterEach(() => {
  requestSecurityEnv.current = {};
});

describe("E2E provider endpoint ownership", () => {
  it("Production accounts uniformly use the production environment that can be passed along SSH", () => {
    const env = {
      PIXCODE_ENV: "test",
      ...getE2EProviderEndpointEnv([liveShare], "deepseek", "replay"),
    };
    expect(resolveRuntimePixCodeEndpointOrigin(env)).toBe("https://pixcode.uthakkan.in");
    expect(env.PIXCODE_ENV).toBe("production");
  });

  it("Control surface coverage for common use cases comes as-is from the request security implementation", () => {
    expect(getE2EProviderEndpointEnv([ordinary], "deepseek", "replay")).toEqual({});
    expect(shouldUseProductionE2EProviderEndpoint([ordinary], "deepseek", "replay")).toBe(false);

    requestSecurityEnv.current = { PIXCODE_BASE_URL: "https://config.example.com" };
    expect(getE2EProviderEndpointEnv([ordinary], "example-preset", "capture")).toEqual({
      PIXCODE_BASE_URL: "https://config.example.com",
    });
    expect(shouldUseProductionE2EProviderEndpoint([ordinary], "example-preset", "capture")).toBe(
      true,
    );
  });

  it("The real account of SSH share and the sharing API use the same production environment", () => {
    expect(shouldUseProductionE2EProviderEndpoint([liveShare], "deepseek", "replay")).toBe(true);
  });

  it("The real share must run independently", () => {
    expect(() =>
      shouldUseProductionE2EProviderEndpoint([liveShare, ordinary], "deepseek", "replay"),
    ).toThrow("must run independently");
  });

  it.each([{ specs: [] }, { specs: ["conversation-session-r3-live-zapi.test.ts"] }])(
    "Ordinary or ZAPI use cases do not receive the production account control-plane exception: $specs",
    ({ specs }) => {
      expect(shouldUseProductionE2EProviderEndpoint(specs, "deepseek", "replay")).toBe(false);
    },
  );
});
