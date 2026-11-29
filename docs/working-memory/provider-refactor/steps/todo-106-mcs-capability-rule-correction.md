# Todo 106: MCS corrected with site capabilityrule

> State: Real SDK wire verify and review by state. I'm not sure what I'm saying. Implementation/test evidence, cross-border review and real environment restrictions see [Delivery of the batch](./provider-todos-105-113-delivery-review.md). 2026-09-10

## Principles and targets

Following [The Match configuration maintenance principle of the Design V 2](../design-v2/design.md): mainstream configuration, official priority, non-backward third party compatible implementation, and reduced default capability; site rule maintained by a specific URL.

## Confirmed change

1. remove Anthropic's official website for the full `claude-*` open wide declaration of MCS. The official support model and API Schema declaration MCS; no Sonnet 5 may be mis-started, nor closes the existing native Internet search.
2. restore `claude-opus-4-8` in model level MCS defaultsupport under Anthropic Messages, covering a set front-back format, without requiring the agent site to release an additional line. The user can close in Personal when the agent does not support; correcting the current string on the unknown site Opus 4.8 must be a false string test.
3. The following two sites write a site rule, API for `anthropic-messages`, model unlimited, and declaration for `supportsMidConversationSystem: true` and `supportsNativeWebSearch: true`:
   - `https://pixcode.uthakkan.in/api/v1/pixcode-plan/anthropic`
   - `https://pixcode.uthakkan.in/api/v1/off-peak/anthropic`
4. The rule for the merged URL site involved is broken down by URL (including the common account providers endpoint); retaining the URLs' independent capabilities without the rule breaking down the ability to add another site to one site. It's not about rules or Runtime reconfiguration.

## Bases and boundaries verified

- Current actual Built-in resolution has been reviewed: MCS for official `claude-sonnet-5` is true; MCS for proxy Opus 4.8, Start and Off-Peak is false.
- `contracts/src/model/mid-conversation-system.ts` and `contracts/src/tools/websearch.ts`, which were previously modified to `fe8a3159c7^`, were both released under the `z.ai` domain names and subdomains; therefore, the MCS, native network search for the two endpoints above was originally supported by declarations. This evidence confirms the behavior of the old code, without impersonating the actual passage of the transit test.
- [Anthropic official MCS documentation](https://platform.claude.com/docs/en/build-with-claude/mid-conversation-system-messages) makes it clear that Sonnet 5 does not support MCS; verify the official support model when implementing, and do not use the standard Claude brand matching.
- Runtime continue only consumes the final attribute; does not restore the old URL allowlist, fast model specification, and does not modify the retrypolicy after Selection, account state or requestfailure.
- Personal manifest closescontinue priority, which is not invalidated by model or site default.

## Acceptance list

- [x] Pre-complete configuration resolution regression: official support/non-support model, third party Opus 4.8, front and rear mouse model, API type isolation.
- [x] The Start and the Pair of the PixCode account provider were reviewed with four Providers, eventually MCS and native Internet search were opened; the Common Coding Plan was not reversed.
- [x] verify URL specification and negative cases, do not mismatch unrelated domain names/paths; personal close covers default.
- [x] When the final request encoding veriy is opened, there is a separate system reminder, and when closed, there is a user reminder, and the native tool encoding of the search; not just the checkconfiguration bul value.
- [x] The test, review rule level and coverage sequence are performed in whole batches, record authentic service veriy limits, and do not capture localrequest as upstream acceptance.

## Implementation and review of evidence

- According to the official MCS document current support list, the `modelApiRules` declaration Opus 4.8 / 5,Fable 5 / 5.1,Mythos 5 / 5.1;Sonnet 5 is not open. Remove the broad MCS of the official URL and keep its searchdeclaration.
- The standard Coding Plan, Start, Off-Peak maintains MCS/search for each URL; the original three URL media rules are also broken down by URL, without extending media capability to Off-Peak.
- `mcs-capability-rules.test.ts` + Builtin Integrity + rule-collections: 20 article is passed, covering official/agent, front and back names and point numbers, different APIs, accurate path negatives, tail sliders, Personal false and eight Account Providers.
- `builtin-mcs-search-wire.test.ts` through releaseerule → Core reminder projection → Actual SDK/Adapter → mock fetch, 7 scene passed; co-existing MCS wire/WebSearch co-approved 14 article. The system reminder for the four Start/Off-Peak versions is confirmed with the native search tool encoding, the Sonnet is reduced to a user reminder, the Opus proxy is enabled and the personal closes.
- Reviewed by item: No Runtime URL/model allowlist, no new authentication or retry branches, no Selection write; keep the rule order and Personal ultimately covered. The key/network of the test is all hardware, not calling for real services.
- The official evidence: [MCS support model](https://platform.claude.com/docs/en/build-with-claude/mid-conversation-system-messages), 2026-09-10 Re-verified. Fable 5.1 Template/Other Capability is continued by Todo 113, without repeatedly adding templates.
