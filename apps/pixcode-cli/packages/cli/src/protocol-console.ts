import { Console } from "node:console";

/**
 * Install a console output boundary for the CLI (stdio protocol / TUI) that exclusive stdout.
 *
 * The stdout of app-server/agent-server can only carry PixCode Protocol NDJSON frames, but the three-party
 * The SDK may write plain text via console.*. If you don't separate the output before loading these dependencies,
 * Any line of logs will be parsed by the Host as JSON, or directly overwrite the screen at the current cursor position of the TUI.
 */
export function installStderrConsoleBoundary(stderr: NodeJS.WritableStream): () => void {
  const originalConsole = globalThis.console;
  globalThis.console = new Console({ stdout: stderr, stderr });

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    globalThis.console = originalConsole;
  };
}
