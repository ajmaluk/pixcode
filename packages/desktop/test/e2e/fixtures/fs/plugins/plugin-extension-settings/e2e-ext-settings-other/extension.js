// E2E extension fixture (docs/plugins/extension-host.md §16.7, §18.1 H1): The second extension, verify that settings.get only gives
// For the caller's own plug-in, settings.update can only write the keys in its own userConfig.
// When env.onDidChange (receive the current value after subscribing), read your own settings and remember a line; only remember the key name and hasToken, not the value.
// When I first received env, I tried writing it twice (both times reported invalid-input): a key token that does not belong to it, and a mode that does not match the type.
export function activate(ctx) {
  let triedUpdates = false;
  const tryUpdate = (name, update) =>
    ctx.settings.update(update).then(
      () => ctx.log.info(`E2E_SETTINGS_FOREIGN ${name} ok`),
      (error) => ctx.log.info(`E2E_SETTINGS_FOREIGN ${name} code=${error?.code ?? "unknown"}`),
    );
  ctx.env.onDidChange(({ locale }) => {
    ctx.settings
      .get()
      .then(({ values }) => {
        const keys = Object.keys(values).sort().join(",");
        ctx.log.info(
          `E2E_SETTINGS_PROBE plugin=e2e-ext-settings-other locale=${locale} hasToken=${"token" in values} mode=${String(values.mode ?? "")} keys=${keys}`,
        );
      })
      .catch((error) => ctx.log.error(`E2E_SETTINGS_PROBE failed: ${error?.code ?? error}`));
    if (triedUpdates) return;
    triedUpdates = true;
    void tryUpdate("token", { values: { token: "E2E-FORGED" } }).then(() =>
      tryUpdate("mode-type", { values: { mode: 1 } }),
    );
  });
}

export function deactivate() {}
