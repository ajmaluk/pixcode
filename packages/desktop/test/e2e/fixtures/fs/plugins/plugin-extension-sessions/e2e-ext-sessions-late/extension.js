// E2E extension fixture (docs/plugins/extension-host.md §17.7 "Enablement Confirmation"): Extension with code, initially disabled.
// Write down a line when activating after enabling it to prove that the extension is actually running after enabling confirmation.
export function activate(ctx) {
  ctx.log.info("E2E_SESSIONS_LATE_ACTIVATED plugin=e2e-ext-sessions-late@inline");
}

export function deactivate() {}
