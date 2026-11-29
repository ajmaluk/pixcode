// E2E extension fixture (docs/plugins/extension-host.md §16.7, §18.1 H1): Pure JS, no build required.
// - Call ctx.settings.get() when env.onDidChange (first receive the current value after subscribing, and then change the language every time) and record a line E2E_SETTINGS_PROBE.
// - ctx.settings.onDidChange: After the settings of this plug-in are successfully saved or reset, a line E2E_SETTINGS_CHANGED will be recorded.
// - View account (writing method 1): The tool login({ token }) calls ctx.settings.update to write the sensitive key, and logout() clears it.
//   The same path as the login and exit of the GitLab panel (§18.2). The tool returns without token.
//   The tool setRegion({ region }) calls ctx.settings.update to write common keys (non-sensitive values ​​are entered into config.json).
// Only hasToken, token length, region and key name are recorded, but the token itself is not recorded (logs cannot reveal sensitive values).
function describe(values, source, extra = "") {
  const token = typeof values.token === "string" ? values.token : "";
  const keys = Object.keys(values).sort().join(",");
  return `${source} plugin=e2e-ext-settings${extra} hasToken=${token.length > 0} tokenLength=${token.length} region=${String(values.region ?? "")} keys=${keys}`;
}

export function activate(ctx) {
  ctx.env.onDidChange(({ locale }) => {
    ctx.settings
      .get()
      .then(({ values }) =>
        ctx.log.info(describe(values, "E2E_SETTINGS_PROBE", ` locale=${locale}`)),
      )
      .catch((error) => ctx.log.error(`E2E_SETTINGS_PROBE failed: ${error?.code ?? error}`));
  });
  ctx.settings.onDidChange(({ values }) => {
    ctx.log.info(describe(values, "E2E_SETTINGS_CHANGED"));
  });

  const run = async (name, update) => {
    try {
      await ctx.settings.update(update);
      ctx.log.info(`E2E_SETTINGS_UPDATE ${name} ok`);
      return { ok: true };
    } catch (error) {
      ctx.log.info(`E2E_SETTINGS_UPDATE ${name} code=${error?.code ?? "unknown"}`);
      return { ok: false, code: error?.code ?? "unknown" };
    }
  };
  ctx.views.register("account", {
    entry: "./view.html",
    tools: {
      login: {
        description: "Store the token in this plugin's settings",
        inputSchema: { type: "object", properties: { token: { type: "string" } } },
        run: (input) => run("login", { values: { token: String(input?.token ?? "") } }),
      },
      logout: {
        description: "Clear the token from this plugin's settings",
        inputSchema: { type: "object", properties: {} },
        run: () => run("logout", { clear: ["token"] }),
      },
      setRegion: {
        description: "Store a normal (non-sensitive) setting",
        inputSchema: { type: "object", properties: { region: { type: "string" } } },
        run: (input) => run("region", { values: { region: String(input?.region ?? "") } }),
      },
    },
  });
}

export function deactivate() {}
