/** Cancellation resource for a single HTTP request; callers must finish reading the body inside the callback. */
export async function withWebRemoteControlHttpSignal<T>(
  signal: AbortSignal,
  request: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (signal.aborted) throw signal.reason ?? new DOMException("Request aborted", "AbortError");

  // Older browsers lack AbortSignal.any/timeout, which would throw before fetch and cause continuous reconnects.
  // Use a basic AbortController to combine cancellation and deadline across the full body read without adding connection state.
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(
    () => controller.abort(new DOMException("Request timed out", "TimeoutError")),
    15_000,
  );
  try {
    return await request(controller.signal);
  } catch (error) {
    // HTTP status may be rejected before body reading finishes; abort to release any unread body before clearing the deadline.
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}
