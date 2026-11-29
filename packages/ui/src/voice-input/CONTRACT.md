# voice-input

Composer voice input UI module (`docs/chat/composer-voice-input.md`).

- `useComposerVoiceInput({ inputApiRef, sessionId, enabled })`: The only owner of the state machine, returns `available`, `state`, `toggle`, `settle(reason)`.
- `VoiceInputButton`: a purely display component; it does not grab the focus of the input box when pressed. tooltip displays `shortcut` (empty string when not allocated).
- `ui/useVoiceInputShortcut.ts`: shortcut key `toggleVoiceInput`. Matches the read effect table; ownership is determined by the caller's `ownsEvent` (SessionPane is routed according to the dialog area); after hitting, focus on the input box first and then call `toggle`, no state is held. "Recognizing" is completely unresponsive; pure Shift character bindings do not match within editable targets.
- `ui/useMicrophonePermissionGuide.ts`: Boot overlay status when macOS/Windows permission is denied (reauthorize, open system settings, restart PixCode, recheck permissions when the window is focused); overlay is rendered by `VoiceInputButton`.
- `adapters/pcmCapture.ts`: getUserMedia + AudioWorklet, output 16kHz mono PCM16, one block every 100ms.
- `domain/voiceInputFailure.ts`: failure classification, silence determination and prompt copy selection, pure function.

Intersection with the editor: The recognition result is written through `LexicalChatInputHandle.setVoiceText`, and `endVoiceText` is called at the end. The speech text node and the last written content are held by the editor handle, and this module does not save the second copy.

Invariants:

- Each attemptId is recorded, and the events and asynchronous callbacks of the old attempts are directly discarded.
- The user modifies the input box (`onUserInputStart` calls `settle("user-input")`), `setVoiceText` returns false, and sends (`await settle("submit")`) are consistent with click stop: send the tail block and finish, waiting for the final result. After the user takes over, the temporary results will no longer be written. The cursor will not be moved when writing the final results. The content appended by the user after the voice text will be retained.
- The wait of `settle` may span session switching and state changes: the caller must verify the target after resuming, and abort when the target changes; when the target has not changed, the latest state must be re-read (Composer hands over to the latest rendered `submit`), and the value in the closure before waiting cannot be inherited.
- Only Escape deletes the voice text; if it fails, switches sessions, and the input box is unavailable (`blocked`), it cancels immediately and keeps the voice text.
- When `blocked` (Composer is disabled or hidden by interactive cards), `toggle` does not respond, buttons are disabled, and shortcut keys are not registered.
- No client timeout, rely on server timeout.
- Available conditions: `platform.microphone` exists, the base connection provides `voiceInputService`, and you are logged in.
- 401 is not prompted in this module and is handled by the global login failure pop-up window.
