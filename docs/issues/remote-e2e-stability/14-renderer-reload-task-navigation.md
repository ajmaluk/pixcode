# Renderer reload-ready remote jobs cannot be replaced

Status: ready-for-human

## Real Pointer Retest

Operational baseline unchanged and test patches 07; Batch `r3-server-20261011125749338-152f05` It's... `renderer` Failed in 143.5 seconds. This time, limit the task line to the item, and wait for the visible and then use the WebDriver real pointer to click. Main still A/B Two original sessions are valid for one record each, read ready ACK 2026ms after Renderer is operational.

`beforeSelectingA` Indicates that the current page is B and that the navigation cache does not have A; The real click A cache still does not have A, act is still B. `afterSelectingA.panes` One visible. sessionId B's `session_18e17db7fc3de951f1952295a7f6d8cd`. So this failure is not just a bid to hide the old line, nor is the probe reading the hidden pane first; The real visible page is not switched.

Current task navigation chain first called `ensureTaskNavigationWorkspace` / `activateTabByPath`; There's no remote tab there's rejection branch. This is consistent with the fact that "attachment is ready, navigation cache is not valid, clicks are not effective" but there is not enough log to locate the only root cause to the branch. The repair requires checking the physical interface of the attachment to the navigational portal, and cannot be filled with a false tab without a password. This round retains business codes and claims of failure.

```text
Renderer reload → A/B original attachment ready
  → Current B, cache missing A
  → Really click on the original task of item A
  → B is still the only visible pane (fails after 30 seconds)
```

List of evidence:`packages/desktop/.e2e-artifacts/r3-server-20261011125749338-152f05-renderer/`.

## First discovered and excluded items

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patch 06. Directed batches `r3-server-20261011123601821-eca14c`,`renderer` 184.6 seconds failed.

After reloading, 2232 ms Renderer is operational; Main, two originals. remoteSessionId It's working. `renderer-reload` ready ACK So this result cannot continue to be classified as two attachment unrecovered. Use example to open A from the sidebar successfully and trigger with test B test test test id DOM click, 30 seconds later, primaly pane is still A. Failed video ending frame displays title A and first round body, which cannot be interpreted as an interface switched but error detected with a cache probe alone.

B. The mission is `session_bcb5ecb4a2c7bc043954b54e1f376f6c`. Desktop log confirmed successful subscription to B when reloading; Click to release a subscription after A, and no resubscribe to B is found. The immediate reasons for not switching have not yet been identified. The code reading found that the task navigation exists to determine the branch of remote access by tab activation, but this log does not clearly prove that the branch was hit, and does not write it directly as a root cause.

```text
Renderer reload → A/B original attachments are ready
  → Select A in the sidebar → A is visible
  → DOM selection B → A still visible (failed)
  → Next step: limit the real pointer click of the project + record the before and after tab / visible pane
```

above DOM Operational questions are excluded from the genuine finger check at the beginning of this page. The original task was not resumed by creating a new session.

List of evidence:`packages/desktop/.e2e-artifacts/r3-server-20261011123601821-eca14c-renderer/`, include `renderer-reload.json`, failed video and Desktop log.
