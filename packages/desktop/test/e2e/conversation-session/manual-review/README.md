# Conversation Session Manual Review E2E

`manual-review/pending/` holds conversation cases whose manual product-expectation confirmation is not yet complete.

> **V4 formal gate cleanup (2026-07-11, Task 2)**: Another 32 legacy formal specs that actually call
> `prepareConversationE2E()` were moved unchanged to `pending/`, without deleting or rewriting
> business assertions. There are currently 121 conversation-session specs: 29 formal and 92 pending;
> the formal set no longer imports the old aggregate helper directly and no longer calls `prepareConversationE2E()`.
> These 32 moved specs are kept only as corpus for later migration by domain and as manual review entry points, not as current V4
> formal gate evidence.

> **v4 hard-cut downgrade marker (2026-07-05, deletion wave 1)**: All 41 gate specs from the original main directory were moved wholesale into `pending/`.
> Reason: after the v4 vertical cutover the old UI (`ChatView` / `TID_CHAT_*` testids) was deleted, so all DOM assertions in these specs became invalid;
> per the disposition in `docs/v4-refactor/11-deletion-plan.md`, the product semantics of a case remain governed by
> `docs/conversation-session-case-catalog.md` as the authority. During M4, rewrite them one by one by catalog with
> v4 testids (`TID_V4_*`, see `packages/shared/src/test-ids.ts`) and move them back to the main directory, rebuilding the coverage matrix evidence in sync.

These specs are responsible for automatically exercising user paths and leaving UI / network / log / session artifacts for manual review item by item. They are not part of the default conversation quality gate; after review is complete and deterministic assertions are added, move the corresponding spec back to `packages/desktop/test/e2e/conversation-session/`.

For the promotion process and fixture directory conventions, see `docs/testing/conversation-session-e2e-development-workflow.md`.

Default manual review criterion: unless a case explicitly states that it verifies fault / negative / error recovery, the appearance of `ChatViewErrorBanner` / `ChatErrorBanner` during the run means the positive case fails.

How to run:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop test:e2e
```

Specify a single case:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/manual-review/pending/<case>.test.ts'
```

Pending specs with an existing case-local fixture can run the contract check before promotion:

```bash
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec \
  './test/e2e/conversation-session/manual-review/pending/<case>.test.ts'
```

The `spec` field in fixture JSON always points to `./test/e2e/conversation-session/<case>.test.ts`, representing the
canonical formal target after future promotion, and does not duplicate the current pending path. Pending cases with an existing case-local fixture automatically use
replay; only cases without a fixture use live/capture. The full coverage entry point for formal and pending specs is the repository root
`pnpm test:e2e:all:coverage`; only when a real `E2E_PROVIDER_API_KEY` is configured does the entry point attach an
independent real provider smoke run; otherwise it explicitly skips that external environment item.
