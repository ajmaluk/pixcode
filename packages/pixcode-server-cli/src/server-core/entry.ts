import { runServerCore } from "./core.js";

const generation = Number(process.argv[2] ?? 0);
void runServerCore(generation).catch((error: unknown) => {
  // Same as the shutdown path in core.ts — startup failures often occur after services are partially initialized
  // (SQLite, intervals, etc. still hold event loop handles), so only setting exitCode leaves the process hanging;
  // Supervisor never receives exit, skips crash backoff, and stays stuck in `starting` forever.
  // Must exit explicitly after sending fatal (or when no IPC channel exists).
  const exit = (): void => process.exit(1);
  if (typeof process.send !== "function" || process.connected === false) {
    exit();
    return;
  }
  try {
    process.send(
      { type: "fatal", message: error instanceof Error ? error.message : String(error) },
      exit,
    );
  } catch {
    // The parent may disconnect IPC at the same time startup fails; do not wait for a fatal callback that will never arrive.
    exit();
  }
});
