# Compact E2E Harness

## Target

Compact requires a set of E2E that can be manually run and scheduled to verify that it is not only established in the mock runtime, but also can pass through the real provider adapter, tool loop, message projection, compact boundary and session event links.

This set of E2E does not enter the default `npm test` because the real model case requires an external network, a real API key and a model fee. The default CI continues to run mock/unit/integration; the real model E2E is manually triggered by the developer locally, nightly, or before release. It is difficult to stabilize the error path caused by using the real provider. Use the local scripted OpenAI-compatible provider in Docker and still use the real PixCode app, provider adapter and runtime links.

The real provider case starts an OpenAI-compatible capture proxy in the same process. The provider `baseURL` in the temporary configuration of PixCode points to `127.0.0.1` in the container. The proxy records the request/response payload and then forwards it to the real upstream. The scripted provider case directly generates the OpenAI-compatible response from the HTTP server in the container and records the same form of capture. In this way, the packet capture capability comes with Docker E2E and does not depend on the host to install Proxyman, mitmproxy or tcpdump.

## Case Matrix

### microcompact

Fixture constructs a temporary workspace containing Node emitter script. The runner uses `deepseek/deepseek-v4-flash`, which prompts that the model must call `Bash` twice:

- `node scripts/emit-alpha.mjs`
- `node scripts/emit-beta.mjs`

Both scripts write temporary marker files and print large stdout with different sentinels. This is closer to the read and write tool pressure of a real coding agent in Docker than pure `Read`, without changing the warehouse itself.

Runtime enables local microcompact with test injection:

- `microcompact.enabled = true`
- `thresholdTokens = 1`
- `keepRecentToolResults = 1`
- `compactableToolNames = ["Bash"]`
- full auto compact threshold is set higher to avoid E2E mixing into summary compact

acceptance:

- capture records at least one provider `/chat/completions` request.
- At least two `ToolCallResult` occurred.
- At least one `microcompact_boundary` occurs.
- full `compact_boundary` does not occur.
- The context of the last `model_request` contains a microcompact placeholder.
- The last `model_request` only retains the most recent original sentinel of the two Bash results.
- Final assistant response contains fixed completion mark.

### manual-full-compact

The real model first executes two ordinary text turns, then executes `/compact`, and finally continues a round of dialogue. The focus of acceptance is not to verify the summary word-for-word, but to verify the structured boundaries of full compact:

- Generates `compact_boundary`.
- `trigger = manual`,`phase = standalone_turn`.
- `querySource = compact`, `toolCount = 0` for summary model request.
- User-defined compact directive enters summary request.
- The next round of provider-visible context after compaction contains the post-compact continuation summary.

### auto-full-compact

The real model executes a large stdout `Bash`. The runtime configures a very low auto compact threshold and disables microcompact to ensure that full compact is triggered before the next model step after the tool results are returned. acceptance:

- At least one `ToolCallResult`.
- Generates `compact_boundary`.
- `trigger = auto`,`phase = mid_turn`.
- The final response contains a fixed completion mark.

### compact-ptl-retry

The scripted provider in Docker returns OpenAI-compatible `context_length_exceeded` in the first compact summary request, and returns summary in the second time. acceptance:

- compact request occurs at least twice.
- The second request comes with `compactPromptTooLongRetry = 1`.
- The same compact case in capture has 400 and 200.
- Still eventually produces the standard `compact_boundary`.

### reactive-compact

The scripted provider in Docker returns `context_length_exceeded` in the main request of a normal turn, and the runtime triggers reactive compact and replays the current round of requests. acceptance:

- Generates `compact_boundary`.
- `trigger = reactive`,`phase = reactive`,`compactReason = provider_overflow`.
- The capture contains the 400 overflow of the main request.
- The final response after the retry contains a fixed completion marker.

## Artifact Layout

Scheduled tasks should use the top-level `result.json` as the machine judgment entry:

```text
result.json
capture.json
events.json
cases/
  microcompact/
    capture.json
    events.json
    result.json
  manual-full-compact/
    capture.json
    events.json
    result.json
  ...
```

The top-level `result.json` only holds the suite/case summary; the complete provider capture and runtime events for each case are placed under `cases/<case>/`. The top-level `capture.json` and `events.json` are index files that facilitate the discovery of the log path of each case when the scheduled task uploads or archives.

## Not included in the planning items of passing E2E yet

`session memory compact`, `partial compact`, automatic recovery of recent files after compact are still explicit follow-up capabilities in the plan and should not be disguised as passed timed cases. The current timing suite only covers the first batch of implemented main paths: manual full compact, auto compact, PTL retry, reactive compact and provider-neutral local microcompact. After these capabilities are implemented, this spec must be expanded first, and then passing E2E must be added.

## Configure boundaries

E2E uses the existing `PIXCODE_API_KEY` as the API key fallback and does not add a new `PIXCODE_` environment variable. DeepSeek base URL and model id are written in the runner/config fixture by default, and can also be overridden through runner CLI parameters; these overrides only affect the E2E process and do not enter the product configuration layer. The scripted provider case uses a temporary fake provider configuration, `apiKeyRequired = false`, and does not read the real API key.

Docker runner uses the warehouse root directory as the build context and executes `pnpm install`, `pnpm build` and E2E runner within the container. The default base image is `node:24.14-alpine`, which can also be overwritten as a local image or enterprise image source through Docker build arg; npm registry is also only overwritten through Docker build arg to avoid adding new product environment variables. `@mbears` scope returns to the npm official source by default to prevent the common mirror source from not synchronizing the scoped package. The image can install the system CA through `INSTALL_CA_CERTIFICATES=true`; if the current network or provider requires additional root certificates trusted by the host, mount the CA file through the Node standard `NODE_EXTRA_CA_CERTS` when running the container without turning off TLS verification. The container only receives the necessary API keys and does not mount the user home directory or global PixCode configuration.
