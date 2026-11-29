import { setImmediate as nextTurn } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";
import { createProtocolInteractionBroker } from "../src/pixcode-protocol/interaction-broker.js";
import { V4InteractionRegistry } from "../src/pixcode-protocol-v4/interaction-registry.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function fixture(approvalMode?: "user-once") {
  const registry = new V4InteractionRegistry();
  const grant = vi.fn(async () => "event");
  const commit = deferred<void>();
  const legacy = deferred<unknown>();
  const waitForPermissionGrantCommit = vi.fn(() => commit.promise);
  const requestClient = vi.fn((_method, _params, _schema, options) => {
    options.signal.addEventListener("abort", () => legacy.reject(new Error("aborted")), {
      once: true,
    });
    return legacy.promise;
  });
  const context = {
    deps: { sessionStore: { commitPermissionFullAccess: vi.fn() } },
    sessions: new Map([["s", { app: { runtime: { grantPermissionMode: grant } } }]]),
    v4Interactions: registry,
    requestClient,
    v4Gateway: { waitForPermissionGrantCommit },
  } as unknown as PixCodeProtocolAgentServerContext;
  const broker = createProtocolInteractionBroker(context);
  const request = {
    requestId: "p",
    sessionId: "s",
    toolName: "Bash",
    toolCallId: "t",
    input: { command: "ping example.com" },
    reason: "approval",
    requestedAt: new Date(),
    ...(approvalMode ? { approvalMode, mode: "guarded" } : {}),
  } as never;
  const claimResponse = vi.fn(() => true);
  const signal = new AbortController();
  const pending = broker.requestPermission(request, { signal: signal.signal, claimResponse });
  return {
    registry,
    grant,
    commit,
    legacy,
    waitForPermissionGrantCommit,
    claimResponse,
    pending,
    signal,
  };
}

describe("Approval for full access to broker orchestration", () => {
  it("A single approval of the Guarded main task can be explicitly switched to full access, and repeated switching to autonomous mode is not accepted.", async () => {
    const f = fixture("user-once");
    await f.pending.registered;
    await expect(f.registry.resolvePermissionMode("p", "s", "guarded")).rejects.toThrow();
    expect(f.grant).not.toHaveBeenCalled();
    f.commit.resolve();
    await f.registry.resolvePermissionMode("p", "s", "yolo");
    expect(await f.pending).toMatchObject({ decision: "allow" });
    expect(f.grant).toHaveBeenCalledExactlyOnceWith("p", "yolo", f.signal.signal);
  });
  it("Transactions and projections will not be released before they are completed; legacy responses cannot be preemptively terminated during submission.", async () => {
    const f = fixture();
    const replied = vi.fn();
    void f.pending.then(replied);
    const response = f.registry.resolvePermissionMode("p", "s", "yolo");
    await vi.waitFor(() => expect(f.waitForPermissionGrantCommit).toHaveBeenCalled());
    f.legacy.resolve({ decision: "deny" });
    await Promise.resolve();
    expect(replied).not.toHaveBeenCalled();
    f.commit.resolve();
    await response;
    expect(await f.pending).toMatchObject({ decision: "allow" });
    expect(f.grant).toHaveBeenCalledExactlyOnceWith("p", "yolo", f.signal.signal);
  });
  it("Submit failed retention request without allow before explicitly retrying successfully", async () => {
    const f = fixture();
    f.grant.mockRejectedValueOnce(new Error("disk full"));
    await expect(f.registry.resolvePermissionMode("p", "s", "yolo")).rejects.toThrow("disk full");
    expect(f.registry.has("p")).toBe(true);
    expect(f.waitForPermissionGrantCommit).not.toHaveBeenCalled();
    f.commit.resolve();
    await f.registry.resolvePermissionMode("p", "s", "yolo");
    expect(await f.pending).toMatchObject({ decision: "allow" });
  });
  it("Permission cannot be submitted when the Hook has won or the request has been cancelled.", async () => {
    const f = fixture();
    f.claimResponse.mockReturnValue(false);
    await expect(f.registry.resolvePermissionMode("p", "s", "yolo")).rejects.toThrow("settled");
    expect(f.grant).not.toHaveBeenCalled();
    f.signal.abort();
    await expect(f.pending).rejects.toThrow("aborted");
    expect(await f.registry.resolvePermissionMode("p", "s", "yolo")).toBe(false);
  });
});

