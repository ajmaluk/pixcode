# Conversation Session Decision Answer Template

Goal: Give product validation a fillable template to use. Keep the `Case` and `Question` numbers when replying. I will write back the worksheet, catalog, and coverage matrix according to the number, and then enter E2E.

Generate command:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --answer-template-md
```

## Current status

| Indicator | Current Value |
| --- | ---: |
| Product case total | 232 |
| Covered | 126 |
| Product Decision to Be / Automation | 36 |
| Current template scope | Next batch of reviews: N01, N02, N03 |
| Current template case | 3 |

## Fill in the rules

1. each `Question` You must give a clear conclusion about the product; do not continue writing `To be confirmed`.
2. If you choose a solution other than the candidate answer, write it in `Replenish` inside.
3. The conclusion must be converted into stable assertions for UI/network/runtime/file.
4. If a certain problem needs to be pruned, clearly state the reason why it “does not need to be covered”.

## Answer Template

### N01

- worksheet: `networkSse`

#### N01.1

- Confirmation required: The final status after 401/403, setting boot, user message and queue are retained
- Candidate answer/verification keyword: auth error, settings entry, queue snapshot
- Write back target: fault N01, fault coverage N01
- Product Conclusion:
- Replenish:

### N02

- worksheet: `networkSse`

#### N02.1

- Confirmation required: Is the missing provider/API Key blocked before sending or failed after sending? Whether the draft is retained
- Candidate answer/verification keyword: no network request, composer draft, settings entry
- Write back target: fault N02, fault coverage N02
- Product Conclusion:
- Replenish:

### N03

- worksheet: `networkSse`

#### N03.1

- Confirmation required: 429 retry strategy, enqueue during retry, status after final failure and queue
- Candidate answer/verification keyword: retry count, toolbar retry, queue
- Write back target: fault N03, fault coverage N03
- Product Conclusion:
- Replenish:

## Condensed format for direct reply

```text
N01:
- N01.1 = 

N02:
- N02.1 = 

N03:
- N03.1 = 

```
