# voice-input-service

The native Host service of Composer voice input (`docs/chat/composer-voice-input.md`): apply for a realtime ASR ticket to pixcode-server, use WebSocket to forward the PCM16 audio collected by the renderer, and convert the recognition event into `VoiceInputEvent`.

- `IVoiceInputService` (channel `voice-input`): `start`, `sendAudio`, `finish`, `cancel`, the result is emitted via `onEvent` `started` / `result` / `completed` / `error`.
- `createVoiceInputService({ apiClient, getToken, resolveOrigin })` (`node.ts`): The ticket request goes to `NodeApiClient` (with `pixcodejwttoken`, 401 is handled by the global login failure process); WebSocket is implemented natively with Node, without the `Origin` header.

Invariants:

- The only data source is the current session; there is only one session at a time, and the new `start` cancels the old session. Callbacks and events from old sessions are discarded directly.
- Each attempt emits at most one final event (`completed` or `error`); no event will be emitted after `cancel`.
- There is no client timeout, relying on the server start / idle / finish timeout.
- Logs do not record recognized text, audio, tickets and JWT.
- Only the desktop base connection is exposed to the renderer, and does not enter the remote workspace RPC contract and mobile phone whitelist.
