// E2E extension fixture (docs/plugins/extension-host.md §17.3): The manifest does not declare grants, and calling the session capability should report not-declared.
const PLUGIN = "e2e-ext-sessions-nogrant@inline";

export function activate(ctx) {
  ctx.sessions.listSessions({}).then(
    () => ctx.log.info(`E2E_SESSIONS_NOGRANT plugin=${PLUGIN} ok`),
    (error) =>
      ctx.log.info(`E2E_SESSIONS_NOGRANT plugin=${PLUGIN} error=${error?.code ?? "unknown"}`),
  );
}

export function deactivate() {}
