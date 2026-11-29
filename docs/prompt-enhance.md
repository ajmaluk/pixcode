# Prompt Enhance

The chat input adds a "Enhance prompt" capability, used to hand the current draft to the selected custom model provider for polishing before sending.

## Design

- The UI only collects the current draft and recent conversation context and fills the enhanced text back into the composer.
- The real network request is sunk into `modelProviderService.enhancePrompt()`, with the host side rereading the latest provider configuration by `modelProviderId`.
- The request format is selected by current PixCode provider priority:
  - `claude` prefers Anthropic
  - `codex` / `opencode` prefers Responses
  - `glm` prefers OpenAI Chat
  - `gemini` prefers Gemini
- If the preferred protocol fails, other compatible formats available for the same provider are automatically tried.

## Current Scope

- Only the "custom model provider" scenario is supported.
- Native CLI/native models are not yet integrated, because they do not uniformly expose reusable direct HTTP authentication configuration.
