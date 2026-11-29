import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const {
  buildAssetUrl,
  selectHostAssets,
  resolveVerifyMirror,
  verifyElectronBuilderBinariesMirror,
} = await import("../verify-electron-builder-binaries-mirror.mjs");

const MANIFEST = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../electron-builder-binaries-macos.json"), "utf8"),
);

const TOOLCHAIN_FIXTURE = {
  electronBuilder: "26.17.0",
  appBuilderLib: "26.17.0",
  dmgBuilder: "26.17.0",
};

function startServer(handler) {
  return new Promise((resolveServer) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => resolveServer(server));
  });
}

function serverBaseUrl(server) {
  return `http://127.0.0.1:${server.address().port}`;
}

async function withServer(handler, run) {
  const server = await startServer(handler);
  try {
    return await run(`${serverBaseUrl(server)}/electron-builder-binaries/`);
  } finally {
    // Stasis injection use cases will leave incomplete connections; force disconnection before close to avoid waiting for residual sockets.
    server.closeAllConnections?.();
    await new Promise((done) => server.close(done));
  }
}

test("The image manifest is bound to the currently installed Builder toolchain version", () => {
  const electronBuilderEntry = require.resolve(
    "electron-builder/package.json",
    resolve(import.meta.dirname, "../../package.json"),
  );
  const expected = {
    electronBuilder: require(electronBuilderEntry).version,
    appBuilderLib: require(
      require.resolve("app-builder-lib/package.json", { paths: [electronBuilderEntry] }),
    ).version,
    // The npm version of dmg-builder (26.x) and its tool release tag (dmg-builder@1.2.5) are two different concepts.
    dmgBuilder: require(
      require.resolve("dmg-builder/package.json", { paths: [electronBuilderEntry] }),
    ).version,
  };
  assert.deepEqual(MANIFEST.toolchain, expected);
});

test("Both macOS hosting architectures each have a complete set of assets and the URL structure is correct", () => {
  assert.deepEqual(Object.keys(MANIFEST.hostAssets).sort(), ["darwin-arm64", "darwin-x86_64"]);
  for (const assets of Object.values(MANIFEST.hostAssets)) {
    assert.equal(assets.length, 2);
    assert.deepEqual([...new Set(assets.map((asset) => asset.release))].sort(), [
      "7zip@1.0.0",
      "dmg-builder@1.2.5",
    ]);
    for (const asset of assets) {
      assert.match(asset.file, /^[\w.-]+\.tar\.gz$/);
      assert.ok(asset.size > 0);
      assert.match(asset.sha256, /^[0-9a-f]{64}$/);
      assert.equal(
        buildAssetUrl("http://mirror.test/electron-builder-binaries/", asset),
        `http://mirror.test/electron-builder-binaries/${encodeURIComponent(asset.release)}/${asset.file}`,
      );
    }
  }
});

test("Unknown host architecture must fail explicitly", () => {
  assert.throws(() => selectHostAssets(MANIFEST, "ia32"), /darwin-ia32/);
});

test("x64 normalization of process.arch to manifest's darwin-x86_64 assets", () => {
  // CI calls the script directly and uses the default value of process.arch when --host-arch is not passed;
  // x64 hosts must hit the x86_64 tools directory instead of reporting a missing list.
  assert.deepEqual(selectHostAssets(MANIFEST, "x64"), MANIFEST.hostAssets["darwin-x86_64"]);
  assert.deepEqual(selectHostAssets(MANIFEST, "x86_64"), MANIFEST.hostAssets["darwin-x86_64"]);
});

