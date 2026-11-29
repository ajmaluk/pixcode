# 11 directly repaired E2E Failed to repair design

## Scope

This time, it's only being repaired. `summary.json` 11 faileds identified for direct handling:

- I35～I39, I42 6 Turbo projecter case: complete WDIO Coding Plan mock's spec recognition.
- I25, I29 DeepSeek case: case-local Replay also overwrites openAI of seen projecter `/chat/completions` Anthropic with reset window that may be restored first `/messages`; Case Authentication Only provider/model, does not include the transfer protocol contest in semantics.
- `conversation-session-v4-refresh-permission`: no longer rely on a product-designed hidden exact rule text, and locates " always allowed" by a stable permission option semantic.
- `conversation-session-v4-queue` Que conflict toast asserted that the product was also supported in Chinese and English.
- `conversation-session-v4-load-older`: Record the real visible turn anchor at trigger patch, press after prepend DOM Geometric corrections; Keep the existing overall height difference as none DOM Fallback at anchor.

I27, I28 Not within the scope of the present meeting; Even if shared restorations change their results, they are not declared to have been repaired.

## Gene and the border.

### Provider Starts a contract with replay

After the split of Turbo spec, `shouldUseCodingPlanTeamMock` Still only recognize old specs, resulting in no program registry available Plan. DeepSeek Start programr used `anthropic-messages`, but two old fixtures still match `/chat/completions` and return OpenAI SSE.

```text
formal spec -> WDIO spec gate -> Coding Plan mock -> provider registry -> toolbar/session
                                  ^
                                  | Missing two split Turbo specs

startup DeepSeek(apiFormat=anthropic-messages) -> POST /anthropic/v1/messages
seeded DeepSeek(apiFormat=openai-compatible)   -> POST /chat/completions
case-local fixture -> Two stable response contracts
```

Repairs only updated E2E Infrastructure and fixure, do not change the logic of provider products.

### Permission option positioning

Exact rule not displayed according to the established product design, therefore E2E Helper can't use it anymore `data-permission-rule-scopes` Inference allow-always.`PermissionDialog` Dissplay kind, press `allowAlways` Select. Refresh case continues to demonstrate the restoration of the rule through the "Bullet Window Recovery, Approval Success, Repeat Exact Command No More Asking" and continues to say hidden text.

### Queue Draft Conflict Hint

```text
workspace locale=zh-CN -> Product display Chinese toast
                           |
Old E2E only matches English ----------+-> false positive toast is missing
```

Runtime log confirms that the product has correctly prevented withdrawal and displayed Chinese toast; The failure came from the test of succession to workspace locale and still only matches English. The claim is changed to accept the same i18nkey in Chinese and English and does not modify the behaviour of Que admission, desktop continuous or Web replayable.

### Load anchor

```text
User near top
  -> Record the first visible turnId + viewport offset
  -> onLoadOlder
  -> prepend commit
  -> Same turn new offset - old offset
  -> scrollTop += delta (before drawing)
```

Old logic is only comparing. `virtualizer.getTotalSize()`; The new estimated height for prepend is 0 for delta and the next test window for " Small first line " has been lost. Real. DOM The anchor has priority with a virtualized window with a total height difference of fallback compatible anchors.

## Authentication

- The second-scale single-scale check over the Turbo spec Gate, permission options kind and prepend anchor margin.
- Two. model-provider Spec runs fixure check.
- Operation affected UI/desktop Targeted testing.
- Final Execute Root Directory `pnpm typecheck`,`pnpm lint`.
