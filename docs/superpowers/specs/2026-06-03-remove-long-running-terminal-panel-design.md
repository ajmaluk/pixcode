# Remove the running terminal panel design

Date: 2026-06-03 state: implemented; This is a historical design record.

> Current V4 Session UI Removed Old `ChatView`,`ChatViewSupplementPanels` and `LongRunningToolCallPanel` Component. The following file name and call chain only describes the deletion scheme at that time and cannot serve as the basis for the current UI structure; See you at the current session entrance. `packages/ui/src/v4/SessionPane.tsx`.

## Background

pixcode app has a set of logics at the moment: when bash/shell A " running N terminals " panel is displayed in the chat support panel area when the tool calls running time above the threshold (30 seconds)`LongRunningToolCallPanel`) lists the shell commands that are running for a long time and provides the "compulsory end of task" button. Shows the full-based tool-based `startedAt` The difference between the current time and the current time.

Demand: Delete this "run terminal" panel based on tool time.

## Scope

** Delete only the terminal panel itself. ** The logic of keeping the 30-second threshold "thinking shimmer inhibition" next to it was completely unchanged in thinking about animation.

Subsequent changes: from 2026-06-16, the ChatLoating tool overwhelms the logic of the 30-second threshold no longer being repeated and replaced by `hasCurrentTurnForegroundActiveToolCalls()` Only current wheel activity forward; The next round of news arrives with a new wheel taking over the loading over.

### Key distinctions

`packages/ui/src/lib/longRunningToolCalls.ts` The three functions are divided into two functions:

- `collectLongRunningToolCalls()` Driver** Terminal Panel** (delete target)
- `hasActiveToolCalls()` / `hasCurrentTurnForegroundActiveToolCalls()` Drive **thinking shimmer inhibition+ panelNow Clock** (retention)

`panelNow` Clock Link (Clock Link)`hasActiveToolCalls` → `hasRunningToolCalls` → `useChatViewEffects` Every second of the mile. `setPanelNow` It must be retained. This time only pick the panel and don't move the clock.

## List of changes

### 1. Delete the entire document

- `packages/ui/src/LongRunningToolCallPanel.tsx`

### 2. `packages/ui/src/ChatView/ChatViewSupplementPanels.tsx`

- Delete `LongRunningToolCallPanel` import
- Delete `isTaskRunning ? <LongRunningToolCallPanel … /> : null` Rendering blocks and their top corresponding comments
- Clean up so it becomes unused props: `displayedMessages`,`closeTask`
- `taskId` ♪ Still being `QueuedPromptList` Use of conditions, reservations

### 3. `packages/ui/src/ChatView.tsx`(conversion, approximately 653 lines)

- Go away and pass it. `ChatViewSupplementPanels` It's... `displayedMessages`,`closeTask` Two prop
- `hasActiveToolCalls` / `hasRunningToolCalls` / `panelNow` The chain remains unchanged (shimmer still required)

### 4. `packages/ui/src/ChatView/useChatViewDisplayFlags.ts`

- Delete `collectLongRunningToolCalls` Import with `hasVisibleLongRunningPanel` memo
- `shouldShowSupplementPanels` was replaced by `planLength > 0 || queuedPromptsLength > 0`
- Remove From Return Object `hasVisibleLongRunningPanel`(source code no longer available)
- Retain ChatLoating Tool Blocker Report and its usage (subsequently replaced by `hasCurrentTurnForegroundActiveToolCalls`)

### 5. `packages/ui/src/lib/longRunningToolCalls.ts`

- Delete `collectLongRunningToolCalls` Function and `LongRunningToolCall` interface
- Reservations `hasActiveToolCalls`, ChatLoading tool blocker,`LONG_RUNNING_TOOL_CALL_THRESHOLD_MS`
- Document name unchanged (renamed multiple import, low value)

### 6. `packages/shared/src/test-ids.ts`

- Delete `TID_CHAT_LONG_RUNNING_PANEL`,`TID_CHAT_LONG_RUNNING_STOP_BUTTON`

### 7. i18n

en-US.ts / zh-CN.ts Delete 5 Panels for Key:

- `chat.longRunning.title`
- `chat.longRunning.description`
- `chat.longRunning.stop`
- `chat.longRunning.elapsedSeconds`
- `chat.longRunning.elapsedMinutesSeconds`

** Retention** `chat.longRunning.collapse` / `chat.longRunning.expand` —— `TodoPanel.tsx:144` Re-use these two keys.

### 8. Testing

- `packages/ui/test/chatViewSupplementPanels.test.ts`: Both examples are panel-based assertions, with no independent detectable behaviour after the panel has been removed
- `packages/ui/test/longRunningToolCalls.test.ts` Delete `collectLongRunningToolCalls` Relevant examples, reservations `hasActiveToolCalls` / ChatLoating Tool Blocker

## Authentication

- Run ui pack typecheck, confirm non-suspension references (particularly) `hasVisibleLongRunningPanel`♪ Deleted props, deleted ♪ test-id)
- Run the rest. `longRunningToolCalls.test.ts`, confirm the shimmer auxiliary function is passed by example
- Manual: Thinking about shimmer animation, Todo panel, lined up alerting behaviour is unchanged; Long rash Do not pop up terminal panel

## Attention.

- Do not delete the debug log added by the user
- `chatLoadingDebug` No corresponding file in source code (dist residue only) without change
- Shared task tree with simultaneous writers: submit only the files involved on a pathspec when submitted
