import assert from "node:assert/strict";
import { test } from "node:test";

import {
  assertInstalledLockfileSnapshot,
  createPnpmLockfileOnlyEnv,
  createInstallablePackageFilter,
  productionPackages,
  readLockfilePlatformConstraints,
} from "../third-party-npm.mjs";

const LOCKFILE = `lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      sharp:
        specifier: ^0.34.0
        version: 0.34.5

packages:

  '@emnapi/runtime@1.9.2':
    resolution: {integrity: sha512-a}

  '@img/sharp-linux-s390x@0.34.5':
    resolution: {integrity: sha512-b}
    cpu: [s390x]
    os: [linux]
    libc: [glibc]

  '@img/sharp-linuxmusl-x64@0.34.5':
    resolution: {integrity: sha512-c}
    cpu: [x64]
    os: [linux]
    libc: [musl]

  '@img/sharp-wasm32@0.34.5':
    resolution: {integrity: sha512-d}
    cpu: [wasm32]

  fsevents@2.3.3:
    resolution: {integrity: sha512-e}
    os: [darwin]

  not-windows@1.0.0:
    resolution: {integrity: sha512-f}
    os: ['!win32']

snapshots:

  '@img/sharp-wasm32@0.34.5':
    dependencies:
      '@emnapi/runtime': 1.9.2
    cpu: [arm]
`;

const TARGETS = { os: ["darwin", "linux", "win32"], cpu: ["arm64", "x64"], libc: null };

test("Lockmap queries force pnpm lockfile-only mode", () => {
  assert.equal(
    createPnpmLockfileOnlyEnv({ NPM_CONFIG_LOCKFILE_ONLY: "false" }).NPM_CONFIG_LOCKFILE_ONLY,
    "true",
  );
});

test("If the installation snapshot is consistent with the content of the root lockfile, it will pass. Differences in newline style will not count as drift.", () => {
  assert.doesNotThrow(() => assertInstalledLockfileSnapshot("same", "same"));
  // Review CR-03 Regression: Windows autocrlf workspace root lockfile is CRLF, installation snapshot is LF,
  // Must pass if the dependency graph is consistent.
  assert.doesNotThrow(() => assertInstalledLockfileSnapshot("a\r\nb\r\n", "a\nb\n"));
  // True content differences (including differences after normalization) still strictly fail.
  assert.throws(
    () => assertInstalledLockfileSnapshot("current\r\n", "stale\n"),
    /pnpm install --frozen-lockfile/,
  );
});

test("Only the os/cpu/libc constraints of the packages section are read, and the snapshots section is not involved.", () => {
  const constraints = readLockfilePlatformConstraints(LOCKFILE);
  assert.deepEqual(constraints.get("@img/sharp-linux-s390x@0.34.5"), {
    cpu: ["s390x"],
    os: ["linux"],
    libc: ["glibc"],
  });
  assert.deepEqual(constraints.get("@img/sharp-wasm32@0.34.5"), { cpu: ["wasm32"] });
  assert.deepEqual(constraints.get("fsevents@2.3.3"), { os: ["darwin"] });
  assert.deepEqual(constraints.get("not-windows@1.0.0"), { os: ["!win32"] });
  assert.equal(constraints.has("@emnapi/runtime@1.9.2"), false);
});

test("Consistent with pnpm installable rules: non-target cpu/os excluded, libc only participates if host libc is known", () => {
  const constraints = readLockfilePlatformConstraints(LOCKFILE);
  const installable = createInstallablePackageFilter(constraints, TARGETS);
  assert.equal(installable("@img/sharp-linux-s390x", "0.34.5"), false);
  assert.equal(installable("@img/sharp-wasm32", "0.34.5"), false);
  assert.equal(installable("fsevents", "2.3.3"), true);
  // The negation semantics of pnpm: as long as one of the packages is negated on the target platform, the entire package will not be installed.
  assert.equal(installable("not-windows", "1.0.0"), false);
  assert.equal(installable("@img/sharp-linuxmusl-x64", "0.34.5"), true);
  assert.equal(installable("@emnapi/runtime", "1.9.2"), true);

  const glibcHost = createInstallablePackageFilter(constraints, { ...TARGETS, libc: ["glibc"] });
  assert.equal(glibcHost("@img/sharp-linuxmusl-x64", "0.34.5"), false);

  const darwinOnly = createInstallablePackageFilter(constraints, { ...TARGETS, os: ["darwin"] });
  assert.equal(darwinOnly("not-windows", "1.0.0"), true);
  assert.equal(darwinOnly("fsevents", "2.3.3"), true);
  const linuxOnly = createInstallablePackageFilter(constraints, { ...TARGETS, os: ["linux"] });
  assert.equal(linuxOnly("fsevents", "2.3.3"), false);
});

test("Platform packages that cannot be installed and dependencies introduced only through them will not be included in the production map.", () => {
  const constraints = readLockfilePlatformConstraints(LOCKFILE);
  const installable = createInstallablePackageFilter(constraints, TARGETS);
  const wasm = {
    version: "0.34.5",
    dependencies: { "@emnapi/runtime": { version: "1.9.2" } },
  };
  const onlyViaWasm = [
    {
      name: "app",
      dependencies: {
        sharp: {
          version: "0.34.5",
          optionalDependencies: {
            "@img/sharp-wasm32": wasm,
            "@img/sharp-linux-s390x": { version: "0.34.5" },
          },
        },
      },
    },
  ];
  assert.deepEqual([...productionPackages(onlyViaWasm, installable).keys()], ["sharp@0.34.5"]);

  const alsoDirect = [
    { ...onlyViaWasm[0], optionalDependencies: { "@emnapi/runtime": { version: "1.9.2" } } },
  ];
  assert.deepEqual([...productionPackages(alsoDirect, installable).keys()].sort(), [
    "@emnapi/runtime@1.9.2",
    "sharp@0.34.5",
  ]);
});

test("Versions with the peer or patch suffix match the lock file constraints according to the base version", () => {
  const constraints = readLockfilePlatformConstraints(LOCKFILE);
  const installable = createInstallablePackageFilter(constraints, TARGETS);
  assert.equal(installable("@img/sharp-wasm32", "0.34.5(patch_hash=abc)"), false);
});
