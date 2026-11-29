# Coding Plan Provider Availability Semantics

The model-menu visibility of Coding Plan providers converges on the provider state in `model-providers.json`:

- `apiKey` means credentials exist locally; it does not necessarily mean Coding Plan entitlement exists.
- `enabled` means whether the provider is currently allowed into the Agent registry and the model menu.
- `systemDisabledReason` means the reason the system disabled it automatically; when `enabled=false` and this field is empty, it means the user disabled it manually.
- The availability of the Z.AI / account provider Coding Plan only validates whether the provider apiKey can successfully access `/api/biz/subscription/list`.
- Whether a Coding Plan subscription already exists is no longer used to system-disable a provider; states such as no subscription, a non-Coding Plan subscription, or an expired subscription are handled by the subscription list and upgrade entry on the details page.
- The Z.AI Start Plan is still validated separately by whether `data.plans` returned by `/api/v1/pixcode-plan/billing/balance?app_version=<PIXCODE_VERSION>` contains an active Start Plan.
- After login, the account provider Start Plan uses the persisted PixCode JWT to validate `/api/v1/pixcode-plan/billing/balance?app_version=<PIXCODE_VERSION>`; as long as JWT authentication succeeds, the entry is enabled. The user can still disable it manually on the settings page.

## System Disable Reasons

- `coding_plan_not_authenticated`: the Z.AI / account provider Start Plan is not logged in or lacks login credentials.
- `coding_plan_not_connected`: the account provider Coding Plan is not connected or lacks authorization credentials.
- `coding_plan_auth_failed`: credentials exist but authentication failed.
- `coding_plan_not_entitled`: Z.AI Start Plan credentials are valid but there is no active Start Plan; the Z.AI / account provider Coding Plan no longer writes this reason for lack of subscription entitlement. The account provider Start Plan no longer uses the active plan field to decide whether it is enabled.

## Automatic Recovery Rules

The system only automatically recovers providers that the system disabled:

- When `enabled=false` and `systemDisabledReason` has a value, a later successful validation may automatically set `enabled=true` and clear the reason.
- When `enabled=false` and `systemDisabledReason` is empty, it is treated as a manual user disable; a later successful validation must not automatically turn it back on.

## Entry State Cache

The Model Providers left-side entry state is written to `~/.pixcode/v2/coding-plan-cache.json`; only entry availability is cached, not status-card details. The cache TTL is 24 hours, used to avoid loading jitter from waiting on Z.AI Start/Coding entitlement queries when opening Model Providers.

Data sources for the cache:

- Z.AI Start Plan: `https://pixcode.uthakkan.in/api/v1/pixcode-plan/billing/balance?app_version=<PIXCODE_VERSION>`, `Authorization: Bearer <pixcodejwttoken>`; entry availability is determined from `data.plans`, and the balance is displayed from `data.balances`.
- A Start Plan balance request must also carry `X-Device-Mid` (from `deviceMid` in `telemetry-state.json`); the server treats it as required, and when it is missing returns `400 {"code":3001,"msg":"parameter error"}`. The client then judges the state as `unknown` and hides the Start Plan entry. The desktop host, the remote `pixcode-server`, and the CLI must all ensure that the host machine's `deviceMid` exists before the first query; see `docs/pixcode-endpoint-device-mid-header.md`.
- account provider Start Plan: during the account provider OAuth callback stage, `tokenByAuthCode` is no longer called; instead, the one-time callback `code/state/redirect_uri` and `provider: "account-provider"` are used directly to call `https://pixcode.uthakkan.in/api/v1/oauth/token` to persist the PixCode JWT. Enablement validation and balance queries only read `pixcodejwttoken` and access `https://pixcode.uthakkan.in/api/v1/pixcode-plan/billing/balance?app_version=<PIXCODE_VERSION>` with `Authorization: Bearer <pixcodejwttoken>`.
- Z.AI Coding Plan: `https://api.z.ai/api/biz/subscription/list`
- account provider Coding Plan: the current environment's account provider API primary domain + `/api/biz/subscription/list`; production is `https://account-provider.cn`, and `PIXCODE_ENV=test` is `https://account-provider.cn`

Automatic refresh timing:

- After the App starts, a background stale refresh; it runs only when a Coding Plan provider already exists locally and does not block startup.
- After `modelProviderService.getAll()` completes preset synchronization, a background stale refresh; it does not block the Model Providers first screen.

Forced refresh timing:

- OAuth login or re-login succeeds.
- After the App starts and restores the local login state.
- Clicking connect or refresh Coding Plan on the settings page.
- A refresh triggered after a purchase or upgrade completes.
- On logout, unlink, or clear API key, the unavailable state is written immediately.

When an interface fails or returns an unknown state, the old cache is not overwritten. The input-box model menu does not directly request entitlement interfaces; it only consumes the provider's `enabled`, endpoint, model, and local state.

Status-card details keep their current behavior and are not written to this persistent cache:

- Z.AI / account provider Start Plan balance: `https://pixcode.uthakkan.in/api/v1/pixcode-plan/billing/balance?app_version=<PIXCODE_VERSION>`; the same response carries both `plans` and `balances`, and the deprecated `billing/current` must not be requested first.
- Z.AI / account provider quota: `/api/monitor/usage/quota/limit`

## Z.AI / account provider Dual-Entry Display

The Z.AI Coding Plan and the Z.AI Start Plan are displayed in parallel in Model Providers:

- `Z.AI - Coding Plan` uses the provider apiKey to access `/api/biz/subscription/list`; as long as the interface business call succeeds, it stays enabled.
- `Z.AI - Start Plan` uses the PixCode JWT to access the Start Plan billing balance interface; it may be automatically enabled only when `data.plans` contains an active Start Plan.

The account provider Coding Plan and the account provider Start Plan use the same entry semantics:

- `account provider - Coding Plan` uses the provider apiKey to access the current environment's account provider API primary domain + `/api/biz/subscription/list`.
- `account provider- Coding Plan` uses the PixCode JWT persisted during the account provider OAuth callback stage, and like Z.AI Start/Coding uses `Bearer <pixcodejwttoken>` to access the Start Plan billing balance interface; the enabled state is based on successful JWT authentication, and no longer exchanges the account provider access token a second time during the balance query stage.
