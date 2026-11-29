# App Network Request

## Background

App side external operations API We've got it. `ApiClient` The wrong diagnosis will read the back-end response. `x-request-id` / `x-trace-id` / `x-span-id`. However, the exit request does not stabilize the request level ID, and the line screen only relies on the back-end generated ID, which does not allow the local logs, grabs, and service-end entry logs to be linked in advance.

## Objective

- External operations initiated by App HTTP Request Default Carrier `x-request-id`.
- `x-request-id` The value is UUID Strings, each HTTP Request to be generated once.
- Caller has been prominently introduced `x-request-id` / `X-Request-Id` This must be kept to avoid covering the existing link ID on the side of the operation.
- `NodeApiClient` Unified coverage: OAuth, Moder projecter, usage, repo snapshot/wiki Wait. `ApiClient` The link.
- Feedback API Since custom uploads are still available, they also need to be covered API Request, attachment initialization/completion, single upload and log fraction upload request.

## Non-target

- No protocol fields added, no changes `@pixcode/protocol`.
- No, WebSocket, RPC, IPC, SSH, the browser's local resources read and add the header.
- Not imposed on any third party MCP URL Detection, user-configured webhook URL Injecting the header to avoid breaching third-party compatibility or CORS.
- No, I don't. `x-request-id` Writing to the production of the information info log; Recording is only allowed to avoid high frequency requests for logs to be emptied.

## Design

New unified service level

1. Use `Headers` Normalize caller-inbound header, compatible with normal objects, arrays and `Headers` Example.
2. If there's no available `x-request-id`, Call `createUuid()` Generate UUID and write lowercase `x-request-id`.
3. Keeps the original value if the caller has passed into the same name header.

`NodeApiClient.request()` In endpoint rewrite and PixCode Once the source header is merged, then the call is unified. So whether the target is default endpoint, test endpoint or normal external API, the request level ID can be obtained, while the cover rule for source header remains unchanged.

`FeedbackHttpClient` Normal `fetch` Request, `http/https.request` Single upload and log chunk PUT I'm not sure if I'm going to be able to do this. Each of the logs uploaded chunk/attempt It's all independent. HTTP Request, so each generation is independent `x-request-id` allows the backend to request a single failure.

## Authentication

- `NodeApiClient` Single-detected overwrite default generation `x-request-id`, preserves a list id, external initiative, abort does not affect the generation of the header.
- Endpoint rewrite single-detected coverage PixCode The endpoint source heads with `x-request-id` Together, ordinary external requests carry a header.
- `FeedbackHttpClient` Single-covered generic feedback API Log chunk PUT Annex PUT Both. `x-request-id`.
- Following completion, target Vitast and comply with warehouse requirements `pnpm typecheck` and `pnpm lint`.
