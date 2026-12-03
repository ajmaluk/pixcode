# SSH Host Key Verification Specification

## Status

- Decision: accepted for the `packages/server` SSH backend.
- Scope: server-side SSH connections created by `packages/server/src/remote/create-backend.ts`.
- UI follow-up: a user confirmation flow for trust resets is explicitly out of scope for this change.

## Background

`packages/server/src/remote/sshAuth.ts` previously built the ssh2 `ConnectConfig` without a
`hostVerifier`. ssh2 therefore accepted any server host key, so a network attacker or a spoofed
server could impersonate a remote device and receive credentials. The shared error mapping already
contained a `remote-host-key-changed` code and the UI already rendered copy for it, but nothing in
the product produced that code.

## Product rules

1. Every SSH connection created by the server backend must verify the server host key before user
   authentication starts. Verification is fail-closed: if the local trust store cannot be read or
   written, the connection is refused and no credentials are sent.
2. Trust on first use (TOFU): the first host key observed for an endpoint identity is accepted only
   after its SHA-256 fingerprint has been durably persisted. Persistence happens inside the ssh2
   `hostVerifier` callback, which runs during key exchange and before authentication.
3. Subsequent connections must match the persisted fingerprint exactly. A mismatch is rejected with
   the public error code `remote-host-key-changed`, is never auto-updated, and is never treated as a
   new first use.
4. A malformed or unsupported trust store fails closed. It must not be silently replaced with an
   empty store, because that would turn a corrupted store into silent TOFU acceptance.
5. The trust decision is local to the server process. It does not consult OpenSSH `known_hosts`, and
   it does not import host certificates. Those can be added later without changing this contract.
6. Host key identity is independent of the authentication method. Changing between a password, a
   private key, and an SSH agent for the same endpoint must not create a new trust record or hide a
   changed host key.

## Identity

The trust record key is built from the normalized endpoint and account:

- host: trimmed and lowercased (DNS names are case-insensitive)
- port: default `22` when omitted
- username: trimmed, case preserved (remote accounts are case-sensitive)

The key is a JSON array with a version prefix, matching the collision-safe style of
`buildSshRemoteHostKey` in `packages/shared/src/remoteSshHostKey.ts`:

```text
["ssh-host-key:v1", "<lowercase host>", <port>, "<username>"]
```

Auth kind and private key path are deliberately excluded: the host key belongs to the server
endpoint, and including them would let an auth-method change bypass changed-key detection.

## Fingerprint

The verifier receives the raw SSH host key buffer from ssh2. The fingerprint is:

```text
SHA256:<base64(sha256(host key bytes)) without trailing "=">
```

This is the OpenSSH SHA-256 fingerprint format. No secret or credential is written to the store or
to logs.

## Storage owner and layout

- Owner: the `packages/server` process that creates the SSH backend. `sshAuth.ts` is the only module
  that reads or writes the trust file; `createRemoteBackend` resolves the single path.
- Path: `<appConfigDir>/remote-ssh-known-host-keys.json`, where `appConfigDir` is the existing
  `getAppConfigDir()` app-data utility (`{dataBaseDir}/.pixcode/v2` by default). No new path format is
  introduced.
- Permissions: file mode `0600`.
- Write path: `atomicWritePrivateTextFile` from `@pixcode/shared/node`, which writes a `0600` temp
  file and renames it into place. Read-modify-write sequences are serialized with `withFileLock`, so
  two connection attempts cannot overwrite each other's first-use record.
- File shape:

```json
{
  "version": 1,
  "hosts": {
    "[\"ssh-host-key:v1\",\"example.com\",22,\"alice\"]": {
      "fingerprint": "SHA256:..."
    }
  }
}
```

The file is rewritten from the parsed map, so unknown top-level fields are dropped; unknown host
entries from other identities are preserved.

## Event order

```text
ensureConnected
  -> ssh2 TCP + key exchange
  -> hostVerifier(raw host key)
       -> read store (no lock for read)
       -> matching entry --------------------------> verify(true) -> auth -> ready
       -> no entry -> acquire file lock
                        -> re-read store
                        -> entry appeared: compare -> verify(true|false)
                        -> still absent: atomic 0600 write -> verify(true)
       -> mismatch --------------------------------> remember failure -> verify(false)
       -> store read/write/parse failure ----------> remember failure -> verify(false)
  -> ssh2 emits "Host denied (verification failed)" (level: handshake)
  -> normalizeSSHConnectError returns the remembered error
       -> changed-key error carries code "remote-host-key-changed"
       -> store error is a generic connection failure
  -> no credentials are sent
```

The failure is remembered per connection attempt because ssh2 discards the verifier's reason and
emits only a generic handshake error. The remembered state is cleared before each connect attempt.
A verified host key is not remembered beyond the connection; every new connection re-verifies.

## Interfaces

`packages/server/src/remote/sshAuth.ts` exports:

- `computeSSHHostKeyFingerprint(hostKey: Buffer): string`
- `buildSSHHostKeyIdentity(target: { host; port?; username }): string`
- `verifySSHHostKey(options: { filePath; host; port?; username; hostKey: Buffer }): Promise<result>`
- `createSSHHostKeyVerifier(options): HostVerifier` for ssh2

`buildSSHConnectConfig` requires `knownHostKeysFilePath` and
`onHostKeyVerificationFailure`, so the production path cannot accidentally omit verification.

`packages/server/src/remote/create-backend.ts` passes
`join(getAppConfigDir(), SSH_KNOWN_HOST_KEYS_FILE_NAME)`.

## Acceptance scenarios

| Scenario                                                   | Expected result                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| First connection to an unknown endpoint                    | Fingerprint persisted with mode 0600, verifier permits the connection                                                    |
| Reconnect with the same key                                | Existing fingerprint matches, no write, verifier permits the connection                                                  |
| Same endpoint presents a different key                     | Verification returns `changed`, ssh2 is denied, error code is `remote-host-key-changed`, stored fingerprint is unchanged |
| Same endpoint, different auth method                       | Same trust record is used; a changed key is still rejected                                                               |
| Trust file contains invalid JSON or an unsupported version | Connection is refused before authentication; file is not replaced                                                        |
| Trust file cannot be written                               | Connection is refused; no credentials are sent                                                                           |
| Two first-use connections race                             | File lock serializes the write; both observe a consistent record                                                         |

Regression tests live in `packages/server/test/sshHostKeyVerification.test.ts` and use temporary
directories.

## Non-goals and remaining risks

- No UI confirmation/reset flow is implemented in this change. Users must verify the new fingerprint
  out of band and remove the stale entry manually before reconnecting.
- TOFU cannot protect the very first connection; an attacker present only on first use is trusted.
  This is the accepted trade-off for unattended desktop/remote connections.
- The trust file is protected by file permissions, not by encryption. A local attacker who can read
  or modify the app-data directory can also modify the trust record.
- Host certificates, hashed host names, and OpenSSH `known_hosts` interoperability are not
  implemented.
