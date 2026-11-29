# Share Management Page (web-share-manage)

Management page for the Web share site at `/share/manage` and `/cn/share/manage`: lists the signed-in user's shares and supports revoking, restoring, deleting, and updating expiration and access scope. See `docs/conversation-share-v1.md` ("Share expiration and share management") for the spec and Section 17 of the pixcode-server design doc for the server contract.

Invariants:

- List items, pagination cursor, row state, and confirmation dialogs are owned solely by `ConversationShareManageLoader`; server responses are the single source of truth—no optimistic updates and no client-side expiration inference.
- The sole source of TTL options is `[min_ttl_ms, max_ttl_ms]` from server capabilities, following the same rules as the publisher (`conversationShareTtlChoices`); hide the TTL section when undeclared or when loading capabilities fails.
- Operations on the same row are serialized: disable all controls on that row while in flight; other rows remain unaffected.
- `3211`/`3212` indicate the share is no longer manageable and remove it from the list; `401` clears login state and returns to the login page.
- Initial-load responses write to state only if the token upon return still matches the token at request time; once any request receives `401` and clears login state, any late initial-load responses are discarded.
- Expanding visibility scope (Only me -> Anyone with link), revoking, and deleting all require a confirmation dialog.
- Login card, error card, and theme toggle reuse `share/ConversationShareLandingPage`; error classification reuses `classifyConversationShareError` from `@pixcode/shared`.
- Development mocks are dynamically loaded only via `mockConversationShareManageClient.ts` and do not enter static dependencies of the production bundle.
