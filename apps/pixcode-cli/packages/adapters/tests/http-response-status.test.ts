import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createNodeHttpClientAdapter } from "../src/http/index.js";
import { createNetworkProxyFetch } from "../src/network/proxy-fetch.js";

// When the upstream status code is not within the range that WHATWG `Response` can represent (docs/design/v2/model/http-proxy.md "Behavior").
//
// Regression (actual measurement on 2026-09-29): The subagent WebFetched a LinkedIn personal page, and LinkedIn responded 999 to the crawler; the adapter was
// In the callback of `http.request` `new Response(stream, { status: 999 })`, the constructor throws RangeError and no one can catch it.
// The agent process exits with uncaughtException, and the session of the entire workspace is interrupted along with the run. 204 / 304 The same goes for constructing with flow.
//
// Only the adapter itself sends a request (here via proxy) through this path; native fetch can bring back 999.
// The "agent" here gives a direct reply and no longer forwards it: it has the final say on the status code.

const BODY = "blocked";
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(closeServer));
});

describe("HttpClientPort through a proxy", () => {
  it("returns a nonstandard status such as 999 as an ordinary response", async () => {
    const proxy = await answeringProxy(999);
    const adapter = createNodeHttpClientAdapter({ env: { PIXCODE_HTTP_PROXY: proxy } });

    const response = await adapter.request({ url: "http://profiles.example/in/someone" });

    expect(response.status).toBe(999);
    expect(new TextDecoder().decode(response.body)).toBe(BODY);
  });

  it.each([204, 304])("returns %i with an empty body", async (status) => {
    const proxy = await answeringProxy(status);
    const adapter = createNodeHttpClientAdapter({ env: { PIXCODE_HTTP_PROXY: proxy } });

    const response = await adapter.request({ url: "http://profiles.example/in/someone" });

    expect(response.status).toBe(status);
    expect(response.bytes).toBe(0);
  });
});

describe("proxy-aware fetch", () => {
  it.each([204, 304])("resolves %i as a Response with no body", async (status) => {
    const proxyFetch = createNetworkProxyFetch({ httpProxy: await answeringProxy(status) });

    const response = await proxyFetch("http://api.example/v1/ping");

    expect(response.status).toBe(status);
    expect(response.body).toBeNull();
  });

  it("fails only this request when the status cannot be a Response", async () => {
    const proxyFetch = createNetworkProxyFetch({ httpProxy: await answeringProxy(999) });

    await expect(proxyFetch("http://api.example/v1/ping")).rejects.toMatchObject({
      code: "PIXCODE_UNSUPPORTED_HTTP_STATUS",
      name: "TypeError",
      status: 999,
    });
    // The same fetch is available later as usual: only that request failed.
    const next = createNetworkProxyFetch({ httpProxy: await answeringProxy(200) });
    expect((await next("http://api.example/v1/ping")).status).toBe(200);
  });
});

/** A direct reply "proxy": return `status` for each request, allowing status in the body to carry {@link BODY}. */
async function answeringProxy(status: number): Promise<string> {
  const server = http.createServer((_request, response) => {
    response.writeHead(status, { "content-type": "text/plain" });
    response.end(status === 204 || status === 304 ? undefined : BODY);
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server: Server): Promise<void> {
  if (!server.listening) return;
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
