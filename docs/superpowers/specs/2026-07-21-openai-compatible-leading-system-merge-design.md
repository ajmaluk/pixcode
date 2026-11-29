# OpenAI-compatible presystem message merge design

## Feature/change summary

| Field                 | Value                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Change                | OpenAI-compatible Combine multiple system message from the beginning into one before the request is sent                 |
| User-visible surfaces | No direct UI changes; Old chat texture no longer miscalculated for multiple prefix systems or only retained the last one |
| Existing code owners  | `apps/pixcode-cli/packages/adapters/src/model/transform.ts`,`system-message-compat.ts`                                   |
| Evidence              | Aadapter Monometric and Real `@ai-sdk/openai-compatible` fake-fetch wire body                                            |
| Out of scope          | Anthropic, OpenAI Responses, gateway/custom provider, coreContextBuilder, middle session system semantic                 |

## Background and root causes

Core ContextBuilder intentionally created for different stability and size baseary CLI I don't know, prefix, capable body, dynamic body, system message. AI SDK It's... OpenAI-compatible Chat Rules converters will send these messages article by article, and will not replace the caller merge.

OpenAI-compatible Only bound HTTP , without binding backend models chat template. Partially old template accepts only one beginning system; There is also a texture that overwhelms the old value when running through multiple systems. So, more than one part of the system has to be kept in provider-neutral core inside, but needed OpenAI-compatible Aadapter Sequenced Border Normalization.

## Clarification log

| Round | Question                                                                                    | User answer                                                 | Boundary fixed                                   | Follow-up needed |
| ----- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------ | ---------------- |
| 1     | Is it possible that you could... OpenAI-compatible Merge multiple systems before requesting | User confirms that it can and will be achieved              | It's compatible repair. No change.               | no               |
| 1     | Whether or not to raise the session segment system to the beginning                         | Accept the findings: only start with a consolidation        | Prohibits changing the causal position of system | no               |
| 2     | Whether to reject prefix after system                                                       | User confirms the check is over-drived and requests removal | only merge prefix, middle system as it is        | no               |

## Contract requested

Only when `providerKind === "openai-compatible"` \_Other Organiser

1. Recognizes continuous system prefix from message index 0.
2. Use precise separator in the original order when two and more systems are present in prefix `\n\n` Connects text, not trim, not sorting, not missing blanks.
3. The merger results occupy the position of the former first system; The rest of the user, ansistant, tool message is the same as the order.
4. 0 or 1 prefix system does not create additional transformations.
5. If after the prefix appears again, maintain its original location and content; Aadapter does not promote, downgrade, rewrite or reject the middle segment system.
6. Anthropic, OpenAI, Gateway, Custodian program continues to keep the original multiple stym.
7. Core ContextBuilder continues to keep multiple stems to avoid damage to Anthropic Cache baseary.

```text
provider-neutral core          adapter                         HTTP wire
system(prefix)  ┐
system(stable)  ├─ openai-compatible ─> system(prefix\n\nstable\n\ndynamic)
system(dynamic) ┘                                  │
user / assistant / tool ───────────────────────────┴─> The original order remains unchanged

Non-OpenAI-compatible ───────────────────────────────────> Leave all as is
user ... system(mid-conversation) ─────────────────────> Original position transparent transmission, no hoist
```

## Domain scope and high-risk cross-products

| Domain                        | Include? | Decision                                                                  |
| ----------------------------- | -------- | ------------------------------------------------------------------------- |
| Model/provider/runtime config | yes      | `providerKind` Only enable switches to be converted to an adapter all     |
| Conversation/session behavior | limited  | Save message order only, without modification session/history/persistence |
| Mobile remote/replayable      | no       | Last shared with mobile agent; Do not change the semantics of Delivery    |
| Workspace identity            | no       | Do not read workspace-related fields                                      |
| Protocol/schema               | no       | `ModelInputMessage` and `@pixcode/protocol` Nothing's changed.            |

High-risk intersections only have the number of provider kind x system positions x system. Client, workspace, stream/generate Both fold from the same adapter to the unitary function and do not expand to stand-alone product status.

## Candidate combinations and pruning

| Candidate ID | Provider                        | Input shape        | Expected effect                                    | Status   |
| ------------ | ------------------------------- | ------------------ | -------------------------------------------------- | -------- |
| OCS-01       | OpenAI-compatible               | 0 systemstem       | Current Conversion                                 | accepted |
| OCS-02       | OpenAI-compatible               | 1 preset           | Current Conversion                                 | accepted |
| OCS-03       | OpenAI-compatible               | 2+foreset          | Merge into one, with the order and text unchanged  | accepted |
| OCS-04       | OpenAI-compatible               | Our post-system    | Keep original position and content, no hoist       | accepted |
| OCS-05       | Anthropic/OpenAI/gateway/custom | 2+foreset          | Do Not Merge                                       | accepted |
| OCS-06       | generate/stream                 | Same message input | Common `toAiSdkMessages` And keep the same result. | accepted |

The following combinations of cuttings: desktop/cell, local/remote, continuous/replayable, workspace identity. They all decide to belong to the transport or runtime before requesting access to the adapter without changing the purity of the design. message/providerKind Enter.

## Accepted cases

| Case ID   | Setup                                  | Action                               | Assertions                                                 | Evidence layers     | E2E status   |
| --------- | -------------------------------------- | ------------------------------------ | ---------------------------------------------------------- | ------------------- | ------------ |
| OCS-01/02 | OpenAI-compatible,0/1 system           | Call message translation             | No change in quantity and content                          | unit                | adapter unit |
| OCS-03    | Three prefix system + ordinary history | Call Transform and Real SDK generate | There's only one system, follow-up. roles/order No change. | unit + network body | adapter wire |
| OCS-04    | Insert system after user               | Call Transform                       | Keep position and content, prefix still merge normal       | unit                | adapter unit |
| OCS-05    | Anthropic, two forwards, system        | Call Transform                       | Still two stem                                             | unit                | adapter unit |

Unfinished conversation-session E2E catalog/matrix: the fix does not increase user interaction, it's real SDK Wire test directly overwrites final acceptance, desktop E2E Only repeats an adapter request contract.

## Achieving borders

- Yes. `system-message-compat.ts` Provides an exclusive pure function, and `toAiSdkMessages()` Call before entering the role-by-role conversion.
- Do Not Modify `buildProviderRequestMessages()`Hold on. core/provider Provide neutral.
- Not in Final JSON Fetch wrapper parses and rewrites unknown body; The typed message boundary preserves the character and order constraints.
- Merged systemstem to inherit the last system cache-control marker. The marker projector only projected options, without prejudice OpenAI-compatible wire; Keep it to avoid unnecessary drift of the intermediate state of the adapter.

## Authentication

- `model-transform.test.ts`: OCS-01 to OCS-05.
- `openai-compatible-system-messages-wire.test.ts`: Real SDK Make fetsch, claim the end. `messages`.
- `pnpm --filter @pixcode/adapters typecheck`.
- Root Directory `pnpm typecheck` and `pnpm lint`.
