# Feedback New API Migration Spec

## Background

The feedback service migrates from the old standalone feedback-domain API to the new PixCode Server API:

- Old API: `https://feedback.example.invalid/v1/tickets`
- Production new API: `https://pixcode.uthakkan.in/api/v1/feedback/*`
- Test new API: `https://pixcode.uthakkan.in/api/v1/feedback/*`

The UI and RPC service interfaces are not expanded for now, and `IFeedbackService` continues to expose the existing create, list, detail, comment, and attachment-upload capabilities to the UI. The migration converges only in the services layer's HTTP protocol, authentication, and field mapping.

The default feedback API base must follow the unified PixCode endpoint resolver:

- When `PIXCODE_ENV=production` or unset, the default is `https://pixcode.uthakkan.in/api/v1`.
- When `PIXCODE_ENV=test`, the default is `https://pixcode.uthakkan.in/api/v1`.
- Unified endpoint overrides such as `PIXCODE_BASE_URL`, `PIXCODE_TEST_BASE_URL`, and `PIXCODE_PRODUCTION_BASE_URL` continue to take effect.
- `PIXCODE_FEEDBACK_API_BASE` or an explicitly passed `apiBaseUrl` serves only as a manual override and has higher priority than environment defaults.

Feedback API HTTP egress must converge through the services layer's unified `ApiClient` and must not directly call global `fetch`. The unified `ApiClient` is responsible for PixCode Server endpoint rewriting, `x-request-id`, and common-parameter injection in `buildPixCodeSourceHeaders()`; the feedback module only overlays the headers and request body specific to its own API on that basis. In this way, when PixCode Server common parameters are added later, only the unified API client/source headers need modification, without adding fields module by module.

## New API Contract

All feedback API responses are unified as:

```json
{
  "code": 0,
  "msg": "ok",
  "data": {}
}
```

`code !== 0` or a non-2xx HTTP status is treated as failure; the error message preferentially uses `msg`, then the response body. Business failures retain the server `code`, and the services layer uses it to identify an invalid access token (`3601`).

Core APIs:

- `POST /feedback/access-token`: issues an anonymous access token for a not-logged-in client and does not require login.
- `POST /feedback/ticket`: creates a feedback ticket.
- `GET /feedback/ticket`: queries the ticket list for the current identity.
- `GET /feedback/ticket/{ticket_id}`: queries ticket details.
- `POST /feedback/ticket/{ticket_id}/message`: appends a message.
- `POST /feedback/attachment/upload-credential`: obtains OSS form direct-upload credentials.

Except for the issuance API, the above APIs use Bearer JWT for logged-in users and `X-Feedback-AccessToken` for not-logged-in users.

## Authentication and Anonymous Identity

A not-logged-in user's feedback identity is the server-issued access token. device_mid appears in common request headers, logs, and the remote-control device list, and cannot serve as an access credential.

- The access token is stored in the services unified credential storage (`credentials.json`, encrypted), with key `zcodefeedbackaccesstoken`, protected at the same level as `pixcodejwttoken`.
- It is requested only at the first anonymous submission. Merely viewing the list or details, or being logged in, does not request it.
- One access token is one anonymous identity. After local credentials are lost, previous anonymous feedback cannot be recovered; after login, feedback from the anonymous period is also not visible. Login does not delete the access token, and after logout, feedback from the anonymous period becomes visible again.
- Anonymous feedback submitted with device_mid before the upgrade no longer appears in the new client's list; the old local cache `tickets.json` is no longer read and is not specially cleaned up.

Request header rules:

- Feedback requests are sent through the unified `ApiClient` and automatically carry PixCode Server common parameters, such as `User-Agent`, `HTTP-Referer`, `X-PixCode-App-Version`, `X-Platform`, `X-Release-Channel`, `X-Client-Language`, `X-Client-Timezone`, `X-Os-Category`, `X-Os-Version`, `X-Device-Mid`, and `x-request-id`. The server records the ticket device from `X-Device-Mid` in the common parameters for device-dimension statistics.
- When logged in (local credentials contain `pixcodejwttoken`), only `Authorization: Bearer <token>` is sent.
- When not logged in, only `X-Feedback-AccessToken: <access token>` is sent.
- When not logged in and there is no local access token: the list returns empty directly without requesting the server; details, message append, and attachment upload error directly. A credential-less request must not be sent, otherwise the server would use old-version authentication based on `X-Device-Mid` in the common parameters.
- The feedback module no longer separately handles device_mid: it does not read the host deviceMid, does not itself send `X-Device-Mid`, and the creation request body does not include `device_mid`.
- It no longer sends `X-Feedback-Client-Id` and `X-Feedback-Account-Id`, which the old API used.

The list is uniformly based on server `GET /feedback/ticket`; neither logged-in nor anonymous mode maintains a local ticket cache.

### Issuance and Concurrency

Issuance is the first request segment of anonymous ticket creation and belongs to that creation:

