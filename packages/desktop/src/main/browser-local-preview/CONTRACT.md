# Built-in browser local preview

Only serves the built-in browser partition. main converts local HTML navigation initiated by a trusted host into a signed directory address,
The protocol handler verifies the signature of each resource request, checks the real path, and verifies the file identity with the opened handle (rejecting multi-link files). The original file request is always rejected.

- The signing key only exists in the current main process and is not persisted; consistent with the existing behavior of clearing the label on a complete exit.
- One origin per directory; directory signatures cannot be used by a page to authorize another directory.
- All IO asynchronous; guest navigation sequence number prevents old IO results from overwriting new navigation.
- Start the entry once and install it; IPC only accepts navigation from the host's main frame to its own browser guest.
- shared only provides protocol name, platform port and display URL decoding; decoding does not have authorization semantics.

Specifications: [Local HTML Preview](../../../../../docs/browser-use/local-html-preview.md).
