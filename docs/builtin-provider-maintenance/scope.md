# Maintenance Scope and Principles

## How the mainstream scope is determined

The coverage target is mainstream vendors and their general and coding models, prioritizing the latest generation. Maintenance focuses on promptly adding new models and updating default recommendations, not fine-tuning historical models or copying entire product catalogs.

Confirmed 2026-10-15, the seven principles are:

1. **Cover mainstream vendors as fully as possible, prioritizing the latest model generation.** Latest flagships, lightweight/fast tiers, and coding models are all actively included, not only the most expensive or largest-parameter models.
2. **Actively enable new, popular, and free models by default.** All three conditions need not hold at once; a Preview name alone is not a reason to disable by default.
3. **Connect whatever the existing three API types can connect.** Use `anthropic-messages`, `openai-chat-completions`, and `openai-responses`; candidates needing extra protocols, authentication, or response/history adaptation are deferred.
4. **No separate blanket Agent-eligibility review.** Mainstream general and coding models are maintained for tool-calling scenarios, checking only the API's tool-calling declaration and whether the existing execution path can express it. Models explicitly lacking tool calling, and different-purpose models such as pure image generation, voice, and Embedding, do not enter this round's conversation/Agent templates. This maintenance expectation does not claim every new model's actual tool loop has passed.
5. **Missing API Keys do not block inclusion or default enablement.** Confirm product entry points, original IDs, protocols, and parameters from official materials, completing configuration and applicable repository checks; real API measurement is recorded separately and filled in once Keys exist. Do not guess API IDs directly from news names.
6. **Keep legacy models compatible with reduced maintenance investment.** Do not fine-tune legacy models item by item; default recommendations gradually shift to the new generation, deleting only members confirmed unusable at the corresponding entry point. Original and aggregation entry points are confirmed separately, and catalog gaps do not directly mean unusable.
7. **Additions proceed directly; existing changes are listed for discussion first.** Existing items' enable/disable, rule changes, and deletions present concrete before/after differences and execute after discussion and confirmation; production and test configuration sync single-sourced, with principles updated in this directory promptly.

"New" in default recommendations is judged per vendor and product entry point. Official releases, catalogs, and API materials confirm actual integration facts; existing user usage, test-Key availability, and separate maintainers are no longer extra eligibility thresholds for adding mainstream models. After a new generation is enabled, the old generation may move to general maintenance and disable by default, without deleting members or silently migrating user selections on that basis.

