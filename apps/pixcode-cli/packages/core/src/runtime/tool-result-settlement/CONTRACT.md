# Tool result settlement

Register the existing `settleToolResults` boundary and retain the original method path and calling method. Contract reuse method type without adding executors, state copies or persistence steps. After the result enters the history, the session capability tag is synchronously printed according to the result (read-only result, contracted with `session-features`; the entry of the tag is written and queued asynchronously by the module and does not enter the waiting chain for this settlement).

```text
Entire batch execution results → Synchronously write two Runtime histories → Original asynchronous persistence and recovery anchor points
```

- Runtime is still the sole owner of history; the caller passes in the original callID, tool declaration and result, and does not execute the tool again.
- The packaging tag of DeferredToolCall is saved with the target result; model projection and cold recovery continue to use the original link.
- Persistence failure cannot leave an in-process history of only calls and no results; cancel the inheritance of the existing batch closing rules.
- This registration does not change desktop continuous or mobile replayable delivery.

Runtime regressions are located in `tests/runtime-tool-result-settlement.test.ts` and `tests/runtime-streaming-tool-part-identity.test.ts`.
