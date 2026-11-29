import { afterEach, describe, expect, it, vi } from "vitest";
import { createStaticProviderEndpointRoutingPort } from "../src/model/official-coding-plan-gateway.js";
import { createProviderEndpointRoutingFetch } from "../src/model/provider-endpoint-routing-fetch.js";

const SOURCE = "https://provider.example.test/api/anthropic/v1/messages";
const ORIGIN = "https://gateway.example.test";

afterEach(() => vi.unstubAllGlobals());

describe("static provider endpoint routing", () => {
  it.each([
    SOURCE,
    "https://provider.example.test:444/api/anthropic/v1/messages",
    "https://provider.example.test/api/anthropic/v1/messages/count_tokens",
    "http://provider.example.test/api/anthropic/v1/messages",
    "not a URL",
  ])("leaves endpoint %s unchanged", async (url) => {
    const network = vi.fn(() => {
      throw new Error("unexpected configuration request");
    });
    vi.stubGlobal("fetch", network);
    await expect(createStaticProviderEndpointRoutingPort(ORIGIN).resolve(url)).resolves.toEqual({
      routed: false,
      url,
    });
    expect(network).not.toHaveBeenCalled();
  });

  it.each(["string", "URL", "Request"])("passes %s input through the common transport", async (kind) => {
    const controller = new AbortController();
    const body = JSON.stringify({ stream: true, model: "example" });
    const init = {
      method: "POST",
      body,
      signal: controller.signal,
      headers: {
        Authorization: "Bearer example-token",
        "x-api-key": "example-key",
      },
    };
    const response = new Response("data: first\n\ndata: second\n\n", { status: 200 });
    let sent: Request | undefined;
    const transport = createProviderEndpointRoutingFetch({
      routingPort: createStaticProviderEndpointRoutingPort(ORIGIN),
      fetch: async (input, options) => {
        sent = new Request(input, options);
        return response;
      },
    });
    const input =
      kind === "Request" ? new Request(SOURCE, init) : kind === "URL" ? new URL(SOURCE) : SOURCE;
    expect(await transport(input, kind === "Request" ? undefined : init)).toBe(response);
    expect(sent?.url).toBe(SOURCE);
    expect(sent?.method).toBe("POST");
    expect(sent?.headers.get("authorization")).toBe("Bearer example-token");
    expect(sent?.headers.get("x-api-key")).toBe("example-key");
    await expect(sent?.text()).resolves.toBe(body);
    controller.abort();
    expect(sent?.signal.aborted).toBe(true);
    await expect(response.text()).resolves.toBe("data: first\n\ndata: second\n\n");
  });
});
