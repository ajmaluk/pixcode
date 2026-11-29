# Conversation Session Next Decision Review

Goal: Expand the conversation area cases that are still awaiting product decision-making in a fixed order, and then write back the catalog, coverage matrix and E2E after the product is confirmed.

Generate command:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --review-next-md
```

## Current status

| Indicator | Current Value |
| --- | ---: |
| Product case total | 232 |
| Covered | 126 |
| Product Decision to Be / Automation | 36 |
| Total number of protocol questions | 36 |
| Protocol question unanswered | 36 |
| Ready case | 0 |
| Blocked case | 36 |
| Next batch review | N01, N02, N03 |
| Current output scope | Next batch of reviews: N01, N02, N03 |
| Current output case | 3 |

## Usage

1. Review the case in the order of this document.
2. Write a clear product conclusion for each `Question`.
3. Return to correspondence decision worksheet,Bundle `Product Conclusion` from `To be confirmed` change it to a clear conclusion and `Status` Change to `answered`.
4. according to `write back target` update source catalog / fault catalog / coverage matrix.
5. After the product semantics are clear, write the corresponding E2E, and finally run `pnpm audit:conversation-session-coverage`.

## Review Queue

### P0-2 Model/API request failure

#### N01

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N01.1 | The final status after 401/403, setting boot, user message and queue are retained | auth error, settings entry, queue snapshot | fault N01, fault coverage N01 |

#### N02

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N02.1 | Is the missing provider/API Key blocked before sending or failed after sending? Whether the draft is retained | no network request, composer draft, settings entry | fault N02, fault coverage N02 |

#### N03

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N03.1 | 429 retry strategy, enqueue during retry, status after final failure and queue | retry count, toolbar retry, queue | fault N03, fault coverage N03 |
