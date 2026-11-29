/** Host sends barriers in transit; accepted input and commandId idempotence are still managed by the CLI. */
export function createBotTopicAdmission() {
  const versions = new Map<string, number>();
  const tails = new Map<string, Promise<void>>();
  const capture = (key: string) => versions.get(key) ?? 0;

  return {
    capture,
    async invalidate(key: string): Promise<void> {
      // First invalidate the preparation work that has not yet been sent, and then wait for the command that has been sent to be completed.
      // If you return directly, the old command inside the Agent waiting for the connection/context may be issued after the cancellation is completed.
      versions.set(key, capture(key) + 1);
      await tails.get(key);
    },
    async run<T>(key: string, version: number, send: () => Promise<T>): Promise<T> {
      const previous = tails.get(key);
      let release!: () => void;
      const tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      tails.set(key, tail);
      try {
        await previous;
        if (version !== capture(key))
          throw new Error("Topic input was cancelled during preparation");
        return await send();
      } finally {
        release();
        if (tails.get(key) === tail) tails.delete(key);
      }
    },
  };
}
