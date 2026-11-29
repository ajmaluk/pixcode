# PixCode Client Scenes API

## Goal

The App service layer registers the PixCode Client Scenes API so that subsequent scene consumers can read server-side scene configuration through the unified
`ApiClient` request exit, avoiding business code hardcoding test domains or bypassing PixCode
common-parameter injection.

## Request contract

- Method: `GET`
- Path: `/api/v1/client/scenes`
- Test environment example: `https://pixcode.uthakkan.in/api/v1/client/scenes`
- The URL must be constructed through `buildRuntimePixCodeApiUrl(process.env, path)`, so that production, test, and
  runtime endpoint overrides continue to follow the existing environment-switching rules.
- Callers must use the injected `ApiClient` to initiate requests. When a request hits the current PixCode
  endpoint, `NodeApiClient` uniformly injects the source common parameters, device identifier, and request id; callers must not hand-write these
  headers again.
- This API requires no new query parameters or Authorization header.

## Response boundaries

A successful API response uses `ClientSceneResponseBody<ClientSceneConfig[]>`: `{ code, msg, data }`.
`data` is the scene array dynamically issued by the server and may be empty. The Service layer does not interpret specific scenes; each UI consumer
matches only the scene and option keys it declares, and unknown configuration must be ignored.

- `ClientSceneConfig`: `namespace`, `scene`, `options`; `created_at` / `updated_at` optional.
- `ClientSceneOption`: i18n `contents`; `prompts`, `items`, `templates`, and the cascading-filter
  `refer` / `cascades` are all optional per scene.
- `ClientSceneItem`: i18n `contents` / `labels`; `descs`, completion events, Lucide icon names, the compatibility-retained
  `imgs`, and share links are optional per scene.
- `on_finish` and `img` may be absent or `null`; `imgs` and the `cn` / `en` within it are all optional fields.

## Scope

The App service layer exposes a read-only query through the independent `clientScenesService.list()`; internally the service uses the unified
`ApiClient`, and the UI does not call `fetch` directly, nor touch Host endpoint constants.

Multiple React consumers in the Renderer read the same raw
`ClientSceneConfig[]` through the shared `useClientScenesResource()`. That resource uses SWR's renderer-memory cache, with the currently injected
`IClientScenesService` instance as the authority isolation boundary: concurrent mounts under the same Service instance issue only one
`list()`, and after a Service/Host attachment replacement a new cache key is used, without reusing the old authority's results.
The cache is not written to localStorage, automation, off-peak, or session persistence.

Template configuration is low-frequency-update data. Successful results are reused directly within a 10-minute dedupe window; there is no polling, and when the window refocuses or
the network recovers, SWR is allowed to revalidate outside the window. On cold start with no cache, consumers enter loading; with an existing cache, last-known-good data is shown immediately and revalidated in the background when needed, without falling back to a skeleton. Network errors or `code !== 0` are both treated as this revalidation failing:
the existing cache is retained; only a cold-start failure degrades to an empty catalog, and it must not block the manual creation entries for Composer or tasks.

When the close button is clicked on Desktop macOS, the main window is hidden rather than destroyed, and the renderer and its memory cache remain alive. The shared resource layer
must listen to Page Visibility: only an actual `hidden -> visible` transition marks the current Scene cache invalid, merged by
Service authority + SWR cache authority into one forced revalidation; ordinary focus without having been hidden still follows the 10-minute throttling.
Forced revalidation bypasses the dedupe window, but continues to show last-known-good during the request, and failure does not clear the existing catalog. Web tabs and
mobile browsers recovering from the background use the same semantics; only a first visible, repeated hidden, or repeated visible must not trigger extra requests.

`ConversationDraftSuggestedPromptsContainer` calls
`clientScenesService.list()` after the current workspace RPC is ready, and maps the `options.prompts.items` of `scene === "draft-suggestion"` to recommended prompts;
the old `ai-writing` is no longer a fallback for that entry.
See `docs/ui/conversation-draft-suggested-prompts.md` for mapping details and failure boundaries.

`AutomationsSection` and `OffPeakNewTaskEntry` also consume two explicit scenes:

- `scheduled-task`: a prompt item's `labels` is the title and `contents` is the description/instructions;
  `defaults.cronExpr` reverse-references `options.cronExpr.items`, and cron takes only the referenced item's `contents`.
  The UI first validates Service legality and the Automation editor's lossless round-trip capability, then displays it with the local schedule describer, ignoring the cron item `labels`.
- `off-peak-task`: a prompt item's `labels` is the title; only the New task home card description preferentially takes `descs` by locale,
  falling back to `contents` when the corresponding language is missing or blank; the Automations card description and the created draft's
  instructions always take `contents`;
  Automations shows only the remote catalog and displays "No templates available" when the catalog is empty; the New task home appends a local
  Customize after the remote mapping, and does not append it again if the remote catalog already contains Customize.
  Customize's stable title and description go through intl at render time only via `offPeak.newTask.template.customize.title` /
  `.description`; the catalog mapping no longer saves another copy of cn/en copy.

The prompt items of `draft-suggestion`, `scheduled-task`, and `off-peak-task` all interpret `img` as a Lucide
canonical name (kebab-case, e.g. `file-text`), and must no longer request it as an image URL. The home page and the Automations panel
dynamically load SVG by name, with icons using `currentColor` to inherit the semantic text color of their icon slot; when `img` is missing, blank, the name does not belong to
the current Lucide version, or module loading fails, it must fall back to each entry's existing local Lucide semantic icon. `imgs` does not participate in these
entries' icon selection.

```text
ClientSceneItem.img
  -> trim + Lucide canonical name allowlist
     -> known name ----> dynamic Lucide SVG ----> currentColor
     -> missing/unknown/load failure ----------> surface-local Lucide fallback
```

A prompt item whose `labels.cn` / `labels.en` are both empty in either scene must be rejected and must not enter cards or creation forms.

Both provide only candidate templates. A click copies only the current locale's plain string into the form draft; scene/item/default
metadata does not enter automation or off-peak persistence. A request failure must not block manual creation.

```text
React consumer mount / workspace attachment change
  -> useClientScenesResource(service authority)
     -> cache hit --------------------------> return last-known-good scenes immediately
     -> cold miss -> SWR dedupe -> clientScenesService.list()
                                  -> Host ApiClient + PixCode common parameters
                                  -> GET /api/v1/client/scenes
  <- success: update the shared memory cache -> each consumer independently maps its own scene
  <- failure: hot cache keeps the old value; cold cache returns an empty catalog
  -> Service authority has switched: a late result under the old key cannot enter the new key
```

This change does not alter the session, stream, or workspace state chains of Desktop/Web/mobile remote control. Both desktop local
workspaces and desktop-attached remote workspaces use the desktop Host's app-global scenes
service; server remote uses the server-authoritative service.
