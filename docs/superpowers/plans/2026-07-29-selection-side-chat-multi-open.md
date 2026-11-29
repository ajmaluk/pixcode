# Auxiliary Conversation Multi-Open Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supports multiple auxiliary conversations in the same parent session, and appends the main timeline word reference to the currently activated auxiliary conversation; creates a new one when the auxiliary conversation is not currently activated.

**Architecture:** CLI's `createSelectionSideSession` already allows the creation of multiple children. This time only the renderer is adjusted. Side Pane tab uniquely identifies the instance with `childSessionId`; the runtime only manages the concurrent deduplication and child blocked state of "explicit new creation"; the current target is parsed from Side Pane's `activeTabId` and then transparently passed to the main `SessionPane`.

**Tech Stack:** React 19, TypeScript, Zustand/renderer registry, Vitest, WebdriverIO Electron E2E.

## Global Constraints

- Update `docs/ui/conversation-selection-side-chat.md`, case catalog and coverage matrix first, and then modify the code.
- Workspace isolation uses `workspaceIdentity?.trim() || workspacePath`; file and command paths continue to use `workspacePath`.
- Desktop Electron shares semantics with desktop Web; mobile `/remote` does not add new entries and does not change the replayable recovery link.
- Internationalization of UI copywriting; multi-tab titles use the existing "auxiliary dialogue" copywriting plus stable serial numbers.
- When closing a single/other/all tab, only the corresponding child runtime will be closed.
- Execute focused tests, coverage audit, `pnpm typecheck` and `pnpm lint` before completion.

---

### Task 1: Freeze product semantics in specs

**Files:**

- Modify: `docs/ui/conversation-selection-side-chat.md`
- Modify: `docs/conversation-session-case-catalog.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`

**Interfaces:**

- Produces: SSC25 (multi-open), SSC26 (currently activated route), SSC27 (newly created when there is no activated target) acceptance definition.

- [ ] **Step 1:** Change single parent→child binding to parent→children tab registry.
- [ ] **Step 2:** Record the fixed entry every time it is created, the word delimiter gives priority to the currently activated auxiliary tab, and the new one is created when it is not activated.
- [ ] **Step 3:** Update E2E pruning and overlay status.

### Task 2: Add failing registry and tab tests

**Files:**

- Modify: `packages/ui/test/selectionSideChatRuntime.test.ts`
- Modify: `packages/ui/test/workspaceSidePane.test.ts`

**Interfaces:**

- Consumes: `buildSelectionSideChatKey(workspaceKey, parentSessionId)` as opener scope.
- Produces: Concurrent creation contract of `createSelectionSideChatInstance()`, child unique tab id, serial number title, active tab resolver contract.

- [ ] **Step 1:** Added a failed test that produces two children when the same parent is explicitly created twice.
- [ ] **Step 2:** Added a failed test that only creates one concurrent call of the same creation gesture.
- [ ] **Step 3:** Add two new child generate two tab, titled `Assisted dialogue 1/2` failed test.
- [ ] **Step 4:** Add a new failed test that returns the target when the active tab is an auxiliary dialogue, otherwise it returns null.
- [ ] **Step 5:** Run focused Vitest to confirm that the new assertion fails on the old implementation.

### Task 3: Implement multi-instance renderer state

**Files:**

- Modify: `packages/ui/src/lib/selectionSideChatRuntime.ts`
- Modify: `packages/ui/src/lib/workspaceSidePane.ts`
- Modify: `packages/ui/src/app-shell/SidePaneTabTrigger.tsx`
- Modify: `packages/ui/src/app-shell/sidePaneTabPresentation.ts`

**Interfaces:**

- Produces: child-scoped blocked lookup; tab `title`; `getActiveSelectionSideChatTab(state, workspaceKey, parentSessionId)`.
- Produces: selection tab id `selection-side-chat:<workspace>:<parent>:<child>`.

- [ ] **Step 1:** Separate pending creation from child blocked state, explicit launcher can create new child for each completion gesture.
- [ ] **Step 2:** The tab id is included in `childSessionId` and no longer overwrites existing tabs with the same parent.
- [ ] **Step 3:** Assign the smallest available title sequence number based on the used sequence number of the existing tab with the same parent.
- [ ] **Step 4:** tab displays and searches instance titles.
- [ ] **Step 5:** Run focused tests until they pass.

### Task 4: Route selection to the active auxiliary tab

**Files:**

- Modify: `packages/ui/src/v4/SessionPane.tsx`
- Modify: `packages/ui/src/v4/V4WorkspaceChatArea.tsx`
- Modify: `packages/ui/src/v4/WorkbenchPane.tsx`
- Modify: `packages/ui/src/app-shell/WorkspaceShellLayout.tsx`
- Modify: `packages/ui/src/hooks/useAppPanels.ts`
- Modify: `packages/ui/src/app-shell/SelectionSideChatPane.tsx`

**Interfaces:**

- Consumes: active selection tab's `childSessionId`.
- Produces: `activeSelectionSideChatSessionId?: string | null` down to the focused main `SessionPane`.
- Produces: opener request mode `"new"` for fixed launcher and `"selection"` for selection tooltip.

- [ ] **Step 1:** Parse the active selection tab of the current parent session from `sidePaneState.activeTabId`.
- [ ] **Step 2:** Send the child id to the main `SessionPane` along the shell props without writing the global business status.
- [ ] **Step 3:** Word delineation action verifies that active child exists and then appends a reference and activates it; creates a new child when it does not exist or sessionNotFound.
- [ ] **Step 4:** Fixed launcher always triggering new creation and ignoring repeated gestures during pending.
- [ ] **Step 5:** Press `childSessionId` when closing to clear blocked/reference/runtime without affecting sibling tabs.

### Task 5: Expand E2E coverage

**Files:**

- Modify: `packages/desktop/test/e2e/conversation-session/branching/conversation-session-selection-side-chat.test.ts`

**Interfaces:**

- Produces: SSC25/26/27 desktop-continuous manual-review evidence.

- [ ] **Step 1:** Create two auxiliary tabs continuously through fixed entrances, and assert that the childSessionId is different.
- [ ] **Step 2:** After activating the first tab, draw words in the main timeline, and assert that the reference only enters the first composer.
- [ ] **Step 3:** Activate the non-auxiliary tab and then stroke the word, and assert to create the third auxiliary child.
- [ ] **Step 4:** Close one of the tabs and assert that the remaining child drafts and references remain.

### Task 6: Verify all boundaries

**Files:**

- Verify only.

- [ ] **Step 1:** Run selection runtime/workspace side pane focused Vitest.
- [ ] **Step 2:** Run conversation selection and related component tests.
- [ ] **Step 3:** Run `pnpm audit:conversation-session-coverage`.
- [ ] **Step 4:** Run `pnpm typecheck`.
- [ ] **Step 5:** Run `pnpm lint`.
- [ ] **Step 6:** Execute SSC25/26/27 interactive check in the desktop development environment; if the current Node/Electron environment is blocked, clearly record the unverified items.
