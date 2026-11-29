# Read Tool Model-Visible Result Contract

## Background

The Read tool's provider-visible `tool_result` (including `is_error` and text content) is the model's sole basis for understanding read results. This document constrains the model-visible form of Read for warnings, duplicate reads, preflight failures, image reads, and ordinary text reads; structured output and internal error types are not within this convergence scope.

## Goal

- Read's model-visible warning / dedup / preflight error use fixed, regression-testable copy and wrapping.
- Keep structured output and internal error types debuggable; only converge the model-visible text boundary.

## Design

- The `file_unchanged` model-visible content is fixed as:
  `Wasted call — file unchanged since your last Read. Refer to that earlier tool_result instead.`
- Inline warnings in Read tool results use a single-line `<system-reminder>body</system-reminder>`. This is a dedicated path in the Read mapper and does not replace the global `wrapSystemReminderForSource(...)`.
- When non-empty text is read successfully, the old malware reminder is not appended; only conditionally generated freshness / truncation reminders and the body text with line numbers are output.
- The provider-visible tool result of an image Read retains only the image block. Dimension and coordinate conversion data produced by image resize continues to be retained in the structured output, but no additional text block is generated.
- When Read input semantic preflight fails, the handler catches the custom issue from `ReadInputSchema.parse(...)` and throws a recoverable `ToolExecutionFailed`, with the message `<tool_use_error>${issue.message}</tool_use_error>`.
- Non-Read or non-custom semantic validation errors continue through the existing general validation path, avoiding mistakenly wrapping all schema errors into the `<tool_use_error>` format.

## Acceptance

- `read-tool-contract.test.ts` covers successful text not appending the old safety reminder, images containing only the media block, dedup copy, the Read warning single-line wrapper, and binary/device preflight `<tool_use_error>`.
