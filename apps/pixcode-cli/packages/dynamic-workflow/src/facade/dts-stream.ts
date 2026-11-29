/**
 * The stream section of the facade (docs/dynamic-workflow/authoring.md "Streams"): channel / future.
 *
 * It is a self-contained module only because dts.ts is at the upper limit of max-lines (the prose in the template literal is calculated by lines of code); the contract remains unchanged:
 * This section is still spelled into `FACADE_DTS` and `SNIPPET_FACADE_DTS` by dts.ts, tests/facade-dts.test.ts.
 * sha256 pinned splice result. A paragraph begins and ends with a single newline, the same as the rest of the paragraph.
 */

/**
 * Pipeline primitives: channel/future (docs/dynamic-workflow/authoring.md "Streams"). Both facades are included
 * ——A fragment is just a workbench for rehearsing a piece of assembly line logic. Both are pure promise mechanisms within the sandbox (similar to Promise.all
 * Same seat): No site, no journal line, no connection; lowering only rewrites the call to `__host.channel` /
 * `__host.future` is implemented in the cell of child-source.ts.
 */
export const FACADE_STREAM_SEGMENT = String.raw`
/**
 * A stream of typed items between two stages: one stage send()s, another drains it with
 * for await. Unbounded, first-in-first-out, each item to exactly one receiver.
 */
declare interface Channel<T> extends AsyncIterable<T> {
  /** Enqueue one item; synchronous, never waits. Throws ChannelClosed after close(). */
  send(item: T): void;
  /**
   * End the stream: receivers get the remaining items, then their loops exit. Idempotent.
   * A channel nobody closes fails the run as ChannelDeadlock, naming it, once nothing in
   * flight could send to it again.
   */
  close(): void;
}

/**
 * Create a channel. The name labels the deadlock message; it is not an identity. A receiver
 * on an empty, open channel waits until a send or the close.
 */
declare function channel<T>(name?: string): Channel<T>;

/**
 * Run an async block as a concurrent stage. It starts immediately, not when awaited, and
 * returns its promise.
 */
declare function future<T>(body: () => Promise<T>): Promise<T>;
`;
