import { SqliteSessionStore } from "../../src/storage/session-store/sqlite-session-store.js";

process.once("message", async (input: { dbPath: string; stopAt: "committing" | "ready" }) => {
  await SqliteSessionStore.openStartup(
    { dbPath: input.dbPath },
    {
      onProgress: async (progress) => {
        if (progress.phase !== input.stopAt) return;
        process.send?.({ type: "barrier" });
        // Persistent connection IPC lets the parent process terminate the child process at a real transaction boundary.
        await new Promise<void>(() => {
          process.on("message", () => {});
        });
      },
    },
  );
});
process.send?.({ type: "listening" });
