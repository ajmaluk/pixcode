import { expect, it, vi } from "vitest";
// Large factory modules are loaded during the preparation phase to avoid conversion overhead from eating up the timeout budget of the port behavior use case.
import { createWorkspacePixCodeApp } from "../src/pixcode-protocol/workspace-model-runtime.js";
import {
  ProtocolRequestError,
  type PixCodeProtocolAgentServerContext,
} from "../src/pixcode-protocol/server-types.js";
import type { PixCodeAppOptions } from "../src/app/types.js";
import { PIXCODE_REPLY_LANGUAGE_REQUEST_TIMEOUT_MS, pixcodeProtocolMethods } from "@pixcode/shared";

const workspace = {
  workspacePath: "/work",
  workspaceIdentity: "local:/work",
  workspaceKey: "local:/work",
};
const input = { sessionId: "session", traceContext: { traceId: "test-trace" } };

async function readerWith(requestClient: ReturnType<typeof vi.fn>) {
  const createPixCodeApp = vi.fn(async (_options: Omit<PixCodeAppOptions, "providerRegistry">) => ({}));
  await createWorkspacePixCodeApp(
    {
      deps: { createPixCodeApp },
      requestClient,
      notify: vi.fn(),
    } as unknown as PixCodeProtocolAgentServerContext,
    workspace,
    {},
  );
  return createPixCodeApp.mock.calls[0]![0].readReplyLanguage!;
}

it("reads the Host reply language with a dedicated bounded request", async () => {
  const requestClient = vi.fn(async () => ({ language: "Português (Brasil)" }));
  const read = await readerWith(requestClient);
  const controller = new AbortController();
  await expect(read({ ...input, signal: controller.signal })).resolves.toBe("Português (Brasil)");
  expect(requestClient).toHaveBeenCalledWith(
    pixcodeProtocolMethods.sessionReadReplyLanguage,
    { sessionId: "session" },
    expect.anything(),
    expect.objectContaining({
      signal: controller.signal,
      timeoutMs: PIXCODE_REPLY_LANGUAGE_REQUEST_TIMEOUT_MS,
    }),
  );
});

it("passes an unset reply language through as null", async () => {
  const read = await readerWith(vi.fn(async () => ({ language: null })));
  await expect(read(input)).resolves.toBeNull();
});

it("leaves request failures to the runtime, which skips the announcement", async () => {
  const failure = new ProtocolRequestError(-32601, "Method not found");
  const read = await readerWith(
    vi.fn(async () => {
      throw failure;
    }),
  );
  await expect(read(input)).rejects.toBe(failure);
});
