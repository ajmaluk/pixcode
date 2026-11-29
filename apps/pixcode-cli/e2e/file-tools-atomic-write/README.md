# File Tools Atomic Write E2E

This harness overrides the real handler of the CLI file tools to the real `NodeFileSystemAdapter` path, with no model dependencies, no network access, and no provider fixtures required.

Cases:

- `write-preserves-executable-mode`: `Write` preserves the execution bit after overwriting the existing `0755` script.
- `edit-preserves-executable-mode`: `Edit` preserves the execution bit after modifying an existing `0755` script.
- `write-rejects-symlink-target`: `Write` refuses to penetrate the symlink when writing the symlink path, and the real target content remains unchanged.

First build the dependent dist from the repo root:

```bash
pnpm --filter @pixcode/contracts build
pnpm --filter @pixcode/shared-types build
pnpm --filter @pixcode/adapters build
pnpm --filter @pixcode/core build
```

Then run:

```bash
node apps/pixcode-cli/e2e/file-tools-atomic-write/run.mjs
```

Windows returns skipped because this case verifies POSIX `0755` mode semantics.
