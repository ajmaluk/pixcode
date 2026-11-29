# SelectedKey Migration E2E Network Isolation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let I32~I34 use local fake credentials fixture without active OAuth to avoid App reload requesting the real Z.AI network.

**Architecture:** Use pure functions to select credentials based on the current worker spec: selectedKey migration only retains legacy fake `auth_token`, other specs continue to merge default restored OAuth credentials. WDIO maintains the existing priority of readiness/recovery special fixtures.

**Tech Stack:** TypeScript, Vitest, WebdriverIO, Electron E2E.

## Global Constraints

- Keep the real App reload and local `setting.json` migration of I32~I34.
- Do not modify product OAuth/provider network logic.
- Do not change the default OAuth fixture for other E2E workers.
- Use `rtk` for shell commands and `apply_patch` for editing.

---

### Task 1: Define credentials fixture selection using TDD

**Files:**

- Create: `packages/desktop/test/e2e/helpers/e2e-startup-credentials.ts`
- Create: `packages/desktop/test/e2eStartupCredentials.test.ts`

**Interfaces:**

- Consumes: `workerSpecsContain(specs: string[], marker: string): boolean`
- Produces: `createE2EStartupCredentialSeed(params): Record<string, string>`

- [ ] Added single test: the target spec must get `{ auth_token: "fake-auth-token" }`, and the ordinary spec must retain the restored OAuth field.
- [ ] Run `rtk pnpm exec vitest run packages/desktop/test/e2eStartupCredentials.test.ts` to confirm that the helper is not present causing RED.
- [ ] Implementation: Only legacy seed is returned when `conversation-session-model-provider-selected-key-migration.test.ts` is hit, otherwise the merged result of legacy seed and restored OAuth seed is returned.
- [ ] Rerun focused test to confirm that 2 tests pass.

Implement signature:

```ts
export function createE2EStartupCredentialSeed(params: {
  specs?: string[];
  legacyAuthToken: string;
  restoredOAuthCredentials: Record<string, string>;
}): Record<string, string>;
```

### Task 2: WDIO access and verify the real E2E

**Files:**

- Modify: `packages/desktop/wdio.conf.ts`
- Verify: `packages/desktop/test/e2e/conversation-session/conversation-session-model-provider-selected-key-migration.test.ts`

**Interfaces:**

- Consumes: `createE2EStartupCredentialSeed`
- Produces: `credentials.json` of I32～I34 worker does not contain OAuth active provider/access token/user info/JWT

- [ ] Call pure functions in the default credential branch of WDIO; the priorities of readiness `{}` and corrupt recovery fixture remain unchanged.
- [ ] Run focused Vitest with `@pixcode/desktop typecheck:e2e`.
- [ ] Run the entire spec from I32 to I34, requiring 3/3 to pass.
- [ ] Search the run log for `model-provider.refreshCodingPlanApiKey`, `billing/balance`, `api/biz/customer/getCustomerInfo`, and there is no match.
- [ ] Run `rtk pnpm typecheck`, `rtk pnpm lint`, `rtk git diff --check`.
- [ ] Commit `fix(desktop-e2e): isolate selected-key migration from network`.
