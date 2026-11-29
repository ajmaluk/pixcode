# 03: This is Docker Far End E2E runner

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Developer on his own machine (currently Apple Silicon Mac, also supporting Linux), completing the following three steps with a command, without the need for a dedicated Linux server, VPN, Xvfb or code sync:

1. **Playing Linux Remote Package**: Execute `PIXCODE_ENV=test pnpm prepare:remote-assets:linux`, only build `linux-x64` and `linux-arm64`. I'll see you then. [Bootstrap command](../../bootstrap.md).
2. ** New Linux container simulation remote machine**: reuse existing `pixcode-remote-ssh` Sshd+ `dev` User), Port bound only `127.0.0.1`, set the random password.
3. ♪ Run E2E\*\*: This machine starts wdio running specified spec. Electron. SSH Connect the container, install the Linux package of the corresponding structure in the container, at the real far end pixcode-server (a) Performing up-to-date operations; An example of an assertion is used to read the documents in the container.

The container is removed at the end of the operation, and also when failure or interruption occurs. Data Sync All E2E All run through it.

**Blocked by:** None (can start immediately).

```text
Development machine (native machine)
 ├─ ① PIXCODE_ENV=test pnpm prepare:remote-assets:linux
 │ └─ mock-cdn/releases/<version>/: descriptor (only Linux targets are listed) + linux-x64, linux-arm64 packages
 │ + runner build credentials (PIXCODE_ENV=test, source code fingerprint)
 ├─ ② docker: Create a new Linux container pixcode-remote-ssh:test (the architecture follows the Docker host, Apple Silicon is linux/arm64)
 └─ ③ wdio --spec (states that only Linux targets are required)
        ├─ Electron (PIXCODE_ENV=test, runs natively on this machine, does not support Xvfb on non-Linux systems)
        │ └─ SSH ──▶ 127.0.0.1:<This fixed port> ──▶ Container: Install the Linux package and start the remote pixcode-server
        └─ Assertion ── docker exec ──▶ In the container /home/dev/.pixcode
end/fail/break → delete container
```

## Acceptance criteria

### Play Linux Remote Package

- [x] Runner. `PIXCODE_ENV=test pnpm prepare:remote-assets:linux` Pack up, don't call the whole platform. `prepare:remote-assets`.
- [x] Default to repack each run. This is only possible if the construction certificate is accompanied by proof that the "product is a test construction" and "source code is consistent with this". Unprovenly, always recreated, avoiding misuse of development packages or old source packages.
- [x] Runner says to Wdio, "This only needs Linux targets."After the statement, the remote resource readiness judgement for wdio is changed to read descriptor and confirm that it is listed `linux-x64` and `linux-arm64` And the corresponding package exists. Call Linux portal if missing (`PIXCODE_ENV=test`) Do not call the entire platform portal.
- [x] In the absence of this statement (server queue, CI), Wdio ' s readiness and automatic preparation remain unchanged.

### Linux Container

- [x] Automatically constructs mirrors when they do not exist and reuses them directly when they exist. The mirror definition is the same as the server Halness, and does not copy the second Dockerfile.
- [x] (a) A single suffix of the name of the container and the existing e2e label at each time a new container is run; It's not gonna interfere with each other on multiple occasions.
- [x] Each container sets a random password. The password is transmitted to wdio only through an environment variable, not to write to a file, and is dissensitized in the log.
- [x] The host port is fixed in this operation and the container is not changed after stop / start. Provides help for offline and recovery of equipment to simulate breaklines.
- [x] Provides docker exec helper to access documents and directories in containers for example, modify permissions to inject failure, etc.

### Run E2E

- [x] A single command can run against one or more specs; Unspecified error in usage given without spec, not default full run.
- [x] Injecting. `PIXCODE_E2E_SSH_*` Environmental variables are consistent with the server runner: host, port, username, password, workspace path(s), container. The example does not need to distinguish between running on this machine or on a server.
- [x] Non-Linux system directly starts wdio, without Xvfb; Use the existing Xvfb package when Linux has no graphic environment.
- [x] Delete this container at the end of operation, failure or interruption (Ctrl+C); Residual label packagings may be cleaned up by a single order.
- [x] Docker fails when it is not installed or started, depends on it not installed, and gives readable reasons, without entering packing or wdio.

### Boundaries and Documents

- [x] Not dependent VPN, a true account number or model to re-launch the tunnel; The use of these capabilities remains in the server queue, and Ben Runner is not committed to supporting them.
- [x] Do Not Change Server Queue `run-queue` / `run-all-remote` Current behaviour.
- [x] In Harness. README It states the following:
  - Usage, and what each of the three steps does;
  - Prefix: Docker Desktop has been started and relies on installed;
  - Limit: Co-ming simulation, not supported by Windows developers;
  - Run away. E2E , the release directory is followed by a test package; Back `pnpm dev:desktop` Before, we need to re-execut. `pnpm prepare:remote-assets:linux`(Default protection).
- [x] The test is completed and the code is changed.

## Verification

- Single measure:
  - The only way to get a decision on Linux's target is if you can pass the "Linux" model.
  - In the "Linux" mode, the entire platform portal will never be called. (a) The act remains unchanged if no declaration is made;
  - Incoming during packing `PIXCODE_ENV=test`; Builds a certificate that shows a process or source change to be rebuilt;
  - Environmental variables injected, password dissensitized, non-Linux without Xvfb, Docker unusable error reporting, clean-up logic (using fake docker and pnpm implementers).
- This machine (Apple Silicon Mac, the current version of which has not yet been published):
  - Run an existing runner. SSH Remote use example, for example SSH (a) Examples of connections for P0;
  - Confirms that only Linux has two packages, and that no darwin packages have been built; The packaging is linux/arm64 It's installed. `linux-arm64` Packages; (a) Be adopted by example; (b) No residual containers after operation;
  - Run again to confirm that the existing package is used when the source code remains unchanged; Press Ctrl+C to confirm that the container has been deleted.
