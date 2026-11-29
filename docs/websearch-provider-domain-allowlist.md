# WebSearch Provider Domain Allowlist

## Background

WebSearch initiates internal model requests through provider-native `web_search`. Not all Anthropic-compatible endpoints support this server-side tool, so at runtime `WebSearch` is only exposed under confirmed provider domains.

## Rules

- WebSearch is only enabled for connections with `providerKind === "anthropic"`.
- Domain matching is based on the `baseURL` hostname, without looking at provider id or model name.
- The root domains and all subdomains of `account-provider.cn`, `z.ai`, `deepseek.com`, and `z.ai` are all allowed.
- For example, `account-provider.cn` is already covered by the `account-provider.cn` subdomain rule; `pixcode.uthakkan.in` is covered by the `z.ai` subdomain rule.

## Impact

This only affects agent-side tool exposure and provider-native WebSearch projection, without changing the desktop continuous flow, mobile replayable restoration semantics, or ordinary model request endpoint resolution.
