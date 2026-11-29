# V4 Chat Layout Parity

## Background

The v4 session has restored the old coposer look, but the message list and the parent layout of the coposer is still closed z-code-2 Inconsistencies. z-code-2 dialogue area to place the message content and bottom input area in the same scroll container: The scrollbar can roll to the bottom of the containing input box, with the message main column and the message owner using the same maximum width.

Current v4 `ConversationTimeline` I've got my own rolling container. `ConversationComposer` Yes. `SessionPane` Brother node. The result is that the scrollbar only covers timeline, composer does not belong to the same scrolling context; At the same time, the row rendering does not have a single maximum width of the main content, and the text and tool output under the wide screen will spread more widely than the old version.

## Objective

- Under the session mode, the V4 message section and the composer use the same vertical class report.
- Keep command within this view `sticky bottom-0`, the bottom of the input box is also within reach when you scroll to the bottom.
- Bottom of Composer `16px` Retain by timeline root container `padding-bottom` (a) Attendment, outside the scrolling eye; Dock inner layer does not leave a bottom padding. The news is no longer hidden and cannot be rolled to the bottom. Sessions follow the background of the existing input box; Draft-state card with contact header still used `bg-surface`.
- Message content, empty message tips, back to bottom buttons and copying `conversationLayout` (b) A unified main layout; \_Other Organiser `conversation < 864px` Use of time `w-full`,`864px <= conversation < 1280px` Use of time `calc(100% - 96px)`,`max-w-4xl`♪ I'll get you ♪ `1280px` Use after `calc(100% - 384px)`,`max-w-6xl`; Draft used `max-w-2xl`. Message Wheeled `px-4 @md/conversation:px-6` Respond to conversation packagings, tabler dock horizontally as `px-2`, the bottom white is provided by the outer layer timeline.
- Keep v4 virtual scrolls, row altimeter caches, bottom following `loadOlder` Semantics.
- Do not change the layout of the draft medium, or the remote control data link.

## Layout links

```text
SessionPane
  ConversationHeader
  body region
    ConversationStatusPanel
    shared scroll viewport
      virtual timeline content
        centered row column: conversationLayout
        unmasked virtual history + running live tail
      sticky bottom composer dock
        centered composer column: conversationLayout
    fixed bottom padding: 16px outside scroll viewport
  QueuePanel
  runtime/dialog controllers
```

## Achieving constraints

- `ConversationTimeline` Continue with virtual list and rolling anchor logic, but add `bottomDock` Plug, pour the coposer into the end of the timeline scroll report.
- (b) The normal session leaves the existing bottom white from the cock inner layer to the timeline root container; No background subnode is added, no input box height is measured to locate the white. Markdown table floats the scrollbar still according to the actual geometry of the input area.
- Neither the traditional history, nor the running live tail nor the header slot; Fast scrolling of the upper and lower boundary is circumcised by a fixed overflow viewer, and does not compensate for boundary positions by applying the scroll return. Bottom outer layer Padding not applied to centered drafts, floating windows or none bottomDock is the read-only time line.
- `SessionPane` Session status no longer rendering outside of timeline The draft state is still being rendered by center containers.
- `ConversationTimeline` # The roll is still the only room #`useVirtualizer.getScrollElement` No change, avoid multiple pane scrolling strings.
- The top of the row's surface is still in absolute position. `w-full`, and add a centered content column to avoid changing the height of the virtualizer.
- `ConversationComposer` The session state removes its own horizontal padding and the width is controlled by the outer dock; The drafting state and the context header remain unchanged.

## Receiving and Inspection

- SSR The structure test can see a session-state coposer being rendered within the timeline scroll view and with a shared dock identifier.
- SSR Structure tests can see the same group of timeline row content columns and bottom dock `conversationLayout` Layout class.
- `pnpm vitest run packages/ui/test/v4SessionPaneLayoutParity.test.ts` Pass.
- `pnpm typecheck` and `pnpm lint` By means of a statement, if the environment does not provide for a irrelevant failure, the statement must be listed.
