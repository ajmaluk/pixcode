# Built-in Provider template and model maintenance

This directory is the daily maintenance entry point for built-in Provider templates, model members, and model rules. The maintenance goal is to continuously cover mainstream providers, prioritizing the latest flagship, lightweight/fast tiers, and programming models; new, popular, and free models are actively enabled by default. Where existing protocols can connect, connect; no separate Agent eligibility review is set up; missing Keys are listed separately as pending real tests. Old models get reduced fine-grained maintenance, deleting only confirmed-unusable members. For the complete boundaries see [Scope and principles](./scope.md); each configuration keeps source, verification, and delivery records.

This directory organizes existing contracts and maintenance workflows. Additions fitting the scope and existing protocols can proceed directly; modifying, disabling, or deleting existing configurations is discussed and confirmed first. Google's native protocol is deferred short-term; see the scope principles for specific boundaries. Current Git configuration versions, inventory statistics, and cumulative changes are unified in [Current state](./current-state.md). Ark, StepFun, SiliconFlow, and the Bailian/Kimi/MiniMax independent plans have landed configurations, with real-Key verification listed separately as TODOs.

This directory independently provides the background, concepts, rules, reasons, and operating steps maintenance needs, without requiring prior reading of other documents. In-directory links expand explanations; code links verify implementation; official material links check dated external evidence. Valid conclusions from historical material are incorporated into the body, and unimplemented proposals are explicitly kept as candidates.

## Entering from tasks

| Task                                                                                        | Reading entry                                                     |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Decide which providers and models to maintain, and how to extend and retire them            | [Scope and principles](./scope.md)                                |
| Understand templates, members, rules, parameter mapping, and production/test configurations | [Configuration specification](./configuration.md)                 |
| Adjust template catalog order, insert brands or plans, distinguish personal ordering        | [Provider display order](./configuration.md#vendor-display-order) |
| View current templates, the complete model list, default enablement, and known gaps         | [Current state](./current-state.md)                               |
| View Kimi K3.1 Pro's eight entry-point members and parameter differences                    | [K3.1 Pro spec](./kimi-k3-1-pro.md)                               |
| View MiniMax GA, its four entry points, and old-model handling                              | [M3.1 Flash spec](./minimax-m31-flash.md)                         |
| View OpenAI Terra's addition and Luna/Terra pending regression                              | [Terra maintenance spec](./openai-terra.md)                       |
| View the latest expansion suggestions, rule differences, and batch plans                    | [2026-10-14 expansion plan](./expansion-plan.md)                  |
| View this round's addition scope, per-model evidence, and verification gaps                 | [2026-10-15 implementation spec](./expansion-2026-10-15.md)       |
| Continuously track news, official catalogs, and retirement announcements                    | [Material tracking and this round's findings](./research.md)      |
| Advance from candidates to configuration MRs and assign human collaboration                 | [Maintenance workflow](./workflow.md)                             |
| Obtain API Keys, run real verification, and leave reviewable evidence                       | [Validation rules](./validation.md)                               |
| Run capability-matched model regression, per-level comparisons, and reports                 | [Automated regression mechanism](./regression-testing.md)         |
| Merge MRs, deliver with versions, and dynamically launch and roll back when needed          | [Delivery rules](./delivery.md)                                   |

## Fact boundaries

- **Configuration facts**: `config/provider/pixcode-builtin.json` is the production editing source; test configurations derive by script. Schema, Resolver, and Adapters define the actually expressible and executable scope.
- **Maintenance decisions**: this directory records access scope, priorities, default enablement, and operating rules; additions fitting the confirmed scope proceed directly; existing adjustments/deletions are discussed first, and proposals beyond existing protocol capabilities are kept as candidates.
- **Verification facts**: the repository having configuration, officials having documentation, an account being able to call, and clients having delivered are four different things. They cannot substitute for one another.
- **History and current state**: [Current state](./current-state.md) records this baseline and known differences, and [Configuration specification](./configuration.md) explains current rules and trade-offs. When old lists or historical TODOs conflict with code, re-verify; old configurations are not restored automatically.

The model maintenance unit is **provider product entry point × original model ID × API protocol**. Different plans of the same brand, different aggregator entry points of the same model, and different protocols of the same endpoint cannot share one verification conclusion.

## Completion conditions

A configuration maintenance item completes when scope is confirmed, production/test configurations share a source, related checks pass, real verification and gaps are explicit, and MR merge and delivery states are traceable. Missing Keys may continue research, test additions, and MR preparation, but must keep pending-human-verification status; they cannot be written as already usable or already live.

Fixed account Providers share Release, model rules, and environment conversion with ordinary templates. This directory explains the account entitlements, configuration ownership, and effective boundaries that must be kept during maintenance; account login products, session systems, and remote-control protocol development are outside template maintenance scope.
