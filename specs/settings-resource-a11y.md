# Settings resource labels and control accessibility

Status: implemented with this change.

## Product rule

Settings pages separate user-created resources from resources supplied by enabled plugins or
built-in profiles. The group heading must say `Custom` when its count only covers user-created
items, and every empty state must describe that group rather than the whole page.

Examples:

- Commands: `Custom 0` plus `PixCode Sites 8`; the empty state says "No custom commands".
- Hooks: `Custom 0` plus `Design 1`; the empty state says "No custom hooks".
- MCP: `Custom 0` plus plugin-provided servers; the empty state says "No custom MCP servers".
- Skills: user skills under `Custom`, plugin skills under their plugin headings.
- Subagents: user subagents under `Custom`, built-in and plugin profiles below.
- Plugins: marketplace-installed plugins remain under `Installed`; the empty state says
  "No marketplace plugins installed" because built-in plugins are listed separately.

Search results use search-specific copy. A search with no result must not claim that nothing is
installed or that no resources exist. This applies to installed plugins, subagents, memory files,
and workspace search.

Every interactive control has an accessible name. Settings switches use either an `aria-label`
or a linked label that names the setting. Icon-only buttons use an `aria-label` and a matching
`title`. Text inputs whose visible label is not a native `<label for>` use an `aria-label` with
that visible label. The API key visibility button names its next action ("Show API key" /
"Hide API key").

High-permission mode text in the composer must meet WCAG AA contrast in both themes. It uses the
theme's high-contrast warning text token instead of the decorative warning accent.

## State owner

Settings group labels and empty states are presentation-only and are owned by the individual
section components under `packages/ui/src/settings/`. The locale values live in
`packages/ui/src/i18n/locales/en-US.ts`; other locale packs inherit missing keys from English.

The onboarding record hook reads optional services through `useOptionalServices()` so the hook
call order is identical whether or not a `ServiceProvider` is mounted. It must not call
`useServices()` inside a `try` block.

## Acceptance

1. Commands, Hooks, MCP, Skills, and Subagents show `Custom` for the user-created group and a
   matching "No custom …" empty state. Plugin-provided resources remain listed below. When a
   plugin-provided or built-in group exists, the Custom group keeps its header and New action but
   omits the large empty card, so the plugin resources stay above the fold.
2. Plugins shows `Installed` for marketplace plugins and a "No marketplace plugins installed"
   empty state when built-ins exist.
3. Searching Plugins, Subagents, memory files, or workspaces with no result shows a
   search-specific "No … match your search" message.
4. Every visible settings and settings-dialog switch has a non-empty accessible name; the Skills
   page has no unnamed `role="switch"` controls, and Preinstalled tools names each per-tool switch.
5. Every visible settings and settings-dialog text input has an accessible name, and the API key
   visibility button has a state-specific accessible name.
6. Composer high-permission text has at least 4.5:1 contrast against the composer surface in the
   light and dark PixCode themes.
7. `pnpm lint` reports zero `react/rules-of-hooks` diagnostics in `packages/ui/src`.
8. The closed command palette exposes no accessible title or description in the document; when open,
   its dialog content still has an accessible name.
9. `oxlint --jsx-a11y-plugin` reports no invalid ARIA role/prop diagnostics in `packages/ui/src`;
   remaining warnings are limited to intentional drag handles, dialog autofocus, and decorative
   media without captions.