test("When the image assets are complete, the byte-by-byte verification passes.", async () => {
  const payload = Buffer.from("electron-builder-mirror-fixture");
  const sha256 = createHash("sha256").update(payload).digest("hex");
  const manifest = {
    ...MANIFEST,
    hostAssets: {
      "darwin-arm64": MANIFEST.hostAssets["darwin-arm64"].map((asset) => ({
        ...asset,
        size: payload.length,
        sha256,
      })),
    },
  };

  await withServer(
    (request, response) => {
      const segments = request.url.split("/");
      const release = decodeURIComponent(segments.at(-2) ?? "");
      const file = segments.at(-1) ?? "";
      const known = MANIFEST.hostAssets["darwin-arm64"].some(
        (asset) => asset.release === release && asset.file === file,
      );
      if (!known) {
        response.statusCode = 404;
        response.end("missing");
        return;
      }
      response.statusCode = 200;
      response.end(payload);
    },
    async (mirror) => {
      const result = await verifyElectronBuilderBinariesMirror({
        manifest,
        mirror,
        hostArch: "arm64",
        toolchain: TOOLCHAIN_FIXTURE,
      });
      assert.equal(result.verified.length, 2);
      assert.ok(result.verified.every((asset) => asset.size === payload.length));
      assert.ok(result.verified.every((asset) => asset.sha256 === sha256));
    },
  );
});

test("When the image is missing assets, release/file/url is reported before packaging.", async () => {
  await withServer(
    (request, response) => {
      response.statusCode = 404;
      response.end("missing");
    },
    async (mirror) => {
      await assert.rejects(
        verifyElectronBuilderBinariesMirror({
          manifest: MANIFEST,
          mirror,
          hostArch: "arm64",
          toolchain: TOOLCHAIN_FIXTURE,
        }),
        /7zip%401\.0\.0\/7zip-darwin-arm64\.tar\.gz/,
      );
    },
  );
});

test("If the image asset bytes do not match the manifest, explicitly fail by size or sha256", async () => {
  const payload = Buffer.from("tampered-payload");
  const sha256 = createHash("sha256").update(payload).digest("hex");

  await withServer(
    (request, response) => {
      response.statusCode = 200;
      response.end(payload);
    },
    async (mirror) => {
      const sizeMismatch = {
        ...MANIFEST,
        hostAssets: {
          "darwin-arm64": MANIFEST.hostAssets["darwin-arm64"].map((asset, index) => ({
            ...asset,
            size: index === 0 ? payload.length + 1 : payload.length,
            sha256,
          })),
        },
      };
      await assert.rejects(
        verifyElectronBuilderBinariesMirror({
          manifest: sizeMismatch,
          mirror,
          hostArch: "arm64",
          toolchain: TOOLCHAIN_FIXTURE,
        }),
        /size mismatch/,
      );

      const shaMismatch = {
        ...MANIFEST,
        hostAssets: {
          "darwin-arm64": MANIFEST.hostAssets["darwin-arm64"].map((asset) => ({
            ...asset,
            size: payload.length,
            sha256: "0".repeat(64),
          })),
        },
      };
      await assert.rejects(
        verifyElectronBuilderBinariesMirror({
          manifest: shaMismatch,
          mirror,
          hostArch: "arm64",
          toolchain: TOOLCHAIN_FIXTURE,
        }),
        /sha256 mismatch/,
      );
    },
  );
});

test("fail-fast when the manifest version is inconsistent with the installation tool chain", async () => {
  await withServer(
    (request, response) => {
      response.statusCode = 200;
      response.end("unused");
    },
    async (mirror) => {
      await assert.rejects(
        verifyElectronBuilderBinariesMirror({
          manifest: {
            ...MANIFEST,
            toolchain: { ...TOOLCHAIN_FIXTURE, electronBuilder: "26.8.1" },
          },
          mirror,
          hostArch: "arm64",
        }),
        /Mirror manifest does not match installed toolchain/i,
      );
    },
  );
});

test("Explicit failure when mirror address is missing", async () => {
  await assert.rejects(
    verifyElectronBuilderBinariesMirror({
      manifest: MANIFEST,
      mirror: "  ",
      hostArch: "arm64",
      toolchain: TOOLCHAIN_FIXTURE,
    }),
    /Missing Builder tool mirror URL/i,
  );
});

