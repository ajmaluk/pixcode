# Todo 122: Preserving and showing the specific causes of Subagent model selection failure

> 2026-09-11: 84::::::::::::::::::::::::::::::: Z:: Z: ZX Unconfirmed startup site roots are not yet covered by this repair.

## This round of implementation and evidence

- Only change the selection error structure: six public reasons to enter existing `context.reason`, short bilingual instructions to enter the message at the same time, and a compatible backend that only retains the message path. Original selection is marked with selection only; validity is only for the result of the analysis, not for the model to be executed. There is no change in analysis, inheritance, override, persistence, permission or scheduling.
- The first thing to do is to confirm seven new assert failures at the correct Core Vitest entry point and then implement them. The real front-end runner does not send model requests when starting the front-end failure and retains the cause. Five files 84 tests passed.
- The details of the real ToolLayout are copied in the 390 Chinese light color, 1200 English dark color browser case, and the copy contains stable reasons and complete identity. The toolerror of the fixture is injected by the test, not a cross-process real-machine failure; the real-world shared-host/electron phone is not tested. The screen is cut in three lines, and the copy retains the full text; Linux lacks a middle text form that does not count for the typeface visual acceptance.
- Core typecheck, file lint changes, and architecture check are passed. Core full-size lint still has an existing over-length file error that has not been extended. review confirm public error and back-up message Both consumption are no longer lost, with no Key/Header/configuration full textwrite.

## Confirmed issues

`resolveSubagentSelection` will unify different failures into `Select an available model before starting a subagent`, specifically because it is only in `context.selectionIssue`. Public error projection read `code`, `reason`, etc. field, but does not read `selectionIssue`, so the specific reason is not to enter the toolresult and UI details; the parent model can only see the default configurationerror.

Offline calls for real selection check and error projection, confirmation account connection not available, Provider not available, model not available, level absence, level not support for five reasons, resulting in the same message as `CONFIGURATION_ERROR`, with no distinguishable details. The original CLI `tool.call.failed` filelog can still be retained in `error.context.selectionIssue` and cannot be described as missing all logs.

## Target and Implementation of Restrictions

```text
The real reason for the failure of public selection analysis
  → Subagent Error constructed
  → Public error projections are already in place/toolresult
  → Father model, desktop and mobile remote error display
```

- The reason for the public parsing being returned is not to re-judge whether an account, provider, model or level is available in the UI or error layer.
- Prioritize the alignment of existing error agreements in the Subagent error construct, such as stability causes entering an already existing `context.reason`, necessary identity entering an existing Provider/Model field; avoid extending a set of custom error protocols to individual tools or hardcoding Subagent in the general error layer.
- The user can distinguish between: not selection model, not current account connection, not provider, not model, not/not available, not selectionthinkinglevel, not thinkinglevel, not support. The user-facing documentation is in Chinese with English; the stable reason for machine judgement cannot be relied upon to show document analysis.
- Both the front and back-end boot failure causes are preserved, and the error details and copy content cannot be degraded again into a single single pre-selection model; the parent model's toolresult should also be given specific reasons, not just UI changes.
- Only the fact that there is a default is used to add context to the original selection and the valid selection, and the original provider is not called the re-mapped execution provider. No additional queryaccount or model request, no output Key, Header, configuration full text or session formatting.
- Do not change the default conditions, valid selection resolution, priorities for inheritance and internal override; do not automatically replenish levels, do not return parent models, do not replace Provider, do not change persistence data.
- Pre-update corresponds to spec, and follows the link change requirements of the tool; pre-complete the test and change code with a distinctive characteristic. Keep small-scale repairs, and don't re-write the entire system.

## Acceptance and review

- [ ] Cover all of the above causes of selection failure, check stability causes, readability and necessary identity; normal obvious selection, inheritance and internal override behaviour remain unchanged.
- [ ] Verify through real public error projection and toolresult links, not only assert the thrown Error.context; both front and back coverage are available.
- [ ] UI interaction E 2 E verifyfailure prompt, details and copy content; dual-language remote control for desktop and mobile, without changing existing real-time transmission boundaries. Verification not performed is a true record, not a close.
- [ ] The original log can still be located, no sensitive information is leaked, and no other model is activated or re-selection is written after the failure.
- [ ] The batch is run with the relevant test, type check, lint, and complete review.

## The following is a list of the topics covered by the report:

Report condition: new version,localworkspace; the screenshot has a built-in general-purpose display GLM-5.3/maximum, but the error is reported when it starts. The actual selection and `selectionIssue` of the machine failure has not yet been obtained, and the root cause of the machine has not been declared.

Two clues to verify: a Subagent configuration that has runtime unreadsave; a user/project profile with the same name that covers the built-in profile that the settings page displays; and a project configuration that may retain the old Provider that has not migrated. If it is indeed a newly created Runtime after save, the first article does not explain the first failure. Neither of these bugs are confirmed as bug fixes in this section, nor are they re-examined in this section.

The default level migration is another conditional rendering, but cannot directly explain the current version of the screenshot display the highest level of the screen. This section does not establish or implement level-added migration.

## Code entry point

- `apps/pixcode-cli/packages/core/src/runtime/helpers/subagent-selection.ts`
- `apps/pixcode-cli/packages/core/src/errors/error-payload.ts`
- `apps/pixcode-cli/packages/core/src/tool/executor/errors.ts`
- `apps/pixcode-cli/packages/core/src/subagent/runner.ts`
- `apps/pixcode-cli/packages/adapters/src/logging/serialize.ts`
- `packages/ui/src/ToolCallBlocks/ToolLayout.tsx`
