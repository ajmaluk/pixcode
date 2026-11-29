# MiniMax M3.1 Flash GA and legacy model maintenance

Confirmed for implementation on 2026-10-26; production and test configurations move to revision 38. The goal is to let users select the GA release at supported entry points while distinguishing "closed to new users", "retired", and compatibility aliases. Only configuration, tests, and this directory's documentation are updated; existing protocols are reused, no new Adapter is added, personal model selections are not migrated automatically, and no online release is performed.

## Official evidence and entry points

- [Model releases](https://platform.minimax.cn/docs/release-notes/models): the GA `MiniMax-M3.1-Flash` was released on 2026-10-19 and is no longer limited to plan Preview.
- [Messages API](https://platform.minimax.cn/docs/api-reference/text-chat-anthropic): supports images, video, tool calling, and thinking; thinking is forced and cannot be disabled, `output_config.effort` supports low/medium/high/xhigh/max with default max; maximum output 524288, recommended 131072. The [SDK notes](https://platform.minimax.cn/docs/api-reference/text-anthropic-api) list a context of 1000000.
- [M Plan](https://platform.minimax.cn/docs/m-plan/intro): Preview has been retired, but requests with the old name are served by the GA release. [Plan access](https://platform.minimax.cn/docs/m-plan/quickstart) confirms plan Keys and pay-as-you-go Keys are separate.
- [Vendor lifecycle](https://platform.minimax.cn/docs/faq/models): M2.5/M2.7 stopped accepting new users on October 19 and stop serving existing pay-as-you-go calls on November 18; plan old names already forward to the GA release; a historical table on the same page also calls them retired, which conflicts, so they cannot be deleted early on that basis. M2/M2.1/M2.1-highspeed are already listed as retired, with no existing-user grace period listed.
- [OpenRouter model catalog](https://openrouter.ai/api/v1/models) and [endpoint catalog](https://openrouter.ai/api/v1/models/minimax/minimax-m3.1-flash/endpoints): `minimax/minimax-m3.1-flash` exists; model-level context 1048576, output 524288, supporting images, video, tools, and reasoning. Route capacities differ; one route's higher output limit is not generalized to all entry points.
- The [Go documentation](https://opencode.ai/docs/go/) lists `minimax-m3.1-flash` using Chat; the [existing Go catalog](https://opencode.ai/zen/go/v1/models) also lists that ID. The [Zen catalog](https://opencode.ai/zen/v1/models) does not list the GA release, so it is not added to Zen by guesswork. The documentation now uses the inference URL, and the catalog is still readable at the old path, but that does not mean old-path inference has been verified; this round does not change existing template endpoints.

## Configuration contract

| Template          | New model                  | Protocol | Context | Output limit/budget          | Thinking levels           |
| ----------------- | -------------------------- | -------- | ------- | ---------------------------- | ------------------------- |
| minimax           | MiniMax-M3.1-Flash         | Messages | 1000000 | 524288                       | low/medium/high/xhigh/max |
| minimax-m-plan-cn | MiniMax-M3.1-Flash         | Messages | 1000000 | 524288                       | low/medium/high/xhigh/max |
| openrouter        | minimax/minimax-m3.1-flash | Messages | 1048576 | 524288                       | low/medium/high/xhigh/max |
| opencode-go-chat  | minimax-m3.1-flash         | Chat     | 1000000 | 131072 (conservative budget) | max                       |

All four new members are enabled by default and placed at the head of each template's members; the relative order of the remaining members is unchanged. Exact templateId/modelId rules override the broad M3 rule; shared family rules are not changed. Messages sends `output_config.effort`; the vendor's two entry points additionally send `thinking.type=adaptive`, and aggregator entry points pass effort through their compatible protocols. Go initially exposes only max, passed via Chat's `reasoning_effort`, reusing `max_tokens`. Go's five levels, actual capacity, and old-path inference still await Key verification; the vendor's full contract must not be treated as Go-verified results.

All new models support text, images, video, and tool calling; audio, PDF, and native search are not declared. OpenRouter declares structured output per its catalog; the other entry points do not declare it for now. The vendor's existing base URL is unchanged; the documentation adopting a new domain is not sufficient evidence to replace user endpoints.

| Existing identity                                          | This round's change                                       | Reason and boundary                                                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| minimax / MiniMax-M2.7, MiniMax-M2.7-highspeed             | enabled true → false, members kept                        | New users can no longer call them; verify deletion after the existing-user grace period ends                                            |
| minimax / MiniMax-M2, MiniMax-M2.1, MiniMax-M2.1-highspeed | Template members and their exact rules deleted            | The vendor explicitly retired them; shared rules are not deleted, and personal manual configurations and other providers are unaffected |
| minimax-m-plan-cn / MiniMax-M3.1-Flash-Preview             | enabled true → false, member and original parameters kept | The old name still forwards and is not an unavailable identity; the GA name is added for active selection                               |
| minimax / MiniMax-M2.5, MiniMax-M2.5-highspeed             | Kept disabled by default with members retained            | Same grace period as M2.7; not deleted early                                                                                            |
| Vendor M3 and old MiniMax members on OpenRouter/Go/Zen     | Unchanged                                                 | The vendor lifecycle cannot be extrapolated across entry points; aggregator catalogs still carry the old models                         |

Personal explicit overrides such as enabled and capacity still take priority. Default-disabled does not switch users to a new model for them; keeping an alias also does not mean it remains a default recommendation. The added/disabled/deleted list is reviewed together with the configuration digest. Both environments derive from the same production source, and template brand order continues to follow the [ordering rules](./configuration.md#vendor-display-order).

## Verification and delivery

First write tests for both environments covering the new catalog entries, per-level requests, lifecycle, personal overrides, and non-target configuration protection, then modify the configuration. The full digest uses revision 37 as the baseline and exempts only the four additions, three deletions, and three enabled changes in the tables; the old phased full digest is superseded by this latest boundary, and existing model behavior tests are retained. Unrelated changes must not be masked by updating the whole new-file digest.

This round adds no UI interaction and no new desktop E2E. Configuration checks cannot prove real account permissions, streaming, tool history, or media availability; afterwards, per the [validation rules](./validation.md), use each product's credentials to run streaming and two-round tool round-trips and verify all thinking levels, capacities, old endpoints, and the Preview alias. Not having a Key does not block evidence-backed additions from being merged.

Git revision 38 does not equal online adoption; dynamic delivery uses an independent new URL and hash, does not overwrite 36/37, and verifies the test and production control planes separately. Rollback restores the old configuration with a higher revision and regenerates the test files; the revision must not be lowered; restoring retired members does not mean the upstream is available again.

2026-10-26 verification results:

- The new tests failed 14 items on the old configuration and pass 14 after the change; 225 items across 9 files related to configuration, thinking Map, templates, and historical behavior pass.
- `pnpm test:unit:affected --base a803b46643b4789bac2ad6b0129915e07d0dad0a`: 145 items across the 6 officially selected files pass.
- `pnpm typecheck`, `pnpm lint` (191 pre-existing warnings, 0 errors), `pnpm architecture:check --changed` (0 violations), and `pnpm provider:config:check-test` pass; formatting, documentation links, inventory statistics, both environments' hashes, and open-source feature-word checks pass.
- Both environments have 34 templates, 313 members, and 126 enabled by default; only the four additions, three deletions, and three enable/disable changes above occurred; endpoints, brand order, account configuration, and shared rules are unchanged.
- No real-Key inference, UI E2E, or online release was performed; the public Models catalog and offline parameter mapping do not equal verified inference.
