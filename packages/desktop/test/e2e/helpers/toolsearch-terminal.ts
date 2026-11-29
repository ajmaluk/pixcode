import { spawn as spawnProcess } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { pathToFileURL } from "node:url";
import { spawn } from "node-pty";
import type { createToolSearchCliFixture } from "./toolsearch-cli-process.js";

let tuiBuild: Promise<void> | undefined;

/**
 * Build the `@pixcode/tui` dist loaded by the CLI `tui` subcommand; only build once for the same worker.
 * Reason for fix: `pixcode.cjs` uses `@pixcode/tui` as an external module and loads it from its `dist/index.js`; desktop agent
 * The build (scripts/build-desktop-agent-cli.mjs) does not produce the dist, and it reports when TUI starts in a clean Windows CI workspace.
 * `Cannot find module …/@pixcode/tui/dist/index.js`(PTY captured as evidence), the use case only behaves as"TUI First frame not completed
 * Terminal Draw". The expired TUI will also be run when the old dist is left locally, so it will be rebuilt every time it is run.
 */
export function ensureToolSearchTuiBuild(): Promise<void> {
  tuiBuild ??= new Promise<void>((resolveBuild, rejectBuild) => {
    const child = spawnProcess("pnpm", ["--filter", "@pixcode/tui", "build"], {
      cwd: resolve(process.cwd(), "../.."),
      stdio: "inherit",
      // pnpm on Windows is a .cmd wrapper script that must be started through the shell.
      shell: process.platform === "win32",
    });
    child.on("error", rejectBuild);
    child.on("exit", (code) =>
      code === 0
        ? resolveBuild()
        : rejectBuild(new Error(`@pixcode/tui build failed with exit code ${code}`)),
    );
  });
  return tuiBuild;
}

/** Real terminal input, does not replace TUI renderer, submit handler or runtime. ensureToolSearchTuiBuild() must be called before calling. */
export function startToolSearchTerminal(
  fixture: Awaited<ReturnType<typeof createToolSearchCliFixture>>,
  args: string[],
) {
  // The TUI in the warehouse is an external workspace module that relies on the TS entry of the shared package; it continues to use tsx to parse the source code for import.
  const tsx = pathToFileURL(createRequire(join(process.cwd(), "package.json")).resolve("tsx")).href;
  const terminal = spawn(
    process.execPath,
    ["--import", tsx, fixture.cliPath, "tui", ...args, "--no-browser", "--locale", "en-US"],
    {
      name: "xterm-256color",
      // The system ConPTY will first close the output pipe and then return the exit code; use the node-pty built-in version to ensure that the exit event is complete.
      useConptyDll: process.platform === "win32",
      cols: 140,
      rows: 40,
      cwd: fixture.workspace,
      env: { ...fixture.env, TERM: "xterm-256color" },
    },
  );
  let output = "";
  let exited = false;
  terminal.onData((data) => {
    output += data;
  });
  const done = new Promise<number>((resolve) =>
    terminal.onExit(({ exitCode }) => {
      exited = true;
      resolve(exitCode);
    }),
  );
  return {
    done,
    output: () => stripVTControlCharacters(output),
    // ConPTY's capability detection also outputs the end-of-sync frame sequence; only input box placeholders prove that the TUI is input-ready.
    ready: () => stripVTControlCharacters(output).includes("Type a prompt"),
    frameCount: () => output.split("\x1b[?2026l").length - 1,
    write: (text: string) => terminal.write(text),
    async close() {
      if (!exited) terminal.kill();
      await done;
      const capture = process.env.E2E_PROVIDER_CAPTURE_PATH;
      if (capture) await writeFile(`${capture}.pty-${terminal.pid}.txt`, output);
    },
  };
}
