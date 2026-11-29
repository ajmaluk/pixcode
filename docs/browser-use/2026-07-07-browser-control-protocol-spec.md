# Browser command contract + BrowserControlPort + protocol method spec (T3)

> Status: implemented.
> Parent: `2026-07-07-browser-use-cdp-node-repl-spec.md`.
> Scope: define the `BrowserCommand` contract shared across agent/protocol/main from one source, the agent-side `BrowserControlPort`, and the PixCode Protocol `interaction/browserExecute` method. Pure contract layer, no implementation (broker/bridge/CDP are in T4/T5).

## 1. Key fact: @pixcode/shared is the single source

`apps/pixcode-cli` lives in the **root pnpm-workspace**, and the agent bootstrap's `@pixcode/shared` resolves to the **root `packages/shared`** (the same package as the app). So `BrowserCommand` and the protocol method are defined once in `packages/shared` and shared by agent and app, with no contract drift by construction.

## 2. BrowserCommand contract (migrated and reused)

- Location: `packages/shared/src/browser-use/commands.ts` (migrate the `browserCommandSchema` discriminated union from the old branch `feat/in-app-browser-use`).
- P0 core subset: `navigate/back/forward/reload/snapshot/click/type/screenshot/getState` (the old fill/press/scroll/waitFor/capabilities are migrated and kept as well; P0 implements only the core subset in main, and the executor returns unsupported for the rest).
- Also migrate `snapshot.ts` (the `BrowserSnapshot`/element ref structures, for CDP AX tree output) and the result type `BrowserCommandResult`.
- `packages/shared/src/index.ts` exports `browser-use/*`.

## 3. Protocol method interaction/browserExecute

`packages/shared/src/pixcode-protocol/index.ts`:

- Add `interactionBrowserExecute: "interaction/browserExecute"` to `pixcodeProtocolMethods` (under interaction/, an agent→app reverse request, not a session method).
- Add schemas (paired + types):
  ```ts
  pixcodeBrowserExecuteParamsSchema = z
    .object({
      requestId: nonEmptyString, // correlation
      sessionId: nonEmptyString, // pixcode session
      turnId: nonEmptyString.optional(),
      command: pixcodeBrowserCommandSchema, // reuse the browser-use/commands discriminated union (redeclared in protocol or imported)
    })
    .strict();
  pixcodeBrowserExecuteResultSchema = z
    .object({
      ok: z.boolean(),
      state: z.unknown().optional(), // BrowserPageState
      snapshot: z.unknown().optional(),
      image: z
        .object({ base64: z.string(), mimeType: z.literal("image/png") })
        .strict()
        .optional(),
      error: z.object({ code: z.string(), message: z.string() }).strict().optional(),
      elapsedMs: z.number().nonnegative(),
    })
    .strict();
  ```
  Note: the protocol file's schemas are historically self-contained; `pixcodeBrowserCommandSchema` is defined directly here (isomorphic with browser-use/commands.ts, guarded against drift by a keep-in-sync comment + round-trip test), or imported from browser-use/commands. Prefer importing for reuse.
- Add `[interactionBrowserExecute]: { params, result }` to the contract table `pixcodeProtocolSessionMethodContracts`.

## 4. BrowserControlPort (agent-side port)

- Location: `apps/pixcode-cli/packages/contracts/src/interfaces/browser-control.port.ts` (new), exported from `interfaces/index.ts`.
  ```ts
  export interface BrowserControlPort {
    execute(input: {
      sessionId: string;
      command: BrowserCommand;
      traceContext?: TraceContext;
      signal?: AbortSignal;
    }): Promise<BrowserCommandResult>;
  }
  ```
- Source of the `BrowserCommand`/`BrowserCommandResult` types: agent contracts need them. Since `@pixcode/shared` is shared by both sides, contracts can `import type { BrowserCommand } from "@pixcode/shared"` (confirm contracts depends on @pixcode/shared; if not, define mirror types inside contracts + a round-trip test).

## 5. Port injection chain (same path as executionPort)

`browserControlPort` follows `executionPort` through the whole chain:

- Add `browserControlPort?: BrowserControlPort` to `PixCodeAppOptions` (`bootstrap/src/app/types.ts`) (optional; when absent, agent.browsers reports unavailable).
- `create-app.ts` passes `options.browserControlPort` into the agent-runtime deps (modeled on executionPort at lines 220/346/394/437).
- Add `browserControlPort?` to `ToolExecutionContext` (`core/src/tool/types.ts`); `call-runner.ts`/`impl.ts`/`agent-runtime.ts` pass it through when assembling the context (modeled on executionPort).
- T6's node_repl handler takes it from `context.browserControlPort` and injects it as browser-client's `execute`.

## 6. Verification points (T3 unit tests)

- `browserCommandSchema` parse/reject (each method + strict rejection of extra fields).
- `pixcodeBrowserExecuteParamsSchema`/`ResultSchema` round-trip (construct → parse → identical).
- Method table exists: `pixcodeProtocolMethods.interactionBrowserExecute === "interaction/browserExecute"`; the contract table contains the entry and params/result are zod schemas.
- If the command schema is declared separately in protocol and browser-use/commands: a round-trip test proves both parse the same object identically (drift prevention).
- typecheck: after adding fields to PixCodeAppOptions/ToolExecutionContext, the whole chain compiles.
