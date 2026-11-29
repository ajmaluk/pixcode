# Task Restore Model List Fallback Design

## Background

History sustainable models may no longer be in the currently available models. Last Edition Logic `useTaskRestore` The first of the provider snapshots is used as an automatic fallback, but the provider snapshot is a bottom registry view, which is not the same as the user model drop-down list and is not necessarily acceptable to host runtime.

Actual log has been selected: UI `builtin:account-provider/GLM-5.2` As provider snapshot fallback, but host considers this session model not available; And the toolbar still shows history. `builtin:account-provider/GLM-5.1`.

## Goal

When history is confirmed to be unusable, automatically switch to the first optional model in the model list, the first one that the user can currently see and select in the toolbar.

## Design

- task resolution only task-local Whether or not the model is available and no longer selects the fallback model from the programr snapshot.
- task resource/ send resolution layer no longer transfers old models to runtime when it is confirmed that historical models are not available and there is no visible visible model fallback.
- Autoposition of toolbar model to active task available: the current model is not available `modelSelectGroups` , whether it comes from a primary model or from a custom program, `modelSelectGroups[0].items[0].value` As fallback.
- Automatically switch existing `handleModelValueChange` Link, keep the semantics of UI selection, provider sync, task config and runtime hint.
- If the list of models does not have any optional models, it does not automatically fallback, and the existing not available hints are kept.

## Non-Goals

- Do not introduce new host RPC to query the runtime first available model.
- Do not rely on the Toolbar component in the task resource lib.
- Do not change the behaviour of the user manually switching model.

## Verification

- Single-check to overwhelm an active task that returns to the first item of the model list when the current model is not available.
- Single check to overwrite the first of the provider snapshots when confirming that the model is not available.
- Run related vitest, `pnpm typecheck`,`pnpm lint`.
