# Settings Sync Provider Import

When `settings-sync` imports the `providers` category, it writes to two flows simultaneously:

1. Runtime configuration mirror
2. The settings page `Model Providers` data source `~/.pixcode/v2/model-providers.json`

## Import Strategy

- Only import missing items, without overwriting existing providers
- Runtime configuration still lands in each workspace config directory in the agent's native format
- Settings-page-visible providers only import "currently recognizable custom providers"

## Current Mapping Scope

### Claude Code

- Read from `settings.json`:
  - `env.ANTHROPIC_BASE_URL`
  - `env.ANTHROPIC_AUTH_TOKEN` / `env.ANTHROPIC_API_KEY`
  - `model`
  - Claude slot mapping-related env
- If a custom endpoint or apiKey is missing, no settings page provider is generated

### Codex

- Read the current `model_provider` from `config.toml`
- Only import the currently selected provider table
- Read `OPENAI_API_KEY` from `auth.json`

### OpenCode

- Infer the provider key from the current `model` in `opencode.json`
- Only import the currently selected provider
- Generate the settings page provider from provider `options.baseURL` / `options.apiKey` and `models`

## Deduplication Rules

Any of the following hits is considered already existing:

- Same provider id
- Core configuration of endpoint / apiKey / models / mapping / supportedFormats is completely identical

This avoids duplicate imports and also avoids overwriting providers the user has already manually adjusted on the settings page.
