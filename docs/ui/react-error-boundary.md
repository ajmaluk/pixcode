# React Error Boundary

`packages/ui/src/ErrorBoundary.tsx` It's now shared. `AppErrorBoundary`, package unified by desktop / web two renderer entrances `PixCodeIntlProvider` and `Root`.

The purpose of this is simple:

- React render / lifecycle abnormally no longer removes the whole tree directly into a white screen
- Fallback Page Unanimously `packages/ui/src/logger.ts` Record error
- Users can at least do "retest" or "upload application"

The current strategy is to "prevent life before recovery":

- `Try again`: Empty the wrong boundary state and try again to render the current tree
- `Refresh app`: Just refresh the current renderer, fit Provider or if the initialization state has been damaged
- Desktop Extra Injection `onRestart`, provide "restart applications": implement emergency restarts through the main process, without relying on the fault tree Provider. Web / Cell phones do not inject this capability and keep pages refreshed. Scope and acceptance[Crash Restart](../desktop/crash-restart.md).

If further finer particle size is to be separable, a second level of Error Bundary can be added to local areas such as workspace, sidebar, right side panel, etc., but the root level is to be retained to ensure that the white screen is not returned at any time.
