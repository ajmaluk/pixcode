# Host Business API Proxy Support

## Background

Electron's Renderer, WebView, and `electron.net` use the Chromium Session proxy; the Window Host is an independent Node process, and `NodeApiClient` by default uses Node `fetch`, so it does not inherit `session.setProxy`. Under forced-proxy networks, OAuth token exchange and other Host business APIs will fail with direct connections.

## Minimal Approach

Only add request-level transport at the Host API egress in `packages/services`, integrated through the existing `NodeApiClient` `fetchImpl` injection point:

- Proxy, No Proxy, and CA read the existing `AppSettings`;
- The Host lazily loads and freezes the policy when it first initiates a request;
- No Proxy is judged by the request's final URL;
- Without an explicit proxy, direct connection is retained; when explicit proxy configuration fails, it does not fall back to direct connection;
- Only `NodeApiClient` is covered, without changing Renderer, Electron Session, Agent, Bot, telemetry, or other bare `fetch`.

```text
AppSettings
    |
    v
Host Node transport -- final URL -> No Proxy? --+--> direct
    |                                           `--> proxy
    v
NodeApiClient -> OAuth / Coding Plan / client-scenes / provider APIs
```

## Boundaries and Follow-up

This change does not directly introduce the CLI adapter into services, nor set a Host process global dispatcher. Sharing the Node egress adapter between Host and Agent can be a later independent refactor, avoiding expanding this ticket's model request, WebFetch, and HTTP MCP regression scope.

## Verification

Coverage is needed for direct connection without proxy, proxy forwarding, No Proxy hits, proxy errors not going direct, and routing after endpoint rewrite; existing timeout, abort, and response stream semantics must remain unchanged.
