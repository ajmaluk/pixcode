# Current Input Model, Provider, and Team Plan Chain

Updated: 2026-07-15

> **Historical chain note, superseded by Provider Refactor.** The App Provider Snapshot,
> `modelProviderService`, and Registry push to workspaces described in this document are no longer current facts. The current UI consumes the target
> Environment's Model Selection View; Provider and Account Overlay resolve within that Environment.
> See `docs/working-memory/provider-refactor/design/` for the current design.

## Conclusion

The input box is not the source of truth for the provider registry or session config. The current chain is divided into three boundaries:

```text
App modelProviderService + entitlement + family settings
  -> V4ComposerToolbar constructs visible model catalog
  -> user selection
      draft: draftConfigRef + workspace default + preheated session CAS
      session: V4 switchModelConfig CAS
  -> CLI runtime config (session authority)
  -> ConversationSnapshot.config (toolbar current value)
```

- The app provider snapshot decides "which provider/model can be shown and selected".
- `ConversationSnapshot.config` decides what model an existing session "actually currently is".
- Drafts have no historical session facts; initial values are established from the global last selection, workspace catalog, and this draft's explicit selection.
- Team Plan is a connection identity of the account provider family, not a new model type; the runtime provider remains
  `builtin:account-provider-coding-plan`, with team organization/project only deciding credentials and request context.

## Current Code Entries