- When there is no local access token, each anonymous creation issues separately and is not merged into a shared in-process request. A shared request belongs to no creation: when issuance hangs, cancellation can only abort the creation itself, and later submissions would still reuse the same hanging request.
- Issuance and ticket creation use the same 30-second timeout and abort together with user cancellation. When issuance fails, times out, or is canceled, this submission ends and no value is saved; the next submission issues again.
- After successful issuance, it is saved immediately. If cancellation happens afterward, no ticket is created this time, and the saved access token is retained for reuse by the next submission.

Multiple submissions within the same Host process, as well as Host processes of multiple windows, may all make their first anonymous submission at the same time:

```text
 Submission A                credentials.json (inside file lock)              Submission B
   │── issue → tA                                                 │── issue → tB
   │── write tA only if absent ─────▶ store tA                                 │
   │                      tA already exists, do not overwrite ◀───── write tB only if absent ─────│
   │                      return tA ──────────────────────────────▶│ discard tB, use tA
   │── create ticket with tA                                             │── create ticket with tA
```

- Concurrent requests all use "write only if absent, use the existing value if present" inside the credential file lock, avoiding a later write overwriting an earlier one and making the earlier writer's ticket inaccessible. An unadopted access token leaves only a server record with no ticket.

### Access Token Invalidation

- The local access token is discarded only when the server returns `3601` (access token format error or not issued). Network errors, timeouts, and other error codes do not discard it.
- When discarding, compare inside the credential file lock: delete only if the local value still equals the rejected value, avoiding accidental deletion of a new value just written by another window.
- When ticket creation receives `3601`, discard it, reapply once, and then retry creation. The server rejected the request at the authentication stage and the ticket has not yet been created, so retrying will not create a duplicate ticket.
- When list, details, message append, and attachment upload receive `3601`, only discard and error, without applying for a new access token: a new access token cannot access old tickets.
- When switching between test/production environments, the other environment's access token receives `3601`, is discarded under the above rules, and is reapplied at the next anonymous submission.

## Field Mapping

When creating a ticket, old UI input maps to the new request:

- `title` -> `title`
- `description` -> `content.description`
- `type` -> `content.function`
- `severity` -> `content.severity`
- `contact` -> `contact`
- `device` -> `environment`

`environment` contains at least:

- `app_version`
- `platform`
- `release_channel`
- `os_category`
- `os_version`

`platform` uses the same system architecture key as `GET /client/configs?platform=...`, such as `darwin-aarch64`, `darwin-x86_64`, and `windows-x86_64`. `os_version` uses the short system release (`node:os.release()`), avoiding the full macOS Darwin kernel string exceeding the backend `feedback_tickets.os_version` length limit.

Extra fields in the device snapshot are written flat in snake_case into `environment` and are no longer nested inside the `device` field. UI-side details still map `environment` back to `FeedbackDeviceInfo`, keeping existing components readable.

Status mapping:

- `submitted` -> `Submitted`
- `closed` -> `Archived`
- Unrecognized status -> `Submitted`

Among these, `Archived` is an internal status value retained by the service layer for compatibility with the existing `FeedbackTicketStatus`; the "My Feedback" list and details display it to users as Chinese "Completed" and English `Completed`, without exposing interface-compatibility naming to users.

The new API has none of the old type/module/assignee/event semantics. The service layer retains UI type compatibility:

- The creation return uses this input's `type`, `module`, and `severity`.
- When the server list has no type, it defaults to `bug`.
- Messages in details map to `comments`, and display system events are generated.

## Attachment Upload

The new API no longer supports the old `attachments:init`, chunk PUT, and `attachments:complete` protocol. The service layer uniformly uses OSS form direct upload:

1. Call `POST /feedback/attachment/upload-credential`, passing `ticket_id`, optional `message_id`, `file_name`, and `size`.
2. Use the returned OSS `host`, `path`, policy, signature, and callback information to construct a `multipart/form-data` form.
3. Place the file field last in the form for upload, and report upload progress to the UI.
4. After OSS returns 2xx, the service layer constructs a `FeedbackAttachment` from the current file information and returns it.

Upload cancellation continues to interrupt the current OSS request through `AbortController` and throws `FeedbackUploadCanceledError`.

When the feedback form uploads diagnostic logs by default, it still uses the complete archive flow, but archive content covers only logs and lightweight configuration needed for feedback localization. The log attachment client precheck limit is 1GB; to avoid archive bloat from uploading high-frequency protocol streams or plugin caches, the full archive excludes:

- `dev`
- `sessions`
- `session-bindings`
- `checkpoints`
- `repo-snapshots`
- `repo-wiki`

Among these, `repo-snapshots` / `repo-wiki` are historical data directories of the retired Repo snapshot upload and Repo Wiki features: upgraded user data roots may still contain residue (snapshot encrypted packages can reach GB scale, and Wiki body text contains repository paths and reference information), so the archive privacy boundary for retired features must continue to take effect.

