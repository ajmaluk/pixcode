# desktop-microphone-access

Composer Voice Input (`docs/chat/composer-voice-input.md`) In the system permissions section of the Main process: Check/request microphone system permissions, macOS reauthorization, open system settings page.

Invariants:

- Only open the fixed system setting addresses listed in this module; the renderer can only select `privacy` or `sound`, and cannot pass the URL.
- Only call `askForMediaAccess` when macOS is `not-determined`; Windows returns `unsupported` when it cannot be determined and gives it to the real result of `getUserMedia`.
- Linux does not have a unified system setting address, `openSettings` returns `false`.
- Reauthorization only executes `/usr/bin/tccutil reset Microphone <current App bundle id>`,bundle id Read from running App of Info.plist,renderer Parameters cannot be passed. Development version (unpackaged) skip tccutil.
- Whether a restart is required after reset is determined by the status after reset (still `denied` → `restart-required`), and no timing judgment is made.
- No reset when already `granted`; reset requests arriving at the same time are merged into the same one in the main process, and tccutil is not executed concurrently.
