import { HostResponseTypes, type NetworkCaptureBatch } from "@pixcode/shared";
import { createNodeNetworkCapture } from "@pixcode/shared/node";
import { localRuntimeNetworkCapture } from "@pixcode/services/node";

export function createHostNetworkCapture(
  port: { postMessage(message: unknown): void } | undefined,
) {
  const send = (batch: NetworkCaptureBatch) => {
    try {
      port?.postMessage({ type: HostResponseTypes.NetworkCaptureBatch, batch });
    } catch {
      /* Observation is discarded and does not affect the Host main link */
    }
  };
  const nodeCapture = createNodeNetworkCapture("host", send);
  return {
    setCaptureId(captureId: string | null) {
      nodeCapture.setCaptureId(captureId);
      localRuntimeNetworkCapture.setCaptureId(captureId, captureId ? send : undefined);
    },
  };
}
