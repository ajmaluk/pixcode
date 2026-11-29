import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Timing regression explicitly requested for this audit; does not re-enable full shared/App business unit test discovery.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: { include: ["test/messageTelemetry.test.ts"] },
});
