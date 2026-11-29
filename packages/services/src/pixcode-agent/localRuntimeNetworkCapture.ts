import {
  networkCaptureBatchSchema,
  pixcodeProtocolMethods,
  pixcodeProtocolNotifications,
  type NetworkCaptureBatch,
} from "@pixcode/shared";
import type { IDisposable } from "@pixcode/rpc";
import type { PixCodeProtocolClient } from "#src/pixcode-agent/pixcodeProtocolClient.js";

/** Only registered by the local sub-process spawn point; remote RPC/mobile attachment is not registered and does not transparently transmit start and stop. */
export class LocalRuntimeNetworkCapture {
  private readonly clients = new Map<
    PixCodeProtocolClient,
    { pid: number; subscription?: IDisposable }
  >();
  private captureId: string | null = null;
  private sink?: (batch: NetworkCaptureBatch) => void;

  register(client: PixCodeProtocolClient, pid: number): () => void {
    this.clients.set(client, { pid });
    if (this.captureId) this.configure(client);
    return () => {
      this.clients.get(client)?.subscription?.dispose();
      this.clients.delete(client);
    };
  }

  setCaptureId(captureId: string | null, sink?: (batch: NetworkCaptureBatch) => void): void {
    this.captureId = captureId;
    this.sink = sink;
    for (const client of this.clients.keys()) this.configure(client);
  }

  private configure(client: PixCodeProtocolClient): void {
    const entry = this.clients.get(client)!;
    entry.subscription?.dispose();
    entry.subscription = undefined;
    if (client.isDisposed) {
      this.clients.delete(client);
      return;
    }
    if (this.captureId) {
      entry.subscription = client.onNotification((message) => {
        if (message.method !== pixcodeProtocolNotifications.processNetworkRequests) return;
        const result = networkCaptureBatchSchema.safeParse(message.params);
        if (!result.success || result.data.captureId !== this.captureId) return;
        // The PID/role comes from the local spawn registration, and the self-reported identity of the peer cannot be used.
        this.sink?.({
          ...result.data,
          records: result.data.records.map((record) => ({
            ...record,
            pid: entry.pid,
            processType: "cli",
          })),
        });
      });
    }
    void client
      .notify(pixcodeProtocolMethods.processNetworkCapture, { captureId: this.captureId })
      .catch(() => {
        /* Exited process does not need to be retried or restarted */
      });
  }
}

export const localRuntimeNetworkCapture = new LocalRuntimeNetworkCapture();
