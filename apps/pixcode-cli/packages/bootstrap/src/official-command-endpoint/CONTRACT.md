# cli-official-command-endpoint

Official plugin commands (currently only pixcode-site) call pixcode-server, but cannot hold user credentials (PixCode Sites Technical Solution 5.8). The agent process starts a local HTTP endpoint (POSIX is UDS in a private directory, Windows is a named pipe), and injects the address and the random token of each session into the command process of the session via `PIXCODE_OFFICIAL_ENDPOINT` / `PIXCODE_OFFICIAL_ENDPOINT_TOKEN`.

```text
CLI ──token──▶ Endpoint ──Recognize session, only release /api/v1/sites/*──▶ Host now gets the identity header (consumer=plugin-command)
                 └──▶ Supplement the identity header and X-PixCode-App-Version, stream forward pixcode-server ──▶ Stream the response back as is
```

Invariants:

- The environment package must retain all the capabilities of the underlying execution port, including adb path resolution (without triggering environment injection), Bash background life cycle and background waiting outside the ExecutionPort interface; both explicit background and timeout background are injected into the same session environment, and will not be exposed when the underlying layer does not support a certain capability. Execution options, return values, and errors are passed unchanged, and background state is managed only by the original executor.
- The identity header will only appear in the memory of this forwarding, and will not be cached, saved to disk, env, or logged; the credential headers brought by the client will be discarded.
- The token is only recognized as issued by this endpoint and is stable according to the session; all are invalid after `close`. Token leakage can only adjust the released interface while the agent is alive, and the JWT cannot be obtained.
- If the endpoint itself fails, use 2007 plus `X-PixCode-Official-Endpoint-Error`; when there is no identity, return 401 without response body, consistent with pixcode-server.
- When receiving `POST /api/v1/sites/{siteId}/deployments`, the endpoint first calls back the observer of the session, then takes the identity and forwards it without looking at the result; create-app plays `site_deploy` accordingly (docs/design/v2/model/session-features-header.md).

Intersection with other modules: The trusted verification and credential resolution of the identity header is on the host (`pixcodeAgentService` and `officialMcpCredentials`). This module only calls `interaction/requestOfficialMcpAuthHeaders`.