Vendor ordering uses stable brand blocks of "Zhipu vendors zone, domestic, overseas originals, aggregation platforms", with same-brand products contiguous; additions insert at their proper positions, and personal instance ordering is not overwritten by releases. See [vendor display order](./configuration.md#vendor-display-order) for the complete rules, zone exceptions, and current order. Latest-model priority does not mean vendor brands change position frequently.

## Authorization boundaries for additions and existing changes

Confirmed 2026-10-14: **for additions fitting the established scope, existing protocols, and verification requirements, maintainers may directly research, add specs/tests, implement, and submit MRs without requesting product approval item by item; modifying or deleting existing configuration first explains the proposal to a human for discussion and confirmation, then executes.** This authorization does not extend to releasing, paid calls, or changing user configuration.

| Action                                                                                                                                                     | Handling                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New templates, new model members, and rules acting only on new identities                                                                                  | Proceed once material and protocol evidence suffices; popular, free, and latest mainstream models are actively enabled by default, with missing real Keys recorded separately as pending measurement rather than forced disabling |
| Adjusting existing model capabilities, reasoning values/Maps, default enable/disable, or ordering; modifying existing URLs, Access, or template identities | First list current state, proposed values, rationale, affected entry points/users, and compatibility plans, implementing after discussion and confirmation                                                                        |
| Deleting, downgrading, disabling, or replacing models or templates                                                                                         | Same as above; official retirement announcements and catalog gaps are discussion evidence, not automatic execution authorization                                                                                                  |
| New broad rules that would hit existing models or other entry points                                                                                       | Treated as existing changes, without bypassing discussion as "just appending JSON"; first compare legacy members' resolution results                                                                                              |
| Incrementing revisions for additions, deriving test configuration, updating inventory and maintenance docs                                                 | Necessary accompaniment to addition work, completable directly; must not smuggle in other configuration changes                                                                                                                   |

Discussion proceeds in units of concrete before/after differences; where the authorization scope is already clear, do not ask again. Research and gap records may continue, with unconfirmed existing changes listed separately as pending discussion without blocking independent additions. Missing-Key state and addition approval are recorded separately.

Supplementary confirmation 2026-10-15: **anything needing extra integration adaptation is not connected for now; vendors, product entry points, and models the existing execution path directly supports may all proceed, without per-item integration approval requests.** Batches indicate implementation order only and must not misread "later" or "by need" as unauthorized. The judgment unit remains the concrete product entry point, model, and protocol, without brand-wide blanket permission or exclusion.

Short-term, only the three existing API types `anthropic-messages`, `openai-chat-completions`, and `openai-responses` are used. New templates, members, capability fields, and parameter mappings in existing CEL Option Maps are configuration maintenance; new protocols or authentication methods, dynamic credentials/Headers, request encoding, response-stream or history conversion, and SDK additions/upgrades for compatibility are extra adaptation, deferred this round. Routine tests, documentation, Logos, and name maintenance are not protocol adaptation.

Google's native Gemini API is deferred; if the official Chat-compatible entry point and aggregation entry points prove supportable by the existing execution path without changes, they may also proceed under the addition principles, without being described as native protocol support. Mistral paths needing response/history-block conversion, cloud entry points needing authentication refresh, and paths needing new session Header wiring are likewise deferred; recording the gaps suffices, without developing adaptation incidentally in this expansion round. An official compatible endpoint does not mean tool loops pass; material, Key-verification, and default-enablement requirements are unchanged, and existing configuration stays as-is.

Addition principles update this directory in the same round they are concluded: scope goes on this page, process syncs to the maintenance workflow, and concrete candidates/exceptions update the expansion plan; they must not live only in chat or MR comments.

## Three lists

| List                      | Meaning                                                                                            | How it enters configuration                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Maintained                | Templates and model members in the current JSON                                                    | See [current state](./current-state.md); does not mean everything was measured this round                             |
| Continuously observed     | Mainstream vendors' new models, existing entry-point gaps, potential new vendors                   | Collect evidence, verify, and submit configuration MRs separately                                                     |
| Pending capability design | New protocols, cloud credentials, deployment identities, and other items beyond existing contracts | Deferred this round with gaps recorded; confirmed separately later, without fake-compatibility configuration bypasses |

Existing coverage includes the account provider, Kimi, MiniMax, DeepSeek, Qwen, MiMo, OpenAI, Anthropic, and xAI, plus OpenRouter and OpenCode Go/Zen. Concrete entry points and models follow current state and the JSON.

The expansion observation scope includes Google Gemini, Mistral, Tencent TokenHub, Volcano Ark, StepFun, and SiliconFlow, plus cloud entry points such as Azure and AWS Bedrock; this is not a list of candidates all satisfying integration conditions, and items fitting the addition principles above need no per-item re-approval. See the [expansion plan](./expansion-plan.md) for current evidence, concrete models, priorities, and unverified conditions. Google's native protocol and Vertex, cloud-platform credentials/deployment names, and similar are evaluated separately; compatible APIs, native protocols, and cloud identity authentication must not merge into one conclusion.

Cloud entry-point investigation must first clarify the actual product path, then decide whether an ordinary template can express it. The official contracts below were checked 2026-10-14, with real credentials and execution paths not yet verified; evidence links and candidates are in the expansion plan:

- Azure: the v1 API Key path can use compatible clients without date-style API versions; the relationship among resource URLs, Deployments, and model capabilities still needs verification. Paths needing new Entra identity or auto-refresh adaptation are deferred this round.
- Volcano Ark: ordinary API, Coding Plan, and Agent Plan Keys, endpoints, and Model / Endpoint IDs are confirmed separately; plan models must not serve directly as ordinary API identities.
- AWS Bedrock: first distinguish the API Key + Responses compatible path from IAM / signing paths. The former does not automatically require a new protocol; Region, runtime / mantle, Profile ID, and permissions still need verification. When capabilities the existing Access lacks, such as credential refresh, are needed, defer this round.
- Gemini/Vertex: native and compatible protocols are verified separately; model capabilities, tool encoding, authentication, and product entry points cannot evidence one another. The native protocol not yet being integrated does not mean observing its model changes stops.

## Maintenance levels and default enablement

Confirmed 2026-10-15: within mainstream vendors and conversation/Agent models, **popular, free, and latest are all positive bases for default enablement, and models fitting existing integration capabilities are actively enabled**. All three conditions need not hold at once, and selection is not limited to the largest models. Real-Key measurement state is recorded independently and is not a uniform precondition for default enablement.

- **Focus maintenance**: currently promoted, popular, free, or latest Agent-suitable models, enabled by default, considering capability, speed, cost, and stability together.
- **General maintenance**: other models official entry points still accept with usage value, usually disabled by default with user selection allowed.
- **Continuous observation**: leads whose concrete entry points, models, or existing-protocol integrability are unconfirmed are recorded first. Once materials confirm integration and applicable repository checks pass, they may be enabled by default under the principles above and marked pending measurement; projects with only news names and no integrable product yet remain on the observation list.
- **Legacy models and exiting maintenance**: legacy models' capabilities and parameters are not fine-completed item by item for now; only members confirmed unusable at the corresponding entry point are cleaned up. Catalog gaps and announced-but-still-usable deprecations are not deletion bases; original and aggregation entry points are confirmed separately. Record deletion reasons and alternatives.

Default enablement, real measurement, and configuration delivery are recorded separately; default enablement does not mean measured or live. Candidates needing extra protocols, authentication, or response adaptation remain deferred. Current default enable/disable has historical differences — see current state; existing enable/disable adjustments still follow the authorization boundaries above for discussion, without claiming the JSON changed because principles updated.

Supplement 2026-11-04: real API regression currently prioritizes Providers with leading actual traffic, with scope following maintainers' traffic information and this round's list; other entry points complete static checks with explicit pending-measurement marks. Verification-resource priority does not shrink model maintenance scope or change the default-enablement principles above. See [real verification priority](./validation.md#real-verification-priority) for execution requirements.

Default enable/disable is written in `templateModelRules`, not inferred from UI names. Template membership, default enable/disable, and capability rules are reviewed separately. Moving from focus to general maintenance is not deletion; template removal is not deletion of user custom models or historical selections either.

## Product entry points and protocols

- Where ordinary APIs, Coding Plans, and Token Plans differ in endpoints or credentials, templates are distinguished by product entry point. Regions split only when actual configuration/product requirements differ and existing templates cannot express them clearly.
- Following the established principle: official templates prefer Anthropic Messages where officially supported and expressible by the existing execution path; otherwise they use other existing protocols that entry point supports, with measurement state recorded separately. This does not require migrating existing Responses/Chat templates.
- One template has one `api.type`. When models at the same site need different protocols, split templates the existing way; do not place incompatible models in one template and guess protocols at Runtime.
- `templateId` is stable and instance `providerId` independent. Modifying a template must not rename user instances, overwrite user addresses, or rewrite saved selections.
- Capabilities rest on official models and protocols, without lowering all same-model capabilities for a lagging third-party proxy. Known site differences go in Site rules; users' own proxy limits are expressed by exact personal overrides.

## Aggregation services

OpenRouter's target scope is the intersection of "maintained upstream models" and "models that entry point actually offers and can use". Do not copy the entire dynamic catalog or cover only a few brands; each included upstream brand should have suitable focus models, with the rest selected by maintenance level.

OpenCode Go and Zen are different product catalogs, with model permissions, endpoints, and protocols verified separately. Existing three-protocol templates continue to be maintained separately; IDs or entitlements Zen returns must not serve as Go evidence. Other aggregation services redefine scope on integration, without copying one vendor's catalog structure.

Aggregation model IDs are saved as-is, including vendor prefixes, casing, and suffixes with actual routing meaning. Prefixes must not be uniformly stripped at runtime. Batch processing, image generation, Embedding, TTS, dedicated completion, and similar must not join current conversation/Agent templates merely for appearing in a Models API; they need corresponding product execution capabilities.

## Removal and compatibility

First check official retirement/alias-routing changes, then distinguish four actions: removing members, disabling default enablement, deleting capability rules, and migrating identities. General rules may still serve other templates or user custom models; exact rules detached from static membership may also act on personal same-ID models, so set differences alone do not justify deletion.

Confirmed 2026-10-26 during MiniMax production-edition maintenance: **stopping new users, existing-user grace periods, full discontinuation, and legacy-name forwarding are four states.** Legacy models stopping new users may be disabled by default after discussion, without deletion as unusable during grace periods; legacy names still forwarding are kept as compatibility members, with production names added independently and enabled by default and legacy aliases' default-disable likewise confirmed first. When dates and status tables on the same official page conflict, record it explicitly without picking favorable wording to delete early; original and aggregation entry points are judged separately. See the [M3.1 Flash specification](./minimax-m31-flash.md) for the confirmed list.

Saved model or reasoning-tier invalidation follows existing selection validation, without silently substituting new models or the highest tier. Any automatic migration needs an independent, explicit product decision and regression evidence.
