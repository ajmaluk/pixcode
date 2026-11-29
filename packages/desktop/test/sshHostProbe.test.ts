import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { readHostProcesses } from "./e2e/helpers/ssh-remote-p0.js";
vi.mock("./e2e/helpers/desktop-app.js", () => ({}));
vi.mock("./e2e/helpers/custom-openai-provider-store.js", () => ({}));
vi.mock("./e2e/helpers/v4-conversation.js", () => ({}));
afterEach(() => vi.unstubAllGlobals());

it("The Host probe only reads Main indicators and does not open the resource manager or switch business windows.", async () => {
  const electron = {
    app: {
      getAppMetrics: () => [
        { pid: 11, type: "Browser" },
        {
          pid: 22,
          type: "Utility",
          name: "pixcode-host-local-1",
          serviceName: "node.mojom.NodeService",
        },
        { pid: 33, type: "Utility", name: "pixcode-cron-scheduler" },
      ],
    },
  };
  vi.stubGlobal("browser", {
    electron: {
      execute: async (fn: (arg: unknown) => unknown) =>
        runInNewContext(`(${fn.toString()})(electron)`, { electron }),
    },
    waitUntil: async (fn: () => Promise<boolean>) => {
      expect(await fn()).toBe(true);
    },
  });
  expect(await readHostProcesses()).toEqual([{ pid: 22, name: "pixcode-host-local-1" }]);
});
