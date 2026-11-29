# Only a copy of this request will be replaced by a signature repair, and the subsequent request may fail once in a while

Status: done

## phenomena

Anthropic Messages' request was rejected because of thinking HTTP 400,`not created in this conversation` / `bound to a different conversation` / Invalid signature) when the signature is removed and reissued. The original spec provided that this restoration would only serve a copy of this request, without changing MessageHistory and during messages.[anthropic-reasoning-history-replay.md](../../../apps/pixcode-cli/docs/design/v2/model/anthropic-reasoning-history-replay.md)「Signature rejection」).

History is thinking that the blocks are the same, and every request will be taken with them:

```text
Request N → 400 (thinking block rejected) → local copy removed reasoning → resend successfully
Request N+1 → 400 (history unchanged, same rejected) → removed again → resent successfully
...
```

Consequences: one additional request for failure and one zero-delayed retest per round; Models don't see the old thinking.

## Confirmed

- Established trigger condition (Anthropic official document "Preserved thinking"): 5.1 and subsequent Anthropic models only `system`,`tools` And all the messages before it are unchanged accept replaying the thinkers. Client writes its own summaries and keeps the last rounds as they are (auto/reactive The thinking in the reservation paragraph is definitely invalid when the reservation paragraph is not valid. 2026-08-31 and later created account returns 400 by default, and earlier account is by default released.
- The document also states that the removed pieces cannot be returned; And when it's put back, what it doesn't generate during the period will also expire. Therefore, when only a copy of this request is changed, the next request will necessarily be 400 more.
- Retain the fixation mode: delete all signatures in this request and reissue them. The third-party compatibility endpoint does not necessarily return to the wrong block, and the removal of only one piece is not common.
- Selection: After successful restoration, write in the output message of this request `signedReasoningReset`(live entry and `AssistantMessageInfo.metadata`); The subsequent request was to remove all signatures prior to the last mark, consistent with the restoration of the prefix by bytes. See "Keeping moved forward out".

## Comments
