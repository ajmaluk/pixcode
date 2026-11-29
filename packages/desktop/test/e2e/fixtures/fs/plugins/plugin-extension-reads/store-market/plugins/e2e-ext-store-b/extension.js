// E2E extension fixture (docs/plugins/extension-host.md §17.7, P3b): A coded extension installed from the plugin store.
// Write a log line when activating; when another extension already holds session permission, it should wait for user confirmation before activating.
export function activate(ctx) {
  ctx.log.info("E2E_STORE_ACTIVATED plugin=" + ctx.extension.id);
}

export function deactivate() {}
