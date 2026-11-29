// Runtime acceptance: Mount window.pixcode's top-level navigation guard (ZP-20261105-19 / ZP-20261110-03).
// Extract guardWindowNavigation and isAppOriginMainWindowUrl in production from desktopWindowChrome.ts (without copying the decision logic),
// Verify that two independent windows are separately verified in real Electron: external navigation is intercepted, and navigation within the application rendering portal remains available.
// This script does not construct a complete createBrowserWindow or update the status window; the wiring of both is confirmed by typecheck, grep, and code review.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

const desktop = resolve(import.meta.dirname, "../..");
const require = createRequire(join(desktop, "package.json"));
const electronBinary = require("electron");

async function guardSource() {
  const path = resolve(desktop, "src/main/desktopWindowChrome.ts");
  const source = await readFile(path, "utf8");
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const names = new Set(["isAppOriginMainWindowUrl", "guardWindowNavigation"]);
  const selected = file.statements.filter(
    (statement) => ts.isFunctionDeclaration(statement) && names.has(statement.name?.text),
  );
  assert.equal(
    selected.length,
    2,
    "production functions must still exist in desktopWindowChrome.ts",
  );
  const text = selected
    .map((node) => node.getText(file).replace(/^export /, ""))
    .join("\n")
    .replaceAll("import.meta.dirname", "__APP_MAIN_DIR__");
  return ts.transpileModule(text, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
}

function harnessSource({ guard, mainDir, userData }) {
  return `
const { app, BrowserWindow } = require("electron");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { createServer } = require("node:http");
const __APP_MAIN_DIR__ = ${JSON.stringify(mainDir)};
${guard}

const warnings = [];
const logger = { warn: (...args) => warnings.push(args.join(" ")) };
const rendererDir = join(__APP_MAIN_DIR__, "../renderer");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  app.setPath("userData", ${JSON.stringify(userData)});
  let externalHits = 0;
  const server = createServer((_request, response) => {
    externalHits++;
    response.end("<title>external</title>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const external = "http://127.0.0.1:" + server.address().port + "/";
  const appIndex = pathToFileURL(join(rendererDir, "index.html")).href;
  // The sibling directory (renderer-evil/) of the prefix with the same name does not belong to the application entry and is used to keep the trailing "/" in the prefix judgment band.
  const siblingUrl = pathToFileURL(join(__APP_MAIN_DIR__, "../renderer-evil/x.html")).href;
  const names = ["main", "update-status"];
  // Load two windows after they exist at the same time: destroy one window first and then create another. The second file:// load will be ERR_FAILED (nothing to do with the guard).
  const wins = Object.fromEntries(
    names.map((name) => [
      name,
      new BrowserWindow({
        show: false,
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
      }),
    ]),
  );
  for (const win of Object.values(wins)) guardWindowNavigation(win.webContents, logger);
  for (const win of Object.values(wins)) await win.loadURL(appIndex);
  const result = {};
  for (const name of names) {
    const win = wins[name];
    const loadedUrl = win.webContents.getURL();
    await win.webContents.executeJavaScript('location.href = "second.html"');
    await wait(800);
    const internalUrl = win.webContents.getURL();
    const hitsBefore = externalHits;
    await win.webContents.executeJavaScript("location.href = " + JSON.stringify(external));
    await wait(800);
    const urlAfterExternal = win.webContents.getURL();
    await win.webContents.executeJavaScript("location.href = " + JSON.stringify(siblingUrl));
    await wait(800);
    result[name] = {
      loadedUrl,
      internalUrl,
      urlAfterExternal,
      urlAfterSibling: win.webContents.getURL(),
      externalRequests: externalHits - hitsBefore,
    };
  }
  for (const win of Object.values(wins)) win.destroy();
  result.warnings = warnings;
  server.close();
  console.log("RESULT " + JSON.stringify(result));
  app.exit(0);
}).catch((error) => {
  console.log("ERROR " + (error && error.stack ? error.stack : String(error)));
  app.exit(1);
});
`;
}

test(
  "The main window and update status window mounted with window.pixcode both intercept external top-level navigation and the application entrance is available.",
  { timeout: 120000 },
  async () => {
    const base = await mkdtemp(join(tmpdir(), "pixcode-nav-guard-"));
    const appDir = join(base, "app");
    const mainDir = join(appDir, "main");
    const rendererDir = join(appDir, "renderer");
    await mkdir(mainDir, { recursive: true });
    await mkdir(rendererDir, { recursive: true });
    await mkdir(join(appDir, "renderer-evil"), { recursive: true });
    await writeFile(join(rendererDir, "index.html"), "<title>app</title>");
    await writeFile(join(rendererDir, "second.html"), "<title>second</title>");
    await writeFile(join(appDir, "renderer-evil", "x.html"), "<title>sibling</title>");
    const harnessPath = join(mainDir, "harness.cjs");
    await writeFile(
      harnessPath,
      harnessSource({ guard: await guardSource(), mainDir, userData: join(base, "user-data") }),
    );

    const env = { ...process.env };
    delete env.ELECTRON_RENDERER_URL;
    delete env.ELECTRON_RUN_AS_NODE;
    const output = await new Promise((resolveRun, rejectRun) => {
      const child = spawn(electronBinary, [harnessPath], {
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", () => {});
      child.on("error", rejectRun);
      child.on("exit", () => resolveRun(stdout));
    });
    const line = output
      .split("\n")
      .find((entry) => entry.startsWith("RESULT ") || entry.startsWith("ERROR "));
    assert.ok(
      line?.startsWith("RESULT "),
      `Electron harness returned no result: ${output.slice(-800)}`,
    );
    const result = JSON.parse(line.slice("RESULT ".length));

    for (const name of ["main", "update-status"]) {
      const window = result[name];
      assert.ok(
        window.loadedUrl.endsWith("/renderer/index.html"),
        `${name} app entry was not loaded`,
      );
      assert.ok(
        window.internalUrl.endsWith("/renderer/second.html"),
        `${name} in-app navigation should stay available`,
      );
      assert.ok(
        window.urlAfterExternal.endsWith("/renderer/second.html"),
        `${name} external navigation must not change the address`,
      );
      assert.ok(
        window.urlAfterSibling.endsWith("/renderer/second.html"),
        `${name} a sibling directory with the same prefix must not be allowed`,
      );
      assert.equal(window.externalRequests, 0, `${name} must not request the external address`);
    }
    assert.equal(
      result.warnings.filter((message) => message.includes("blocked window top-level navigation"))
        .length,
      4,
      "each of the two windows should record two blocked-navigation logs (external address and sibling directory)",
    );
  },
);