## Network Errors and Retry Boundaries

Feedback APIs are issued through Node.js `fetch` / Undici. Network errors must be normalized in the services unified API network error classifier, and callers such as feedback and model connectivity must not each maintain forked error-code lists.

Only connection-establishment-stage errors that can confirm the request has not yet reached the backend may be automatically retried, including:

- `UND_ERR_CONNECT_TIMEOUT`
- `UND_ERR_CONNECT_ERROR`
- `ENOTFOUND`
- `ETIMEDOUT` with clear connection-establishment evidence containing `connection attempts timed out` or `connect ETIMEDOUT`
- `ENETUNREACH`
- `EHOSTUNREACH`
- `ECONNREFUSED`
- `ECONNRESET` clearly occurring before TLS establishment

Ordinary socket disconnection after the request body is sent, user cancellation, business timeout, and HTTP failure must not be automatically retried as connection-establishment errors. Before the backend provides an idempotency-key contract, `POST /feedback/ticket` allows retries only for the above "request has not reached the backend" failures, avoiding duplicate ticket creation when a response is lost.

After retries are exhausted, services logs should retain the redacted target URL, error code, attempt count, and elapsed time. The UI must split prompts and follow-up actions according to whether the ticket has already been created:

- When failure occurs before ticket creation, do not directly display runtime raw messages such as `fetch failed`; instead, prompt the user in the current language to check the network, VPN, or proxy and retry. The submission draft, screenshots, and contact information must continue to be retained, and the user can resubmit in the original form.
- When the ticket has already been created and later materials such as logs fail to upload and enter an error state, do not prompt the user to resubmit the entire form. Background status must clearly prompt "The ticket was created, but uploading later materials failed"; clicking opens the existing ticket directly, avoiding duplicate ticket creation. Screenshots still retain the existing per-attachment degradation semantics: after failure, a system comment is written and submission continues, without changing to overall failure because of this error-routing fix.

## Multi-Client Impact

This migration modifies only the feedback HTTP protocol and credentials in `packages/services`, and does not change:

- The app-agent stdio protocol.
- Task stream, snapshot, queue, and owner command.
- The desktop `desktop-continuous` and mobile remote-control `web-remote-replayable` boundaries.
- Main process, relay, or remote host attachment logic.

Both desktop local and remote windows access the new API through the same feedback service in the host process; the Web/mobile remote-control chain adds no independent Agent runtime or business state.

After Web/mobile switches to a remote workspace, the attachment must explicitly publish the control-end Window Host's feedback service,
because the Source workspace collection does not own the feedback account, device identity, and local diagnostic package. Missing registration cannot be fixed by extending channel timeout,
nor can feedback be routed to Source credentials. For regression, see MRS01 in the remote-control architecture.

## Verification

Must cover:

- Ticket creation goes through `/feedback/ticket`; the request body contains `content` and `environment` and does not contain `device_mid`; logged-in mode sends only Bearer JWT, and not-logged-in mode sends only `X-Feedback-AccessToken`.
- Feedback API requests must be issued through the injected unified `ApiClient` and cannot bypass common-parameter convergence to directly call global `fetch`; the server records the ticket device from common-parameter `X-Device-Mid`.
- At the first not-logged-in creation, an access token is issued and encrypted into credential storage; afterward it is reused without repeated issuance.
- When not logged in and there is no access token, the list returns empty without requesting the server; details, message append, and attachment upload error directly without sending credential-less requests.
- Not-logged-in list, details, message append, and attachment upload all request the server with the access token, and the list displays server results.
- When multiple feedback service instances in the same process or across processes make their first anonymous submission simultaneously, each issues separately and finally uses the same access token.
- When issuance hangs and creation is canceled, this submission ends immediately and the next submission issues again; when issuance does not return within 30 seconds, this submission fails with timeout and the next submission issues again.
- When creation is canceled after successful issuance, no ticket is created, and the access token is retained and reused by the next submission.
- When creation receives `3601`, the local access token is discarded, reissued, and retried once, with reissuance also subject to this creation's timeout and cancellation; when other APIs receive `3601`, only discard; network errors do not discard.
- With JWT, the list calls the server API and maps status.
- Attachments complete through upload credential + OSS form direct upload and support progress and cancellation.
- Retryable failures in the network handshake stage still retry.
- When Undici `UND_ERR_CONNECT_TIMEOUT` fails first and later recovers, automatic retry succeeds.
- After Undici connection-establishment errors fail three consecutive times, retrying stops and the attempt count and error code are recorded.
- After connection-establishment errors are exhausted, the feedback form displays a localized network prompt, does not display raw `fetch failed`, and retains the current description, screenshots, and contact information for user retry.
- When later materials such as logs encounter a network error after ticket creation and enter an error state, a localized "ticket created" prompt is displayed, and the background entry opens the existing ticket rather than reopening the submission form.
- Run `pnpm typecheck` and `pnpm lint` in full.
