# Lite Model level implementation plan

## background

PixCode version 1 model scheduling requires only two capability levels:

- `main`: the main model, which handles ordinary agent loops, code modifications, complex reasoning and default tool calls.
- `lite`: lightweight model that handles low-risk, short-context, structured small tasks.

`lite` must be an optional capability. When the user does not configure `lite`, all lite requests are resolved to the current `main`, ensuring that the single-model configuration is still fully available.

## Target

1. Use `lite` naming uniformly in spec, contracts, config and runtime.
2. Remove the old `small` / `small_model` configuration for compatibility and expose only `lite`.
3. Establish a clear model parsing entry, so that the business logic only expresses the request role and does not directly spell the model string.
4. The first version does not automatically classify task complexity, and only uses `lite` in clear scenarios.

## non-target

- Do not create large model catalogs.
- Don't do automatic main/lite classifier.
- Do not add `PIXCODE_MODEL_LITE` environment variable. If environment variables are really needed later, the purpose, priority, error behavior, and test coverage must be supplemented first.
- Don't scatter provider compatibility branches to core runtime.

##Configuration contract

Recommended single model configuration:

```json
{
  "provider": {
    "deepseek": {
      "kind": "openai-compatible",
      "name": "DeepSeek",
      "options": {
        "baseURL": "https://api.deepseek.com",
        "apiKey": "sk-..."
      },
      "models": {
        "deepseek-v4-pro": {}
      }
    }
  },
  "model": "deepseek/deepseek-v4-pro"
}
```

When you need to distinguish between `main` and `lite`:

```json
{
  "provider": {
    "deepseek": {
      "kind": "openai-compatible",
      "options": {
        "baseURL": "https://api.deepseek.com",
        "apiKey": "sk-..."
      },
      "models": {
        "deepseek-v4-pro": {},
        "deepseek-chat": {}
      }
    }
  },
  "model": {
    "main": "deepseek/deepseek-v4-pro",
    "lite": "deepseek/deepseek-chat"
  }
}
```

Parsing rules:

1. `model` string is equivalent to `model.main`; the value must be `provider/model`.
2. `model.main` / `model.lite` only accepts `provider/model` string and does not accept inline target.
3. `model.lite` is optional; if missing, the `lite` role resolves to the current `main`.
4. `small_model` and `model.small` are no longer compatible inputs and the schema must be rejected.
5. If `model.lite` points to a non-existent provider/model, the error will be attributed to `provider_not_configured` or `model_not_found`, and you cannot silently fall back to main.
6. `apiKey` and `headers` belong to the provider connection configuration and are read from `provider.*.options` first; when `apiKey` is not configured, the adapter can fallback from the environment variable, but does not expose the `apiKeyEnv` user field.

## Role parsing contract

Added new unified analysis entrance:

```typescript
type ModelRequestRole = "main" | "lite" | "compact" | "review" | "subagent";

interface ModelRoleResolver {
  resolve(role: ModelRequestRole, context: ModelRoleContext): ModelRef;
}
```

Default mapping:

| Role | Default Model |
|------|----------|
| `main` | `model.main` |
| `lite` | `model.lite ?? model.main` |
| `compact` | `model.main` |
| `review` | `model.main` |
| `subagent` | parent model |

You can point `compact` or a specific subagent to `lite` in the role policy later, but the first version will not change automatically.

## The first batch of lite usage scenarios

Only access in clear low-risk scenarios:

- Local TUI session title generation; if the user does not configure `model.lite`, the request must resolve to the current default/main model, but `modelRef.role` is still logged as `lite`. PixCode app-server and headless do not enable header generation by default.
- tool batch short summary.
- Structured judgment of hook prompt.
-away summary/idle summary.
- Simple permission specification or read-only classifier.

Not used for:

- Main agent loop that needs to be modified across files.
- destructive tool decision-making.
- compact text summary, unless explicitly released in subsequent specs.
- The final conclusion of the review or safety judgment.

## Implementation order

1. Spec updated: `docs/design/v2/model/README.md` and loop interface draft use `lite`.
2. Contracts:
   - `ModelRole.Small` changed to `ModelRole.Lite`.
   - `RuntimeConfig.model` is parsed into `{ main, lite? }` by provider-first config.
   - User configuration does not retain `RuntimeConfig.model.small` compatibility entry.
   - User configuration does not retain inline target compatibility entries.
3. Config adapter:
   - file config reads `model.lite`.
   - Reject `model.small`, `small_model` and inline targets.
   - Do not add lite environment variables.
4. Bootstrap/runtime:
   - Introduce `ModelRoleResolver` or equivalent helper.
   - The runtime no longer directly holds a single `defaultModelRef` as the sole source for all requests.
   - Normal requests use `role: "main"`.
   - Explicitly use `role: "lite"` for low-risk sidecar tasks.
5. Events/logging:
   - `model.request` and network status event logging to the final `ModelRef`.
   - Additional records of `requestedRole` are needed to explain why a request went to `lite` or inherited `main`.
6. Tests:
   - Supplement contracts/config/resolver unit test first.
   - Then connect to the runtime scenario test.

## Testing requirements

Must cover:

- When `model.lite` is not configured, `lite` resolves to `main`.
- When configuring `model.lite`, the lite scene uses lite, and the main scene still uses main.
- schema rejects `small_model`, `model.small` and inline targets.
- When the lite provider is not configured, it returns a structured error and does not fall back silently.
- The session/model event contains the final `ModelRef` and the request role.
- Subagent inherits parent by default and will not be automatically downgraded due to the existence of lite.

Verify command:

```text
npm run lint
npm test
```

## Acceptance criteria

- Single model users can continue working without new configuration.
- Dual-model users only need to configure `model.lite` to use lightweight models for explicit sidecar tasks.
- The core business logic does not directly read the config key or environment variables, but only obtains the model through the role resolver.
- `small` / `small_model` is no longer available as user configuration, event or public API input.
