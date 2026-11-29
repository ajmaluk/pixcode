# Conversation Session Goal Manual Review E2E

## Background

It's a special-time manual test. E2E. The goal is not to fix product expectations immediately into strict assertions, but to automatically run out of the Goal-related path, generate a screenshot, UI status, queue status, compact marker, tool call block and DeepSeek grab to facilitate manual review behaviour.

Such use is not a substitute for a formal return test. After manual confirmation, the stable path needs to be re-sank to normal. E2E, and add UI, protocol, log, file, web level assertion.

## How to run

Default Full Volume E2E No execution of the humanitarian review spec. Requires visible openings:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 \
E2E_PROVIDER_API_KEY=<real-provider-key> \
pnpm exec wdio run wdio.conf.ts \
  --spec ./test/e2e/conversation-session/goals/conversation-session-goal-run-cases.test.ts
```

Manual review enforces the real DeepSeek v4 flash chain, instead of playing fixure. The post-run product is:

```text
packages/desktop/.e2e-artifacts/<run-id>/manual-review/goal-run-cases/
```

Each case generates:

- `steps.ndjson`: Structured records of each step.
- `summary.md`: manual review summary.
- `*.png`\_: a cut-off of key steps.
- DeepSeek capture file: `E2E_PROVIDER_CAPTURE_PATH` Point to the net grab bag.

Capture the package agent defaults to place CA and Capture files `packages/desktop/.e2e-network-capture/`. This directory can't be put in. `.e2e-home`'Cause WDIO Every session will be emptied before it starts. `.e2e-home` To ensure that testing is isolated; If CA is deleted by reset, angent subprocesse reads `httpProxyCaCertPath` I'll report directly. `ENOENT`.

Capture mode only needs to capture the real DeepSeek request. Default `NO_PROXY` It's going around. `localhost`,`js.stripe.com`,`pixcode.uthakkan.in` and `cdn.pixcode-ai.com` avoid app startup period telemetry/CDN Requesting access. MITM The agent then produces a non-certificate warning.

## Preset Start State

Manual review case should not spend time on duplicate login and setting models. WDIO `beforeSession` Reset `.e2e-home` The following direct preset:

- `setting.json`: Write `providerFamilyDomain=zai`,`providerFamilyDomainMigrated=true` and `modelProviderFamilyModes.zai=apiKey`, avoid re-informing the welcome page.
- `credentials.json`: Write e2e dedicated position token, only for local activation of guards.
- `model-providers.json` and CLI `config.json`: Write `e2e-upstream/deepseek-v4-flash`.
- Capture `httpProxy`,`httpProxyCaCertPath`: Ensure that the real DeepSeek requests access to the catcher agent by setting a page proxy into angent subprocess.

`prepareConversationE2E()` (b) First attempt to enter the default working area directly; Back to UI only when presets are missing API Key login. DeepSeek helper also skips the settings page when the preset programr is available, and only does UI correction once if the current toolbar model is inconsistent.

## Read-only call request

Goal prompt must request angent to use a read-only tool to avoid returning only to plain text. The current human review program requests at least to try:

- `Glob`: Find project files.
- `Grep`: Search for Goal / conversation-session Relevant.
- `Read`: Read matching files.

Prompt and explicitly prohibited. `Edit`,`Write`, delete, move, install, submit, etc. The test does not write the "tool calls are fully correct" as an assertion, but records the emergence of a tool call block on UI for manual judgment.

## Run path currently overwrite

- Completed + no goal + `/goal`
- Completed + already goal + `/goal`
- Running + no goal + `/goal`
- Running + already goal + `/goal`
- goal running + stop
- interrupted held queue + `/goal`
- Goal edit, delete, and reset in helpQue
- manual compacting + `/goal`
- auto compact before queued goal
- session switch + goal

Of which the manual scene only requests to run `/compact` After-action marker / streaming / queue does not assert that compression will be successful at the manual review stage. DeepSeek + very small contact window, possibly intersect with autocompact, marker `started`,`failed` Or be taken over by auto Compact, which is handed over to manual review.

## Cannot initialise Evolution's mail component.

These prompts are deposited as artificial replicas, not into auto-validation statistics, and don't mean they already exist. WDIO The assertion. Follow-up confirmation of observation points and product expectations before deciding whether to switch to stabilization E2E.

### MR-GOAL-PROMPT-01 Long-range auto-run recovery timeline

Target: Re-emerge goal auto-run multiple rounds, UI one-time rendering of history when front desk resumes/ups `goalVerificationTimeline` It's like a lot of verifier piles of scenes.

Enter:

```text
/goal Help me write a 100,000-word paper to explain the meaning of the existence of AI. Start outputting directly without writing it to a file.
```

Manual:

1. Creates a new local desktop task.
2. Send it up. `/goal` prompt.
3. Wait till it runs to round two and three, don't stop.
4. Cut UIs when a round of output is finished and enters near verifier: cut to another desk, cut to another workspace, or close the window before reopening.
5. Wait about 60 seconds to get backstage to finish a few rounds. `turn -> verifier -> continuation`.
6. And then go back to the original task, and see if the Goal Verifier timeline shows it in turn, sequence and time.

Optional log observation:

```bash
tail -f ~/.pixcode/cli/log/pixcode-$(date +%F).jsonl | rg "target\\.continuation|target\\.completion_verification|turn\\.started|turn\\.completed"
```

Artificial observation points:

- CLI Is the layer still serial? `turn -> verifier -> continuation`, instead of multiple verifier and start.
- Whether or not to return the verifier `passed:false` And continue the next round, which is normal behavior of the current Goal logic.
- Upon the restoration of the front desk, UI whether or not to supplement the flow with historical synthetic divider batch.
- Timeline Theration in the Script is either duplicated, jump marks or unclear sequences, e.g., two identical `Iteration 6`.
- If visually it's like "All authentication is pushed together," it needs to be distinguished between runtime and true, or snapshot/live The issue of restoration at the time of consolidation.

## Attention.

- This set of examples will provide real access to DeepSeek, and upstream restriction, balance, network, certificates will affect the outcome.
- The screenshot is used only as manual evidence and not as an automatic basis for judgement.
- For example, for convenience, review will be taking the initiative to stop some long-run Goal, avoid a real model calling out of control.