| Module                                                                                             | Responsibility                                                                                   |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`                                                | Merges V4 config, provider snapshot, family settings, and entitlement to construct the menu      |
| `packages/ui/src/ModelConfigSelect.tsx`                                                            | Pure display, selection, lock hints, and "Manage Models" entry                                   |
| `packages/ui/src/lib/modelSelectionGroups.ts`                                                      | provider/model grouping, sorting, and runtime id mapping                                         |
| `packages/ui/src/chat-input-toolbar/modelSelection.ts`                                             | Surviving value normalization, family/Plan visibility, unavailable model fallback pure functions |
| `packages/ui/src/v4/composer/useDraftConfigControl.ts`                                             | draft hydration, optimistic echo, workspace default, and first-send config                       |
| `packages/ui/src/v4/SessionPane.tsx`                                                               | V4 config commands, provider registry auto-recovery, and send barrier                            |
| `packages/ui/src/hooks/useModelProviders.ts`                                                       | app provider snapshot hydration and shared updates                                               |
| `packages/ui/src/lib/modelProviderRuntimeSync.ts`                                                  | One-way syncs app registry to opened workspaces                                                  |
| `packages/services/src/model-provider/modelProviderService.ts`                                     | provider registry, family domain, Team Plan runtime projection                                   |
| `packages/services/src/coding-plan-subscription/account-providerCodingPlanSubscriptionProvider.ts` | Team Plan products, projects, and key preheating                                                 |

## Model Menu Data Sources

### Provider Catalog

`useModelProviders` first reads `getAllCached()`, then reads `getAll()` in the background; after settings page saves, the shared snapshot updates immediately,
and key runtime field changes then sync to all opened workspaces. The PixCode Agent menu uses only the app provider registry
to construct provider/model groups, without mixing the CLI-returned native available list back into the complete catalog.

Before a Provider enters the menu, it must at least satisfy:

- enabled;
- has models;
- has available credentials or is allowed by Coding/Start Plan dedicated auth rules;
- endpoint format usable by the PixCode Agent runtime;
- provider family, current connection selection, and entitlement have not filtered it out.

While the catalog is still hydrating entitlement/providers, do not immediately judge temporarily invisible historical models as unavailable. Only after hydration completes and the model truly does not exist
can existing sessions select the first visible fallback through `modelAutoPosition.ts` and write the selection back to the CLI.

### Session Current Value

Existing sessions' provider/model/thought read only `snapshot.config`. Workspace `configOptions` provides catalog and draft
defaults, no longer overriding a bound session through `taskConfigOptionsByTaskId`, task meta, or last-selected.

Draft current values are merged by `useDraftConfigControl`:

1. Global last selection under the current workspace identity;
2. Workspace model catalog;
3. This draft's explicit user selection (highest priority);
4. Renderer draft mode preferences and app follow-up settings.

## Family and Connection Methods

`providerFamilyDomain` is the first-layer boundary of the current login/runtime family, allowing only `zai | account-provider`. Within a family, further:

- `modelProviderFamilyModes[family]` selects the OAuth/Plan or API Key category;
- `modelProviderFamilySelectedKeys[family]` selects specific Start, Individual, Team project, or API Key items.

The input box shows only models corresponding to the current connection method, without switching connection methods inside the menu. Connection methods are changed on the Model Provider settings page;
the input box family header shows only a short badge. Custom providers still use provider submenus; mobile remote control hides the "Manage Models" entry.

After selecting a model:

- Existing session: `SessionPane` sends `switchModelConfig`, with revision/CAS and send barrier ensuring order;
- Draft: first update `draftConfigRef` and workspace catalog optimistic values, then send the same V4 command when a preheated session exists;
- When the CLI returns `provider.notInRegistry`, sync the registry by `workspaceIdentity` / `remoteSessionId`, resolve
  `runtimeModel`, and retry only once;
- Success or noop must ultimately be confirmed by snapshot config, not replaced by dropdown local values as runtime facts.
- When family connection methods auto-fall back due to entitlement refresh, `SessionPane` must switch the old
  runtime provider in the current snapshot to the new connection method through `switchModelConfig` CAS; it must not only update the settings page selected key
  or provider registry, otherwise connection methods and input models would diverge.

See `docs/chat/model-resolution-chain-audit.md` for the detailed model chain.

## Coding Plan and Start Plan

- PixCode Coding Plan may be retained when authenticated or snapshot not yet hydrated; account provider Coding Plan must have valid
  entitlement, with Team selected keys using team-context-specific determination.
- When paid Coding Plan has valid entitlement, hide the same-family Start Plan; only explicit `no_plan` allows Start
  Plan fallback. Querying, network failure, and token invalidation must not masquerade as `no_plan`.
- Start Plan models are whitelist-restricted, avoiding cached delisted models continuing to appear.
- Context usage reads only the plan identity of the current model; it must not reuse another account/family usage from the sidebar.

## Current Team Plan Semantics

Team Plan is open only in the account provider family. One account can have multiple organization/projects; connection keys must simultaneously contain
`organizationId + projectId`. Visible names prefer real `organizationName`; when missing, do not disguise IDs, project names, or generic
"Team Plan" as organization names.

Each purchased team project independently preheats a project-level API key:

```text
GET /api/biz/v1/organization/{organizationId}/projects/{projectId}/api_keys
  -> reuse name=pixcode-team-api-key and keyType=2
  -> create via POST if not exists
  -> only currently selected team project copies secret on demand
  -> runtime uses apiKey.secretKey
```

- Requests must carry `account-organization` and `account-project` headers.
- Do not reuse personal preset `pixcode-api-key`, nor same-named keys with `keyType != 2`.
- When preheating all team projects, only ensure keys exist without batch-copying secrets; single-project failure does not block other projects.
- `apiKeyStatus=available | unavailable` is product state. Unavailable items are retained on the settings page with reasons explained, but the input box and
  auto-connection selection must not treat them as sendable connections.
- Runtime/quota consumes only the organization/project pointed to by the current `modelProviderFamilySelectedKeys["account-provider"]`; mixing other team
  keys into the current Agent registry is prohibited.

## Multi-Client and Identity Boundaries

Provider registry authority resides in the app/desktop Local Host, pushed one-way to the Local/Remote Host carrying the target workspace scope
and its workspaceKey CLI. Remote workspace sync,
V4 model recovery, and runtime resolution must carry `workspaceIdentity` and `remoteSessionId`; cache keys must not use only
`workspacePath`. Mobile `/remote` attaches to existing hosts/sessions, without creating another provider registry or Agent runtime.
