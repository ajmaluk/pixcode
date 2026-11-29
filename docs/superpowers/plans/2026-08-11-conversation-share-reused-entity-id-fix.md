# Conversation Share Reused Entity ID Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow multiple Rows in the public session projection to reuse the same persistent `entityId` to avoid publishing being misjudged as an illegal session by the client before calling prepare.

**Architecture:** Leave existing public projection mapper and reference closure boundaries intact, only correct assertion semantics: `rowId` and `toolCallId` are unique, `entityId` is a persistent entity identity reusable across Rows. The builder proceeds to deterministically map the same local `entityId` to the same public ID and validates the `triggerEntityId` reference closure via a deduplicated collection.

**Tech Stack:** TypeScript, Vitest, pnpm, Oxlint

## Global Constraints

- Write regression tests that will fail first, then modify the production code.
- No modifications to UI, RPC, HTTP API, backend payload schema or realtime delivery.
- Reasons for fixes must be left in Chinese comments in production code.
- `pnpm typecheck` and `pnpm lint` must be executed before completion.

---

### Task 1: Correct public entity identity validation

**Files:**

- Modify: `packages/services/test/conversationSharePublicProjection.test.ts`
- Modify: `packages/services/src/conversation-share/conversationSharePublicProjection.ts`

**Interfaces:**

- Consumes: `buildConversationSharePublicProjection({ rows, selectedProductTurnIds })`
- Produces: Allow multiple public Rows to share the same well-formed `entityId`, and continue to reject dangling `triggerEntityId`

- [ ] **Step 1: Write the failing regression test**

Let `turnHeader` and `userInput` use the same local entity identity in the existing fixture, and assert that both lines are mapped to the literal `share-entity-1` after the build is successful:

```ts
it("allows rows to share one persistent entity identity", () => {
  const rows = rowsWithCompletedSubagent();
  rows[1] = { ...rows[1]!, entityId: rows[0]!.entityId } as ConversationRow;

  const result = build(rows);

  expect(result.rows[0]?.entityId).toBe("share-entity-1");
  expect(result.rows[1]?.entityId).toBe("share-entity-1");
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
pnpm exec vitest run packages/services/test/conversationSharePublicProjection.test.ts
```

Expected: FAIL with `Conversation public entity identities must be unique` from `assertConversationSharePublicProjection`.

- [ ] **Step 3: Implement the minimal validation correction**

Change the validator's entity collection to `Set<string>`; after validating the format, add `entityId` to the collection and no longer call the entity uniqueness assertion. Keep the `toolCallId` uniqueness assertion and validate each `triggerEntityId` directly with the entity collection.

```ts
const entityIds = new Set<string>();

if (row.entityId) {
  if (!PUBLIC_ENTITY_ID.test(row.entityId)) {
    throwProjectionError("invalid_conversation", "Conversation public entity identity is invalid");
  }
  // entityId is a persistent entity identity. An entity can be projected into multiple Rows; only reference closures are collected here, and the uniqueness between Rows is not verified.
  entityIds.add(row.entityId);
}
```

- [ ] **Step 4: Verify focused and related tests GREEN**

Run:

```bash
pnpm exec vitest run packages/services/test/conversationSharePublicProjection.test.ts packages/services/test/conversationShareService.test.ts packages/services/test/conversationShareHttpClient.test.ts packages/services/test/conversationShareIntegrity.test.ts packages/services/test/conversationShareComposition.test.ts packages/services/test/conversationShareMockApiClient.test.ts
```

Expected: all selected test files pass.

- [ ] **Step 5: Run required repository checks**

Run:

```bash
pnpm typecheck
pnpm lint
```

Expected: both commands exit with code 0; pre-existing lint warnings may remain unchanged.

- [ ] **Step 6: Commit the fix**

```bash
git add docs/superpowers/specs/2026-08-10-conversation-share-api-integration-design.md docs/superpowers/plans/2026-08-11-conversation-share-reused-entity-id-fix.md packages/services/test/conversationSharePublicProjection.test.ts packages/services/src/conversation-share/conversationSharePublicProjection.ts
git commit -m "fix(conversation-share): allow reused entity identities"
```
