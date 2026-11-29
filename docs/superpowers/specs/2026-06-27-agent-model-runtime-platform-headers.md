# Agent Model Runtime Platform Headers

## Background

Agent Model request already carried `User-Agent`,`X-PixCode-App-Version`,`X-Title`,`x-request-id` and `x-session-id` The source and the reason for the request is header. When checking back-end model requests, you also need to know the operating system of the machine in which the request is made, CPU Structure and system version to distinguish between macOS, Windows, Linux and the operating environment on remote workspace.

## Objective

- All pixcode-cli Angent model requests the default transport environment header:
  - `X-Platform`: `${process.platform}-${arch()}`
  - `X-Os-Category`: `macos` / `windows` / `linux`
  - `X-Os-Version`: `release()`
- Header semantics represent the machine that actually initiates the model request. Remote SSH / WSL / Docker workspace by remote pixcode-cli Runtime Generates header, therefore recording the remote environment and not recording the desktop or cell phone `/remote` Client environment.
- Reuse existing header name on the side of app, do not add `X-PixCode-OS` / `X-PixCode-Arch` / `X-PixCode-OS-Version`.
- Header values allowed only for printing ASCII; Ignore options when security values cannot be generated HTTP Fetch failed because of illegal header value before sending.
- Users continue to overwrite the default environment when configuring the same name header in the profile config.

## Non-target

- Do Not Modify `@pixcode/protocol`, this environmental information does not need to be passed from app to angent.
- No change. `x-request-id`,`x-pixcode-trace-id`,`x-session-id`,`x-query-id` The request is semantic.
- No cell phones. `/remote` . The device information is written to the angent model request header.
- Do not add an environment variable or user-visibility settings.

## Design

Operating Environment Header in `apps/pixcode-cli/packages/bootstrap/src/model-config.ts` , and `User-Agent`,`X-PixCode-App-Version`,`X-Title`,`X-PixCode-Agent` Keep it at the same level.

The consolidation order remains as it is:

1. Bootstrap creates the default coder.
2. from the projecter config `target.headers` Overwrite default header.
3. Aadapter in a single time. `generateText` / `streamText` The request is preceded by the request for the request rating factor header.

This platform, header, it's not contaminated. session/request Dynamic attribution does not bypass the user visible projecter header configuration.

## Overwrite Matrix

| Case ID   | Setup                                                     | Action                                 | Assertions                                                                                          | Evidence             |
| --------- | --------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------- |
| AMRPH-001 | Default program config undefined header                   | Create AI SDK provider registry config | %1 contains `X-Platform`,`X-Os-Category`,`X-Os-Version`                                             | Bootstrap Monometric |
| AMRPH-002 | provider config visible setting with the same name header | Create AI SDK provider registry config | User Configuration Overrides Default Platformheader                                                 | Bootstrap Monometric |
| AMRPH-003 | Planner heads already containing platforms                | Create `generateText` Requests         | Platform header with `x-request-id`,`x-session-id` Waiting for request rating to be header co-exist | daapter options      |

## Authentication

- Implementation `pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap test -- model-config`.
- Implementation `pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- runner-options`.
- Execute as required by warehouse `pnpm typecheck` and `pnpm lint`.
