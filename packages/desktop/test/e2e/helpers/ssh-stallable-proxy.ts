import { createConnection, createServer, type AddressInfo, type Socket } from "node:net";

/** Toggle SSH TCP proxy that stalls on new connections. The caller can update the target port; only subsequent connections will use the new address, and existing connections will not be routed. */
export async function createStallableTcpProxy(target: { host: string; port: number }) {
  const pending = new Map<
    Socket,
    { chunks: Buffer[]; capture: (chunk: Buffer) => void; cleanup: () => void }
  >();
  const live = new Set<Socket>();
  let mode: "forward" | "stall" | "reject" = "forward";
  let accepted = 0;
  const attach = (client: Socket, initial: readonly Buffer[] = []) => {
    // The downstream must be paused before establishing the upstream; otherwise, new data after release and before connect callback will still be discarded.
    client.pause();
    const upstream = createConnection({ host: target.host, port: target.port });
    live.add(client);
    live.add(upstream);
    const closeBoth = () => {
      client.destroy();
      upstream.destroy();
      live.delete(client);
      live.delete(upstream);
    };
    client.once("error", closeBoth);
    upstream.once("error", closeBoth);
    upstream.once("connect", () => {
      for (const chunk of initial) upstream.write(chunk);
      client.pipe(upstream).pipe(client);
    });
    client.once("close", closeBoth);
    upstream.once("close", closeBoth);
  };
  const server = createServer((client) => {
    accepted += 1;
    if (mode === "reject") {
      client.destroy();
      return;
    }
    if (mode === "stall") {
      const chunks: Buffer[] = [];
      const capture = (chunk: Buffer) => chunks.push(Buffer.from(chunk));
      const cleanup = () => {
        pending.delete(client);
        client.destroy();
      };
      pending.set(client, { chunks, capture, cleanup });
      // The SSH Client sent the banner while waiting. The original resume() has no data consumer,
      // The handshake bytes will be lost, causing each release to fail, which will then be covered up by manual retries of the case.
      client.on("data", capture);
      client.once("error", cleanup);
      client.once("close", cleanup);
      return;
    }
    attach(client);
  });
  await new Promise<void>((ok, bad) => {
    server.once("error", bad);
    server.listen(0, "127.0.0.1", () => ok());
  });
  return {
    port: (server.address() as AddressInfo).port,
    setStall(value: boolean) {
      mode = value ? "stall" : "forward";
    },
    setRejectNewConnections(value: boolean) {
      // When the container is down, old ports that have been released and may be reused by another fixture must not be attempted; existing connections are still closed by the real remote end.
      mode = value ? "reject" : "forward";
    },
    pendingCount: () =>
      [...pending.keys()].filter((client) => !client.destroyed && !client.readableEnded).length,
    pendingByteCount: () => [...pending.keys()].reduce((sum, socket) => sum + socket.bytesRead, 0),
    acceptedCount: () => accepted,
    release() {
      let count = 0;
      for (const [client, held] of pending) {
        client.pause();
        client.off("data", held.capture);
        client.off("error", held.cleanup);
        client.off("close", held.cleanup);
        pending.delete(client);
        if (client.destroyed || client.readableEnded) {
          client.destroy();
          continue;
        }
        attach(client, held.chunks);
        count += 1;
      }
      return count;
    },
    async close() {
      for (const client of pending.keys()) client.destroy();
      pending.clear();
      for (const socket of live) socket.destroy();
      await new Promise<void>((ok) => server.close(() => ok()));
    },
  };
}
