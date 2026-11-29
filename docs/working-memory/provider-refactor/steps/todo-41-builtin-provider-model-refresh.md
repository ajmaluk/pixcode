# Todo 41: Built-in Provider Promotional model and attributes refresh

> State: Finished
>
> The evidence is: [`builtin-provider-model-evidence-2026-08.md`](../research/builtin-provider-model-evidence-2026-08.md)
>
> Subsequent correction: The current official model has overturned the call documentation for the current Todo's judgment on the official Endpoint unconfirmed M 3; the final conclusion with the revision 4 see [`Todo 43`](./todo-43-models-api-evidence-and-minimax-m3-correction.md).

## 1. Target

Based on the fact that 2026 - `config/provider/pixcode-builtin.json` current manufacturer website, searchchdiscovery and PixCode products have been confirmed, the 08 upgrade is called revision 3: Complement current mainstream/unique model, correct to determine capability, use the Provider-Model Exact Rule to express default enabled, and make the physical order of the Provider members consistent with the enabled partition.

This round accepts a conservative but imperfect result; do not write unverifyed assumptions as an open state. The model verification API continues to be used independently.

## 2. The impact of the briefing

### 2.1 Changes in the classification

- `option-source`: Built-in Provider Map and Built-in Model Config Rules.
- `draft-default`:settings pagenew/editmodel Effective Model default facts seen.
- `validation`:Registry integrity, Adapter compatibility with media/requestcapability validation.
- `persistence`: release revision Changes; Personal Overlay's storage structure is unchanged.

### 2.2 State and execution chain

```text
Built-in revision 3
├─ Provider members / initial order
└─ Model Config Rules / exact enabled
              |
              v
Account Overlay
              |
              v
Personal Overlay
              |
              v
Effective Provider + Effective Model Config
              |
              v
Registry -> Active Model -> Adapter
```

It does not change Session Selection, queue, compact, memory, subagent, desktop continuous, mobile replayable or workspace identity. Active Model is still freezing Effective Model Config when this round is created.

### 2.3 Is primarily a seed implementation

- `config/provider/pixcode-builtin.json`
- `packages/provider-node/test/pixcode-builtin-integrity.test.ts`
- `docs/working-memory/provider-refactor/design/registry/pixcode-builtin-provider-config.md`
- `docs/working-memory/provider-refactor/research/account-provider-and-builtin-config-review.md`

Current Environment does not have a codegraph tool available; this round is replaced by the official Config,Resolver integrity test,Feature Graph existing `capability.provider-registry` invariant and `rg` reference audit. No discovery needs to change state ownership or async links.

## 3. Decision making

1. `glm-5.3` in the regular Account API is Text-only; not making mistakes is not visual proof.
2. Plan Provider continue to provide Image/Video to actual members through the Provider-scoped Match Rule.
3. Individual/Team joined `GLM-5.3`, with the fixed order being 5.3, 5.3 Flash, 5.2, 5 - Turbo.
4. Start members are still restricted by the upstream account, and the round is non-statically expanded.
5. The new Kimi K 2.7 Code, Qwen 3.8 Max/Flash; supplemented by MiMo v 2.5 Audio static facts.
6. At the time, MiniMax M 3 was considered an unconfirmed candidate and defaultclose; this history judgment has been corrected by Todo 43 and is no longer maintained as a current basis.
7. default enabled using existing `provider-model` Exact Rule; no new priority, sorting system or third Rule.
8. `supportsStructuredOutput` is renamed to Todo 39; this round is strictly JSON Schema semantics and does not include field migration.

## 4. Test is ahead

First, extend the real Built-in integrity test, which causes revision 2 failure:

- The following is a list of the official languages of the Republic of Kazakhstan. 3
- Individual/Team in the order of the four Providers and Plan Image/Video;
- The 5.3 text-only, 5.3 Flash Image/Video of the normal API;
- The manufacturers have been promoting the presence of key context/max output/media attributes.
- The enabled model of each Provider forms a continuous forefront in the `builtinModelIds`;
- The candidate is disabled by default;
- Each Built-in member is explicitly enabled by the Provider's Exact Rule;
- Resolver has been updated to zero issues after accessmaterials, and the order of the registry members is consistent with the file.

Then the least modified Built-in Config to get the test through. The new modelId/Provider ID hardcode is not required to be produced.

## 5. Verify and accept

1. `pnpm --filter @pixcode/provider-node test`
2. `pnpm --filter @pixcode/provider-node typecheck`
3. `pnpm --filter @pixcode/provider test` with typecheck
4. `pnpm typecheck`
5. `pnpm lint`
6. The format check is `git diff --check`
7. Searchconfirm does not have the old remote model, modelId hardcode or second set of capability DTOs running.

This round has no UI code changes, so no new Desktop E 2 E; settings pages and selectors are projected through existing Registry read revision 3, only doing invariant regression. When submitting, only temporarily save Todo 41, proof/design documentation, Built-in Config and corresponding test, and keep workspace and other task changes.

## 6. Implementing the record

- Built-in Config has been upgraded to revision 3: 21 Provider, 131 Rule Match Rule, 179 Rule Provider-Model Exact Rule.
- Individual/Team has joined GLM-5.3; the Common Account API has been separated from the Plan visual fact.
- The Kimi K 2.7 Code, Qwen 3.8 Max/Flash, and the MiMo v 2.5 Audio static facts have been added.
- DeepSeek/Qwen's old rule no longer implies that JSON Object is strictly Schema; DeepSeek's official Responses Endpoint is promoted separately.
- All Built-in members have the only Exact enabled, and enabled members form a continuous prefix to `builtinModelIds`.
- Verify through: Provider/Provider Node routing test and typecheck, Provider Runtime test, root typecheck, root lint (only warehouse has warning) 1492 12730
