# Subagents Settings Command Style UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adjust the subagents management UI in the Settings panel to have the same layout, density and interaction style as the commands settings page.

**Architecture:** Only adjusts the subagents settings presentation layer of `packages/ui` without changing the runtime, service schema or subagent loading semantics. The list page reuses the section/header/search/grouped-list structure of commands; the form page reuses the back-to-list/form-card structure of commands while retaining the subagent-specific model, color, tools checkbox, and system prompt fields.

**Tech Stack:** React, TypeScript, Tailwind semantic tokens, existing Button/Input/Select/Switch/Textarea primitives, Vitest SSR UI tests.

## Global Constraints

- Adhere to the root directory `DESIGN.md` and use semantic tokens and existing UI primitives.
- Only align subagents settings UI; do not change CLI runtime, profile parsing, mention provider or session effective timing.
- P0 still only supports user/global subagent creation and editing; built-in agent only read-only display.
- Keep tool multi-selection checkbox and do not fall back to free-form textarea.
- Keep i18n copy in sync and don't hardcode user-visible strings.
- No automatic submission; commit only after explicit permission from the user.

---

### Task 1: Align Subagents list page to Commands section style

**Files:**

- Modify: `packages/ui/src/settings/SubagentsSection.tsx`
- Modify: `packages/ui/test/subagentsSection.test.ts`

**Interfaces:**

- Consumes: `AgentSummary`, `AgentsCapability`, `ISubagentsService`
- Produces: commands-style subagent settings section with grouped dense list rows

- [x] Change the outer layer of the list page from the full-page `bg-card` large container to the `space-y-4` section.
- [x] The top is changed to description on the left and icon ghost actions on the right: add, open user directory, refresh.
- [x] The search box uses the same commands `Input size="lg" h-9 rounded-xl`; retain status filter select.
- [x] Divided into two groups according to source: user and built-in, using `SettingsResourceGroupHeader` and `rounded-xl border bg-card + divide-y`.
- [x] Change `AgentListRow` to dense row: identity/description/path on the left, badge in the middle showing scope/model/tools, switch/edit/delete actions on the right.
- [x] built-in/readonly agent does not display edit and delete; user agent retains switch, edit, and delete.
- [x] Updated test assertions: hide new/open directories when not writable, list displayed in groups, tool checkbox still exists.

### Task 2: Align Subagent form page to CommandForm style

**Files:**

- Modify: `packages/ui/src/settings/SubagentsSection.tsx`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/test/subagentsSection.test.ts`

**Interfaces:**

- Consumes: `SubAgentConfig`
- Produces: command-style subagent create/edit form

- [x] The form page uses the same commands as `Back to list` link button, title, and description.
- [x] The form body is changed to a compact form card of `rounded-xl border bg-card p-4`.
- [x] Reserve name, description, model, color, tools checkbox, system prompt fields.
- [x] Place the delete action on the left side of the form footer; put the save/cancel button on the right side, maintaining the action hierarchy.
- [x] Complete `settings.subagents.addDescription` and `settings.subagents.editDescription` i18n.

### Task 3: Verification

**Files:**

- Test: `packages/ui/test/subagentsSection.test.ts`

- [x] Run `pnpm vitest run packages/ui/test/subagentsSection.test.ts`.
- [x] If there are type or lint risks, run relevant package-level checks.
