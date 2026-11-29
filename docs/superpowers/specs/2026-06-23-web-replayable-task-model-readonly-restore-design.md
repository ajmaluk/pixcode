# Web Replayable Task Model Readonly Restore Design

## Background

Web Remotely Open History `web-remote-replayable` Quick, quick, quick, quick. Current `getTaskSnapshot` Back-up history model and call back when no visible model parameters are available `session/resume`. If history model's example provider/model Already unavailable from the current registry, the service level will be thrown out `PIXCODE_RUNTIME_MODEL_UNAVAILABLE`.

Desktopend `desktop-continuous` This error has been downgraded in UI helper: restore historical displays, and ask the user to choose the currently available model before continuing. The end of the cell phone is not downgraded, the front screen snapshot directly fails, and the outer catch writes the error as a runtime string, which is eventually displayed as an ordinary chat error banner.

## Goal

Optimise cell phones only `web-remote-replayable` Opens the recovery path of the task: the historical model can still display the historical message when it is not available, and delays the real runtime restoration until after the user or toolbar selects the available model. Desktop `desktop-continuous` The conduct remains unchanged.

## Design

- Add a mobile phone recovery strategy to the task snapshot parameter: `resumeModelPolicy: "task-index" | "ui-resolved-only"`.
- The default policy is `"task-index"`, maintain the current behaviour.
- Just... `clientMode === "web-remote-replayable"` And the strategy is: `"ui-resolved-only"` I don't think so.`pixcodeTaskServiceAdapter.getTaskSnapshot` No longer fill out historical models from the task index.
- `useTaskRestore` In the cell phone replayable branch, if the pre-restoration model solvency shows that the historical model is not available and there is no visible model fallback, the screen is used snapshot `"ui-resolved-only"`.
- `useTaskRestore` In the portable branch, use the previder snapshot if it is not hydrated `"ui-resolved-only"`. At this point, UI is not yet able to make a reliable judgement as to whether the historical model is usable and cannot pass the old model hint forward to runtime; The toolbar is recalculated after the model list is hydrated and automatically cuts to the first visible model.
- UI task meta may not be in yet; Even if there is no historical model hint parsing locally, it must first prohibit host to fill in the old model from task index.
- Provider snapshot may have been hydrated earlier by other workspaces, but at this point it is still not in UI store. As long as the cell phone is available, ask meta source `missing`, first screen snapshot is also used `"ui-resolved-only"`, avoid the host filling back the old model from the task index before the UI fallback judgement.
- The same reading and recovery branch skips after. `resumeTask`, avoid it refilling the same non-usable model from task index again. UI complete the historical presentation with snapshot meta and keep task-scoped `PIXCODE_RUNTIME_MODEL_UNAVAILABLE` Status.
- Cell phone. `web-remote-replayable` Read-only snapshot triggered by the session / session following the opening of the desk `"ui-resolved-only"`. These syncs are only used to calibrate UI messages, queues and running patterns, and cannot refill historical models again after the user has cut to a usable model.
- When the toolbar automatically cuts to the first visible model or to the user manually selects the model, the subsequent sending continues to follow the existing contact config model restoration link.

## Boundaries

- Do Not Modify `pixcodeAgentService.resolveRuntimeModelConfig` History session hard-check.
- No history session silently to registry the first model.
- Do not change desktop `desktop-continuous` . The snapshot, resume, queue or stream syntax.
- Not in play or sink main task/model Business status.

## Verification

- UI Monocover Snapshot Resumes Snapshot Parameter `resumeModelPolicy: "ui-resolved-only"`.
- UI Single overwhelms the mobile phone with a read-only recovery without a local historical model hint, and the desktop does not use the policy.
- The UI single-inspect overwhelming mobile phone-end programr snapshot is hydro but read-only recovery is still used when the task meta is not yet in UI, and the desktop does not use the policy.
- UI Monocovery Snippet will carry `resumeModelPolicy: "ui-resolved-only"`, the desktop side does not change the session read path.
- The service line covers the policy `web-remote-replayable` Don't fill out the historical model from the desk index.
- The default for the return single-detection overlay `web-remote-replayable` Still fills the task index model.
- Run `pnpm typecheck` and `pnpm lint`.
