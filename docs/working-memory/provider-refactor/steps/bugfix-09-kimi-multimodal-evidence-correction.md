# Bugfix 09: Kimi Multimodal Capability proof corrected

> State: Finished
>
> The date of the event is 2026-09-01

## The Problem

Built-in Config misspells the following modelcapability:

| Model            | Current value            | Current official facts                                                                      | Target value |
| ---------------- | ------------------------ | ------------------------------------------------------------------------------------------- | ------------ |
| `kimi-k3`        | Image=false, Video=false | Kimi API and K 3 release details clearly understand native vision, support images and video | true / true  |
| `kimi-k2.7-code` | Image=false, Video=false | The official FAQ of Kimi is clear support Text, Image, Video                                | true / true  |
| `k3-256k`        | Image=true, Video=true   | The Kimi Code model shows that Image only is true.                                          | true / false |

`packages/provider-node/test/pixcode-builtin-integrity.test.ts` also asserted the first two error values, which allowed the error configuration to be stable through the test.

## The root cause

The Built-in data refresh of 2026-08-28 only recorded the upper-context length of K 3 in the study abstract, without recording multimodality capability. When implemented, the data is interpreted as non-record-errored as non-supported, reducing the original positive value to `false`. This is not a problem with Resolver, Overlay or Adapter, but rather the release evidence that Config's artificial projection rule is incomplete.

## Repaired

1. First, modify the integrity test, fix the three official facts and prove the old Config failure.
2. The code is modified to conform to Model Match Rules, without adding the Provider/Model specification code.
3. Built-in revision is added to ensure that the Config Source running can observe the fact of the new release.
4. Adding a capability downgrade access to Built-in maintenance design: the absence of data cannot override the validity of a previously released capability.
5. Record the revised and current official source in the release evidence report.

## The impact

```text
Built-in Model Match Rules
            |
            v
Effective Model Config
            |
            v
Provider Registry / Active Model.properties
        |                    |
        v                    v
Settings page and model selector       Runtime inputcheck / Adapter Codeing
```

- No new capability DTO, no model ID in Runtime to infer capability.
- Active Model continue freeze; new Model create after config refresh using new facts.
- Desktop continuous, Web remote replayable, Session Selection and queuesemantics are the same.
- Video is still subject to the actual coding capability of `input_format.support_video` and the Adapter simultaneously.

## Verify

- The real built-in configuration is K 3, K 2.7 Code, K 3 - 256 K.
- `@pixcode/provider-node` is a directed monometry and typecheck.
- The root of `pnpm typecheck`, `pnpm lint`.
- The following is a list of the most common types of data processing tools: `git diff --check`
