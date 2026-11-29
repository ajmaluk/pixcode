import { resolve } from "node:path";
import { createServer } from "vite";

const webRoot = resolve(import.meta.dirname, "../../web");
// The port is passed in by the fixture; "0" indicates an independent fixture. Starting from 5174, Vite binds the idle port by itself (Vite treats 0 as the default port).
const requestedPort = process.argv[2] || "5173";
const server = await createServer({
  root: webRoot,
  configFile: resolve(webRoot, "vite.config.ts"),
  server: {
    host: "127.0.0.1",
    port: requestedPort === "0" ? 5174 : Number(requestedPort),
    strictPort: requestedPort !== "0",
  },
  optimizeDeps: {
    // Root cause: Late discovery of this Worker in cold cache will trigger full-reload, interrupting the started touch operation on the phone.
    // Declare the entrance that will be used by the test in the first pass, without waiting for old cache or retrying user operations.
    include: ["@pierre/diffs/worker/worker.js"],
  },
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await server.close();
    process.exit(0);
  });
}
await server.listen();
server.printUrls();