describe("CR-01 Response closing after complete access failure", () => {
  for (const stage of ["grant", "projection"] as const) {
    for (const order of ["before", "after"] as const) {
      it.each(["resolve", "reject"] as const)(
        `${stage} fails; legacy %s still settles when failure ${order} arrives`,
        async (kind) => {
          const f = fixture();
          const failure = deferred<never>();
          if (stage === "grant") f.grant.mockImplementationOnce(() => failure.promise);
          else f.waitForPermissionGrantCommit.mockImplementationOnce(() => failure.promise);
          const observed = vi.fn();
          const done = f.pending.then(
            (value) => observed({ value }),
            (error) => observed({ error }),
          );
          const legacyError = new Error("permission timeout");
          const settleLegacy = () =>
            kind === "resolve"
              ? f.legacy.resolve({ decision: "deny" })
              : f.legacy.reject(legacyError);
          try {
            const response = f.registry.resolvePermissionMode("p", "s", "yolo");
            const rejected = expect(response).rejects.toThrow("approval failed");
            await vi.waitFor(() =>
              expect(
                stage === "grant" ? f.grant : f.waitForPermissionGrantCommit,
              ).toHaveBeenCalled(),
            );
            if (order === "before") {
              settleLegacy();
              await nextTurn();
              expect(observed).not.toHaveBeenCalled();
            }
            failure.reject(new Error("approval failed"));
            await rejected;
            if (order === "after") settleLegacy();
            await vi.waitFor(() => expect(observed).toHaveBeenCalledOnce());
            if (kind === "resolve")
              expect(observed).toHaveBeenCalledWith({
                value: expect.objectContaining({ decision: "deny" }),
              });
            else expect(observed).toHaveBeenCalledWith({ error: legacyError });
            expect(f.registry.has("p")).toBe(false);
          } finally {
            f.signal.abort();
            await done;
          }
        },
      );
    }
  }
  it("Retry after failure to re-block legacy, and it cannot be released in advance before the projection submission is successful.", async () => {
    const f = fixture();
    const observed = vi.fn();
    const done = f.pending.then(observed, observed);
    try {
      f.grant.mockRejectedValueOnce(new Error("busy"));
      await expect(f.registry.resolvePermissionMode("p", "s", "yolo")).rejects.toThrow("busy");
      const retry = f.registry.resolvePermissionMode("p", "s", "yolo");
      await vi.waitFor(() => expect(f.waitForPermissionGrantCommit).toHaveBeenCalled());
      f.legacy.resolve({ decision: "deny" });
      await nextTurn();
      expect(observed).not.toHaveBeenCalled();
      f.commit.resolve();
      await retry;
      await done;
      expect(observed).toHaveBeenCalledWith(expect.objectContaining({ decision: "allow" }));
    } finally {
      f.signal.abort();
      await done;
    }
  });
  it("Cancel can cancel the legacy timeout that has entered the authorization wait", async () => {
    const f = fixture();
    const error = new Error("permission timeout");
    const done = f.pending.catch((value) => value);
    const response = f.registry.resolvePermissionMode("p", "s", "yolo");
    await vi.waitFor(() => expect(f.waitForPermissionGrantCommit).toHaveBeenCalled());
    f.legacy.reject(error);
    await nextTurn();
    f.signal.abort();
    expect(await done).toBe(error);
    expect(f.registry.has("p")).toBe(false);
    f.commit.resolve();
    expect(await response).toBe(false);
  });
});
