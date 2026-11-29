# Todo 46: Models sequencing visual continuity with list boundary gaps

> State: Finished
>
> The date of the event is 2026-08-28
>
> The following is a list of the most commonly used methods for running a MacOS Provider

## 1. The problem is

After the Provider Settings page pulls the model and looses, the model moves back to its original position for a short time and then jumps to the target position. The final order is usually saved, indicating that the `modelOrder` calculation and persistence are not lost; the problem occurs between the `dnd-kit` temporary transform ending and the official Settings View confirm new revision.

The bottom of the modelist also shows a thicker borderline than the line separating the lines. The vision is not product design: list should only have a circle of single-layered outer frames, and model should only have a line of separation between them.

The enabled capsule in the Provider title is maintained as it is after discussion. This Todo does not change it to Switch: editable Personal Provider and the read-only state decided by Account Overlay is not exactly the same interaction semantics, presenting currentstate/operation combinations can continue to be used.

## 2. Root cause

Model sequencing current only syncs `InlineEditableProviderCard` once in `setModels(next)`, but does not keep the user's latest order pending intent until the official Settings View confirms:

```text
Pointer Up
    |
    +--> dnd-kit Cleaning transform
    |
    +--> local setModels(next)
    |
    +--> Config write / Registry refresh
    |
    `--> provider prop Unconditional when updated setModels(authoritativeModels)
```

Therefore, one local state update is not enough to cover asyncconfirm window, old View re-projection and continuous drag. Bugfix 02 assumed that Model's `setModels(next)` was sufficient, but did not use controlled delay saving and upstream old View re-projection verify the conclusion at the time.

The list style places the outer box on the parent container containing the DnD running time tree with `divide-y` simultaneously. Regardless of how the actual browser projects the DnD's auxiliary DOM, the boundary functions are not explicit enough; the last visible model line should not rely on the last DOM child array to decide whether to draw a separation line.

## 3. Target design

Model and Provider sequencing repeat the same set of UI pending semantics:

```text
Authoritative modelOrder -----------------------+
                                                 |
Drag End --> Pending Model Reorder --------------+--> Rendered Model Order
                    |
                    +--> Settings View Aligned --> Cleaning Pending
                    `--> savefailure -----------> Back to the drawing board Authoritative
```

- Personal Config and Settings View continue are persistence and formal read authority;
- pending is only available on the current settings page, not in Config, Registry, Selection or Runtime;
- The upstream is not covered by pending when the member is the same but in the order that the Provider View is still running;
- When a member changes, Provider/Environment switches or savefailure, the security exit is pending;
- Continuous drag in the interacting order save, the old completed result cannot cover the latest order;
- Modeledit, activate and deletecontinue are positioned in a stable Model ID, and cannot rely on a changing display index.

The list boundary is changed to a clear structure:

```text
List container  -> Unified rounded outer border
Model row       -> Unified bottom divider
Last model row  -> no bottom divider
```

## 4. Implemented

1. The default default test is the default default default test, which is the default default default default.
2. Model is re-ordered with `useOptimisticReorder` and will be visible as `renderedIds` projected.
3. The edit, activate, delete and reset of the Model line is done using the Model ID instead of the display index.
4. delete Model To order the original `previous/next/setModels` handwriting, roll the branches, avoiding the two sets of pending mechanisms.
5. The list box retains a single-layer border; the row separation is changed to an explicit `border-b` with the last row closing.
6. Add Desktop E 2 E, and drag the model to saveconfirm without the old order.

## 5. Verify

- UI monometry: controlled delay, old view re-projection, failures roll back, continuous sequencing, member changes;
- Provider settings E 2 E: The DOM sequence does not flash back after the real pointer drag;
- The first row of the outer row is without a divider.
- `@pixcode/ui` typecheck and orientation test;
- Desktop E2E typecheck;
- The root `pnpm typecheck`, `pnpm lint`, format check with `git diff --check`.

## 6. Implementing the result

- Model sequencing has been replicated with the existing Provider sequencing `useOptimisticReorder`, the old Settings View does not cover the target sequence that users just loosened before the official revision alignment; savefailure, member changes and the Provider/Environment switch are still out of the pending.
- Model edit, activate and delete are changed to `modelId` positioning in a stable manner, to avoid changes in display index during the sequencing process that cause the operation to fall to an error model.
- Model listremove parent container `divide-y`, with each row exposed to a separation line, the last line not drawing the bottom part of the separation line; the outer frame remains single-layered.
- Provider enable capsules remain unchanged.
- The new Desktop E 2 E `MP-UI-03` uses real pointer drag and record DOM sequences to prevent the target sequence from flashing back to the old sequence after it appears.

verifyresult(2026-08-28):

- `pnpm exec vitest run packages/ui/test/modelProviderModelRowEditor.test.ts packages/ui/test/useOptimisticReorder.test.ts`: 43 is adopted;
- The first is the "City of the Dead". `pnpm exec tsc -p packages/ui/tsconfig.json --noEmit`
- The first is the "City of the Dead". `pnpm --filter @pixcode/desktop typecheck:e2e`
- The first is the "City of the Dead". `pnpm typecheck`
- `pnpm lint`: 0 error, an existing warning of 33;
- Modified file through `oxfmt --write` and `git diff --check`; the full-service `pnpm fmt:check` is still blocked by the existing resolution problems of Electron upstream fiddle HTML and `apps/pixcode-cli/tests/gb2312.js`;
- Desktop E 2 E has completed production build, but the current Linux host does not have `xvfb-run`, and ChromeDriver cannot create a session without Display before running the test code; the case itself has been executed through E 2 E TypeScript validation, to have a graphical environment.
