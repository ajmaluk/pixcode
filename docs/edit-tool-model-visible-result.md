# Edit Tool Model-Visible Result Contract

## Background

The Edit tool's provider-visible `tool_result` is the basis on which the model judges whether an edit took effect and whether the file needs to be read again.
This document constrains the model-visible text when Edit succeeds and fails, the escaped matching of `old_string`, and the read state determination for read-before-edit.

## Behavior

- The model-visible text of a successful Edit needs to carry the freshness suffix:
  ` (file state is current in your context — no need to Read it back)`.
- When an Edit execution error enters the model context, it needs to be wrapped as
  `<tool_use_error>...</tool_use_error>`, but the original error message used by UI/logs still remains bare text.
- `\uXXXX` escapes in `old_string` should match real characters in the file, for example
  `<tag>` matches `<tag>`.
- A partial view read state that has been read and is unchanged can serve as the read-before-edit basis for Edit;
  after the file changes, the stale guard must still be applied.

## Goal

1. Edit success/error model-visible text uses the fixed forms above.
2. Keep Edit error structured error types and UI display messages from being polluted by `<tool_use_error>` wrapping.
3. Support `old_string` matching with unicode escape fallback.
4. Keep stale file protection, without relaxing write protection for changed files because partial read state is allowed.

## Non-Goals

- Do not modify the desktop, Web, or mobile remote control flows.
- Do not modify the model-visible error formats of other tools such as Read/Bash/WebSearch.

## Verification

- `apps/pixcode-cli/packages/core/tests/edit-tool-contract.test.ts`
- `pnpm typecheck`
- `pnpm lint`
