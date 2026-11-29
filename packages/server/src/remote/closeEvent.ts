import { constants } from "node:os";
import { Emitter, type Event } from "@pixcode/rpc";

interface CloseEventController {
  event: Event<number>;
  fire(code: number): void;
}

export function createCloseEventController(): CloseEventController {
  const emitter = new Emitter<number>();
  let closed = false;
  let closeCode = 0;

  const event: Event<number> = (listener) => {
    // Remote commands may exit instantaneously before the caller subscribes to onClose.
    // Without replaying to late subscribers, waitForClose would hang forever as a stuck connection.
    // Replay the last close code to late subscribers to prevent race-condition event loss.
    if (closed) {
      queueMicrotask(() => {
        listener(closeCode);
      });
      return { dispose() {} };
    }

    return emitter.event(listener);
  };

  const fire = (code: number) => {
    if (closed) {
      return;
    }
    closed = true;
    closeCode = code;
    emitter.fire(code);
    emitter.dispose();
  };

  return { event, fire };
}

/** Failure exit code when no exit code is available, matching OpenSSH client when exit-status is missing. */
const UNKNOWN_REMOTE_EXIT_CODE = 255;

/**
 * Normalizes child_process / ssh2 exit parameters into a single exit code.
 *
 * Cause: all three Backends previously wrote `code ?? 0`. When a process is killed by a signal, code is null,
 * and an ssh2 channel closing without exit-status also has no code, so killed-9 downloads, extractions, and
 * updates were treated as success. Follow shell convention (128 + signal) or 255 when no exit info exists.
 */
export function resolveRemoteExitCode(
  code: number | null | undefined,
  signal: string | null | undefined,
): number {
  if (typeof code === "number") {
    return code;
  }
  const signalNumber = signal
    ? constants.signals[signal as keyof typeof constants.signals]
    : undefined;
  return typeof signalNumber === "number" ? 128 + signalNumber : UNKNOWN_REMOTE_EXIT_CODE;
}
