// E2E extension fixture (docs/plugins/extension-host.md §12.1, §18.1 H3): Pure JS, no build required.
// When activating, note whether the network-related environment variables exist (only remember whether they exist, not the value), and then use global fetch to request an https address:
// The host name is .invalid and cannot be resolved without a proxy; when captured through an E2E proxy, the proxy will return a fixed response.
// Without a custom CA, the proxy's certificate is not trusted and the request fails with a TLS error. It will be requested again every time the extension process starts (reloading the extension).
const TARGET = "https://gitlab.e2e.example.invalid/api/v4/version";
const KEYS = [
  "HTTPS_PROXY",
  "https_proxy",
  "HTTP_PROXY",
  "http_proxy",
  "NO_PROXY",
  "no_proxy",
  "NODE_EXTRA_CA_CERTS",
];
const FETCH_LIMIT_MS = 20_000;

function errorCode(error) {
  const cause = error?.cause;
  return (
    cause?.code ?? cause?.cause?.code ?? error?.code ?? cause?.name ?? error?.name ?? "unknown"
  );
}

async function probe(ctx) {
  try {
    // Just test the bottom line of the fixture: let the logs have conclusions when the request is stuck.
    const response = await fetch(TARGET, { signal: AbortSignal.timeout(FETCH_LIMIT_MS) });
    const body = await response.text();
    ctx.log.info(`E2E_NETWORK_FETCH ok status=${response.status} body=${body.slice(0, 80)}`);
  } catch (error) {
    ctx.log.info(`E2E_NETWORK_FETCH error code=${errorCode(error)}`);
  }
}

export function activate(ctx) {
  const env = KEYS.map((key) => `${key}=${typeof process.env[key] === "string" ? "set" : "unset"}`);
  ctx.log.info(`E2E_NETWORK_ENV ${env.join(" ")}`);
  // Do not let activation wait for the network (activation has a 10 second budget).
  void probe(ctx);
}

export function deactivate() {}
