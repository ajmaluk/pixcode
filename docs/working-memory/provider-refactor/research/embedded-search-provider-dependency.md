# Embedded Search and Provider Dependence

> State: Research completed; production code date not modified: 2026-08-10 Design for the corresponding phase: [`../steps/01-model-and-request.md`](../steps/01-model-and-request.md)

## The Conclusion

Embedded Search is a toolcapability provided by Environment and is not related to Model Provider. Although the current code is resolved by `ModelConnectionPort` through modelconnection, the branch result depends only on the function switch and whether Bash is available. Provider dependencies can be removed without the need to move to a new `Model` interface.

The target entry point can be summarized as:

```ts
resolveEmbeddedSearchBranchCapability({
  bashAvailable,
  embeddedSearchBranchEnabled,
});
```

## The Code Facts

`resolveEmbeddedSearchBranchCapability()` current receives Bash state, shell selection, model ref and `ModelConnectionPort`. The function analyzes the Connection and puts the model, provider kind, base URL and the Connection after removecredential into the decision context.

The only thing that really determines the outcome is:

```text
embedded-search feature flag
             +
       Bash available
             |
             v
 useEmbeddedSearchBranch
```

Model ref, provider type, base URL, provider options and shell selection were not included in the judgement. Connection resolves failure and the function returns the same result.

The result is used in three places:

```text
Lord, please. Runtime tool exposure
└─ Deciding whether to hide direct Glob / Grep

Tool executor
└─ write embeddedSearch.enabled

Subagent Runtime
└─ Decided child tool surface
```

The three finalists read only `useEmbeddedSearchBranch`.

The judging function is located at `apps/pixcode-cli/packages/core/src/embedded-search/capability.ts`; the three calling points are located at `runtime/methods/embedded-search-branch.ts`, `tool/executor/call-runner.ts` and `runtime/methods/subagent.ts` respectively.

Existing test requires that some of the Provider context be retained, as the future may be modeled; the history design also explicitly states that first-party current fixed enabled, without differentiation by provider, source or variant. These content proving that Provider Connection is a reserved information, not a current behavior dependent.

## The border of cleanup

The implementation requires synchronization to modify the capability input type, main runtime, tool executor, subagent call points and related tests. Shell will not affect the embedded tool surface seen by the Agent, as the execution/adapter layer will judge whether the shell supports prelude to continue.

This cleanup has no UI, persistence or protocol changes, and is not dependent on the new `Model` interface landing. The behavior must be maintained: function switches are turned on and Bash is available when hidden direct Glob/Grep; Bash is not available or continue exposing direct tools when closed.
