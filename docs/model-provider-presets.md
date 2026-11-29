# Model Provider Presets

## Current boundaries

- The automatically refreshed preset providers include only the current PixCode and account provider API Key, Coding Plan, and Start Plan entries.
- The `default-*` custom provider templates have been removed; refreshing preset providers no longer fills in default templates for OpenRouter, Moonshot, MiniMax, DeepSeek, MiMo, Qwen, etc.
- The official codex/claude/gemini OAuth entries are no longer model provider settings entries, and no longer expose model provider service RPC.

## Remote model capability completion

- What `client/configs.builtinModels` issues is official model facts reused by model ID; it does not serve only builtin providers.
- After each preset provider sync completes, every provider can obtain remote `reasoning` and `modalities` completion by model ID for its existing models, including Start Plan and user-created custom providers; this chain neither adds nor deletes models.
- Model IDs are matched as complete strings after `trim + lowercase`; no alias, prefix/suffix, substring, or fuzzy matching is done, and after a hit the model ID in the local provider is still retained.
- `reasoning` uses a fill-only rule: when absent locally, the remote fact is used; when already configured locally, it is fully retained. `modalities` is merged per input/output side when `modalitiesConfigured !== true`; after the user explicitly configures it, the local value is fully retained. This chain does not overwrite context window, max output tokens, or other local model metadata.
- Start Plan's model set is still decided by billing/balance entitlements; the general completion only enriches models the plan already has, and must not expand the plan's selectable range based on `builtinModels`.

## GLM default models

- The default GLM model list for the account providers API Key preset provider is fixed as: `GLM-5.2`, `GLM-5-Turbo`.
- The default GLM model list for the account providers Coding Plan preset provider is fixed as: `GLM-5.2`, `GLM-5-Turbo`.
- The Start Plan free entry model list is fixed as: `GLM-5.2`, `GLM-5-Turbo`.
- The account providers API Key entry allows the user to customize model context windows; explicit values saved by the user take priority over preset defaults, and the settings page and `config.json` must stay consistent.
- The account providers Coding Plan and Start Plan entries allow the user to manually append model configurations; locally saved user models express only client-selectable models and do not change server-side plan entitlements, allowlists, or quota validation.
- The `GLM-5.2` context window in the account providers Coding Plan and Start Plan entries is fixed at `1_000_000`, and the settings page model list uniformly uses English compact token representation (e.g. `128K`, `1M`).
- The default list order is the priority display order for the UI and model selection; remote or local sync logic must not reinsert already-hosted old GLM models into the default list.
- `GLM-5.1` no longer enters the default model selection for account providers API Key, Coding Plan, or Start Plan.

## Start Plan naming

- The fixed display name of `builtin:pixcode-start-plan` is `PixCode - Coding Plan`.
- The fixed display name of `builtin:account-provider-start-plan` is `account provider- Coding Plan`.
- Chinese names or `Start Plan` names already persisted by old versions are read only as historical data; the display layer needs to normalize them to the fixed names above.
- In the purchase-entry banner of the Chinese interface, the Start Plan entry title is displayed as "Experience Plan"; the English interface continues to display it as `Start Plan`.

## Coding Plan detail page

- When Coding Plan is already activated, the detail page retains configuration content such as URL and Models; Models allows the user to manually append, and clicking the status card's upgrade entry only opens the purchase flow, without replacing or hiding the configuration area below.
- When not logged in, not connected, not activated, querying, or entitlement retrieval has failed, the detail page shows only the Coding Plan status card and the prompt banner below, and does not show configuration content such as API Key, URL, or Models, avoiding misleading a hosted plan entry into a manual configuration entry. A Start Plan pending activation (`pending`) likewise does not show Models: the plan card shows the activation schedule, and the model area appears only after the entitlement is actually available.
- When the account provider is not logged in, the detail page does not show the Experience Plan title or the experience-quota description; it shows only three full-width entry banners below the status card: "Start Plan", "Personal Plan", and "Team Plan". Start Plan uses the green weak-emphasis background of the Start Plan quota banner; Personal Plan and Team Plan use Pro blue and Max gold colors respectively, with the same top-left radial gradient direction as Start Plan, including a bare icon, title, description, and a right-side arrow. If the 150% quota activity configuration is available, both the logged-out "Personal Plan" and "Team Plan" entry titles show a compact activity badge beside them.
- When the account provider is logged in but neither Start Plan nor Coding Plan has any entitlement, the detail page does not show the Experience Plan title or the experience-quota description; it shows only two full-width entry banners below the status card: "Personal Plan" and "Team Plan". Personal Plan and Team Plan use Pro blue and Max gold colors respectively, with the same top-left radial gradient direction as Start Plan, including a bare icon, title, description, and a right-side arrow.
- Non-clickable plan action buttons in Upgrade Coding Plan uniformly use the outline disabled style; purchasable / upgradable / renewable buttons continue to use the default primary button style. Sold out, current plan, already included, not purchasable, and billing cycle not selectable all count as outline disabled.
- When the account provider is logged in and enterprise plan pricing has been returned, the team entry no longer shows a single generic "Team Plan" banner; instead it reuses the Upgrade Coding Plan team plan grouping to render multiple team banners, e.g. "Standard" and "Advanced", with prices also coming from the corresponding team plan products. When not logged in or team pricing is not yet available, the single "Team Plan" guidance entry is retained.
- The Personal Plan entry banner needs to pre-display the sold-out state when logged in and a purchase token is available; when all Personal Plan products are `soldOut`, the original price position shows "Temporarily sold out" and no longer shows the lowest price. When not logged in, the sold-out state is not shown, and the normal entry and price fallback continue to be displayed.
- PixCode currently has no team plan; both the purchase panel and the detail entry show only Personal Plan, and do not show a Team Plan entry.
- Account provider team plan list cards express the selected state only through border and background, and do not show a "Selected" text label.
- When Start Plan or Coding Plan is already activated, clicking upgrade or opening the purchase panel does not collapse today's balance and remaining-quota usage cards below the status card (5h, 1w, Tool, etc.); the purchase action only appends the purchase panel.
- When Coding Plan is already activated, the 5h, 1w, and MCP remaining-quota cards below the detail page status card need to display the `nextResetTime` returned by the API, with the time format reusing the sidebar remaining quota: 5h shows date and time, omitting the date when it is today; 1w and MCP show the date.

## Old data migration

When reading the local provider store, old `default-*` providers are cleaned up:

- `apiKey` empty: treated as never enabled by the user, and deleted directly.
- `apiKey` non-empty: treated as existing user custom configuration, retained as an ordinary custom provider, and no longer enjoying default-template ordering or automatic completion.

Refreshing preset providers updates only builtin provider metadata; an ordinary preset refresh does not implicitly modify user API Keys.
