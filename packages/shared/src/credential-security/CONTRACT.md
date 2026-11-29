# Credential security

Shared asynchronous encryption adapter for the backend; used with the same format across Desktop, Host, CLI, and Provisioning.
The public surface is `module.ts`; system keyring ports must not enter the frontend or general RPC. The default random key is stored in the OS credential store;
Linux must use persistent Secret Service. Explicit environment keys are used for managed headless environments.
Legacy decoding is only for migration and explicit tests; v2 is written by default. Store unavailability and missing keys must not be classified as expired login.
File locks, atomic group updates, and disk writes remain the responsibility of the caller's existing credential container.
Within the same process and normalized credential path, the default system key loading result is shared, including failures; after a failure, unlock and restart
to retry—background requests do not automatically re-trigger system authorization. Explicit `KeyStore` injection is isolated per instance. This cache never caches
credential files, account profiles, or login tokens, never transfers master keys across processes, and never alters system authorization policy.
On Desktop, Main holds exclusive ownership of the system store; Host and built-in CLI delegate single encrypt/decrypt operations over an established private channel.
Requests do not accept directory arguments because the bound directory is determined by Main; closing the channel rejects pending items and ignores late responses.
Only controlled error classifications are returned, and message payloads are never logged. Standalone CLI / standalone server retain local ownership.
Spec: `docs/plans/2026-10-29-system-credential-storage.md`.

Server calls `initialize` on the system cipher before opening services. Headless environments can explicitly mount
`PIXCODE_CREDENTIAL_SECRET_FILE` (32–4096 bytes, raw bytes, never combined with a direct environment key),
passing only the file path without writing file contents to env or logs. Missing or unreadable backends prevent Server readiness.
v1 decoding remains compatible with Desktop raw strings, CLI trimming, and legacy default derivation rules; v2 preserves raw key semantics.
The bridge protocol rate-limits by plaintext UTF-8 bytes and ciphertext expansion; each correlatable reply succeeds or rejects once,
and invalid replies or oversized outputs must never leave pending entries or hold the credential file lock.

`createServerCredentialCipher` is used only for Server startup: explicit configuration takes priority, otherwise it detects
a private `credential-secret` file already created in the credential directory. When no backend is available, the error includes
the remote config location and reconnect instructions. Desktop Main continues to use `createSystemCredentialCipher`.

`prepareServerCredentialStorage` is explicitly called only by Desktop's remote launch command, returns `void`, and never transmits
keys. Explicit configs, existing convention files, or v2 data are left untouched; otherwise it atomically and exclusively publishes
a 0600 random key file in that data root following the credential lock -> keyring lock order. Failures propagate instead of publishing ready.
Standalone Server without prepare arguments continues following explicit config / system store rules.

`prepareServerCredentialFile` is the entrypoint for the Server prepare command and returns the credential file Server should use.
When the shared store (shared with a local Desktop on the same machine) is pinned to `os`, it creates a Server-owned directory and prepares the key there;
when an explicit key is configured and the shared store already has `enc:v2:env:`, it keeps the shared store; otherwise it follows
`prepareServerCredentialStorage` rules on the shared store. Decisions happen under the shared store's credential lock -> keyring lock.
The owned directory and its `credential-secret` are published atomically via temporary directory rename so directory existence implies key readiness.
`resolveServerCredentialFile` only reads that same fact (whether the owned directory exists) for Core startup
without creating directories or keys; only `ENOENT` counts as absent, while other errors and non-directories throw. `readAssignedCredentialsFile` reads process-injected `PIXCODE_CREDENTIALS_FILE`:
empty values are treated as unset, and non-absolute paths fail immediately. Only Source Server Core writes this variable; Desktop Main
strips any inherited value at startup, and Desktop Main, Host, and Agent never use it.

Default source resolution for a credential directory is owned solely by `createSystemCredentialCipher`; Server and standalone CLI
both discover private `credential-secret` files. When the system store initializes successfully, it atomically writes
`credential-source` (content `os` only, no key) inside the same keyring lock to pin the source to OS; prepare flows seeing this marker
must not create another file key. Existing `v2:os` records also pin to OS, and source/key failures never fall back to other sources.
Explicit environment configuration still takes priority; source selection and system key loading share a single in-process Promise.
Cached keys belong to the recovery generation at load time: if the generation changes on cache hit, the cache is discarded and reloaded
under the keyring lock. Load failures remain cached until process exit.

`createLegacyServerCredentialCipher` is used only for update-candidate Cores managed by legacy Supervisors: it refuses to start if v2
already exists, and when only v1 exists it keeps legacy encrypt/decrypt without migrating. Normal Server and standalone CLI never select this mode.
This compatibility path reuses managed key resolution, accepting explicit values, explicit files, and private convention files. Writes continue using
the historical key that authenticates existing v1 data; a newly prepared random file must not preemptively replace old fallback/trim keys.

`enablePrivateFileKeyFallback` is called only by Desktop Main (all platforms) before first credential access and returns whether it took effect;
it has no effect once a key load result already exists. When enabled, if system store access fails inside the keyring lock and the directory is unbound
(no `credential-source`, no v2 ciphertext, no private file), it exclusively publishes a 0600 `credential-secret` and
uses it. Bound directories do not switch during that request; when a failure is already cached with stage `read`, `missing`, `invalid`, or
`managed`, background re-verification and automatic reset run under "credential file lock -> keyring lock": when clearing is needed, the original file is backed up
(kept permanently); every reset advances the recovery generation (even when only unbinding); when clearing is needed, an empty store is written;
`credential-source` is removed, broken `credential-secret` files are moved aside for `managed`, and finally the failure cache for that path is cleared.
`load` only refers to native keyring module import failure and does not trigger reset; if the module loaded and creating the entry object failed, it is classified as `read`. `onReset` reports `reset`, `skipped`, or `failed` after each reset. Standalone CLI and Server
do not enable it. See "Desktop private file key fallback and auto-reset" in the spec above.

`writeCredentialRecordLocked` is the single write entrypoint for credential containers (shared by Host credential service and CLI storage);
callers must hold the credential file lock. Newly produced `enc:v2:os` ciphertexts require `credential-source` to be `os`, otherwise the write
is rejected with `CREDENTIAL_SECURE_STORAGE_UNAVAILABLE` without writing to disk. Existing values and `env` ciphertexts on disk are not checked.
Callers that encrypt before writing to disk must acquire a recovery generation via `withCredentialGeneration` before encrypting, guarded by the
in-lock generation barrier until disk write: if a reset or corruption recovery happens in between, the write is rejected with `PIXCODE_CREDENTIAL_STORE_CHANGED` without writing,
and the caller retries against the current store. This rule is independent of which process performed encryption (including encryption by Main via the credential bridge). The scope covers only encryption and in-lock
disk writes; post-commit change notifications must run outside the scope so background listeners do not inherit the current request's generation.

When default key loading fails, `CREDENTIAL_SECURE_STORAGE_UNAVAILABLE` carries a controlled `diagnostic`
(`stage`, optional `errorCode`, optional `osCode`) with no keys, paths, or native error messages.
`observeCredentialKeyFailures` registers a process-level observer called once per default key load failure
at the same time as failure caching; explicit `KeyStore` injections do not notify. Desktop Main logs a warning on all platforms.
Diagnostics never cross the credential bridge. See "Key load failure diagnostics" in the spec above.