test("When the mirror is not explicitly configured, the default address is deduced according to the intranet deps", () => {
  assert.equal(
    resolveVerifyMirror({ INTRANET_MACHINE_HOST: "192.0.2.10" }),
    "http://192.0.2.10:12345/pixcode/deps/electron-builder-binaries/",
  );
  assert.equal(
    resolveVerifyMirror({
      INTRANET_MACHINE_HOST: "192.0.2.10",
      ELECTRON_BUILDER_BINARIES_MIRROR: "https://mirror.example.test/builder/",
    }),
    "https://mirror.example.test/builder/",
  );
  assert.equal(
    resolveVerifyMirror({
      PIXCODE_DEPS_BASE_URL: "https://deps.example.test/pixcode/deps",
    }),
    "https://deps.example.test/pixcode/deps/electron-builder-binaries/",
  );
  // The default intranet machine of the closed source tree is intranet.example.invalid; it has the same origin as the default image of bundle.mjs.
  assert.equal(
    resolveVerifyMirror({}),
    "http://intranet.example.invalid:12345/pixcode/deps/electron-builder-binaries/",
  );
});

// Review CR-02 Regression: Entry check had always mismatched on POSIX, CLI falsely succeeded with exit code 0.
// Here we verify the CLI behavior with real child processes instead of just imported functions.
// Asynchronous spawn must be used: the HTTP fixture of this file is in the same process as the test, spawnSync will block the parent process
// In the event loop, the server cannot respond to the request of the child process, resulting in parent-child equality (deadlock determined by review and measurement).
import { spawn } from "node:child_process";

const CLI_TIMEOUT_MS = 30_000;

function runCli(args, extraEnv = {}) {
  const scriptPath = resolve(import.meta.dirname, "../verify-electron-builder-binaries-mirror.mjs");
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      env: { ...process.env, ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    // The child process must have a hard timeout: if the CLI freezes, it kills the process and fails the test, rather than hogging the executor.
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectRun(new Error(`CLI timeout (${CLI_TIMEOUT_MS}ms): ${args.join(" ")}`));
    }, CLI_TIMEOUT_MS);
    child.on("error", (error) => {
      clearTimeout(timer);
      rejectRun(error);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolveRun({ status, stdout, stderr });
    });
  });
}

test("CLI --help prints usage and exits with 0", async () => {
  const result = await runCli(["--help"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /verify-electron-builder-binaries-mirror|--mirror/);
});

test("CLI illegal host architecture exited with non-zero", async () => {
  const result = await runCli(["--host-arch", "bogus"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /bogus|arch|asset|darwin/i);
});

test("CLI mirror exits with non-zero 404 and prints missing URL", async () => {
  // Assert that the server did receive the request: this test had previously reported irrelevant errors under spawnSync deadlock.
  // If the script path hits a regular false pass, the number of requests and the HTTP 404 status line are indispensable.
  let requestCount = 0;
  await withServer(
    (_req, res) => {
      requestCount += 1;
      res.statusCode = 404;
      res.end("not found");
    },
    async (mirror) => {
      const result = await runCli(["--mirror", mirror]);
      assert.notEqual(result.status, 0);
      assert.ok(
        requestCount > 0,
        "fixture server did not receive any requests, CLI did not actually execute verification",
      );
      assert.match(result.stderr + result.stdout, /HTTP 404/);
    },
  );
});

test("Preflight fails within time limit with asset URL when image accepts request but does not respond (Review CR-01)", async () => {
  await withServer(
    (_req, _res) => {
      // Accept the request but never write back the response header/response body, simulating intranet mirroring stagnation.
    },
    async (mirror) => {
      await assert.rejects(
        verifyElectronBuilderBinariesMirror({
          manifest: MANIFEST,
          mirror,
          hostArch: "arm64",
          toolchain: TOOLCHAIN_FIXTURE,
          timeoutMs: 500,
        }),
        (error) => error.message.includes("7zip%401.0.0") && /timeout|aborted/i.test(error.message),
      );
    },
  );
});
