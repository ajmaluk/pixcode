# App Control Reverse RPC

`appControlProtocol` defines twelve dedicated methods, each with strict input/result schemas. The model only fills in input; `callerSessionId` and `callId` are injected by the CLI tool runtime context, and Host must verify session identity and authorization via the actual active connection rather than treating wire fields themselves as permissions.

Success is `{ ok: true, result }`, and domain rejection is `{ ok: false, error: { code, message } }`. No arbitrary service/method executor is provided; App/CLI references are isolated by their respective discriminated schemas.

`appControl/cancel` only cancels in-flight calls and pending subscriptions for the same calling session without stopping target execution. Requests and replies follow the existing CLI `requestClient` reverse RPC; normal model input is not allowed to swap tool sets or self-report bypass.
