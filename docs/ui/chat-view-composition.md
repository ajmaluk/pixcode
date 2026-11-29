# Chat View Composition

> **History status**: This record shows V4 before migration `ChatView` , relevant components and hooks have been deleted. The current page layout entrance is: `packages/ui/src/v4/SessionPane.tsx`,`V4ChatPane.tsx`, `ConversationTimeline.tsx` and `ConversationComposer.tsx`; The following is not a current norm of achievement.

## Objective

`ChatView` and `ChatViewConversation` Splits by field boundary, reduces the complexity of single files and allows the bottom input area, the message rolling area, the historical patch and the rolling status machine to evolve independently.

## Layers of duties

- `ChatView` is the page layout layer: collection hooks/state, determines the display branch of Summary, emtty, conversion and company, and has a message section `scrollRef` and `contentRef` It's... DOM Structure.
- `useChatViewGoalVerificationSummaries` Accept the checksum of the summary cache runtime/message Summary merged, avoided `ChatView` The summary is maintained directly to re-detail.
- `useChatViewSummaryPanelRoom` ResizeObserver and the available width judgement for the distribution of Summary Panel inline. `ChatView` Consumption only `hasInlineRoom`.
- Auto-restoration and retest process for official version of the security check is performed by independent Hook, maintained provider/workspace Reliance on injection to avoid mixing restoration side effects in the page rendering branch.
- `useChatViewStartPlanQuotaBanner` Consisting, Start. Plan Scale/spreaded wrong take-over, Dismiss key, submission of blockage and automatic updating.
- `useChatViewRestoredHistoryPreviewCutoff` Preview card disabled time during historical recovery to avoid the recovery of messages from an anecdotal interference with the front screen.
- `ChatBottomDock` It's the bottom docking area of the chat: responsible. `chat-composer-region`, sticky bottom layout, error/scale/queuing tips, privileges and question-and-answer windows, and `ChatViewComposer` The assembly.
- `ChatViewConversation` Message content area: responsible for history loader, information turn group, search for highlight and fork anchors, no rendering `overflow-y-auto` Packagings, not holding bottom dock slot.
- V4 Conversion Main Rolling Packaging only carries vertical scrolling and must be used simultaneously `overflow-x-hidden overflow-y-auto`; The width of the table, code block, etc. is provided by the respective internal scroll container, which does not leak to the entire session.
- `ChatConversationContent` Following the turn group rendering, history loader and remote-control generation position, do not hold a rolling state.
- `useChatConversationScroll` Follow-up bottom-lock, scroll memory, scroll-to-bottom Button, ResizeObserver and positioning rolling boundary.
- `useChatConversationHistory` Follow-up to top sentinel, historical and by-charges scrollTop Back up.

## Boundary rules

- `ChatView` Render `scrollRef -> contentRef -> ChatViewConversation + ChatBottomDock`, roller and inner packagings DOM Don't sink to conversation.
- `contentRef` Use `flex min-h-full flex-col`, conversion outer layer used `flex-1`; When there is no scrollbar by flex left space `ChatBottomDock` Push to the bottom, with the scroll bars naturally high and continue to use sticky.
- `chat-composer-region` ♪ Hold on ♪ `contentRef` Inside, and use `sticky bottom-0` Snuff at the bottom of the rolling container.
- `SessionPane` Show Goal, Todo, Git, Activity status capsules above the input box, layout by name `conversation` Container bound. The capsules and floats do not allow for horizontal deviations of information columns, re-entry points or input areas; Not provided anymore `auto / panel / mini` Mode.
- Main column width by `conversationLayout.ts` Uniform definition: used for bound sessions `w-full max-w-6xl` Fill in the available width and be bound by the uniform ceiling and remain in the middle; New Draft used `max-w-2xl`. Status Bar Details [Status capsule specification](chat-summary-panel.md) Yes.
- Normal session maintain `px-2`; Bottom `16px` Retain by timeline root container `pb-4` Provide, outside the scrolling view. dock itself does not keep the bottom padding, and the input box is still in the same scroll viewer `sticky bottom-0`, the scrollbar extends to the bottom of the input box. The high-level evasiveness of the draft layout and the input area of the float window remains the same.
- Default for every round of messages `px-4`; Name `conversation` Container reaches `md` Passed `@md/conversation:px-6` Increase horizontal margins, no more reverses `@max-md` Or view `max-md`.
- The message layer does not use mask or creep and does not add a background mask to the bottom; The scrolling view mouth is cut with the original overflow, and the bottom white is not part of the scrollable area. Messages can pass from both sides of the input box and from the outside of the rounded corner, but cannot appear between the bottom of the input frame and the bottom of the panel. Removes the masked scroll style for writing, exclusive ResizeObserver and associated altimeter pause/restoration logic; Virtual lists, bottom-sucking, historical positioning and rolling memories continue to be used by owners.
- Scroll Bottom button as `ChatBottomDock` internal slot rendering, click behavior by `ChatView` Holds a rolling status machine to provide.
- Remotely controlled links affect only rendering and historical retort strategies and do not spread replayable semantics into desktop consinouous rolling main links.

## Move Order

1. Expulsion `ChatBottomDock` Quantified first. `ChatView` Bottom docking area. JSX.
2. Drawout Composer banner/dialog sub-component, further compression region props.
3. Expulsion `ChatConversationContent`, separate turn group rendering from the scrolling status machine.
4. Expulsion `useChatConversationHistory`, to maintain the historical by-products and to-dos after the by-products of the by-product.
5. Expulsion `useChatConversationScroll` Final migration bottom-lock And scroll memory.
6. Expulsion `ChatView` Synopsis derived, summary panel inline wide listening, security verification automatic restoration of side effects, stat Plan quota banner status and history restoration preview cutoff to keep the main component only the page wringing.
