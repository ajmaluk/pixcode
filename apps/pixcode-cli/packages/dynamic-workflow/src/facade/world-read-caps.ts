/**
 * Upper bound constant for world-read.
 *
 * **Execution in the driver, constants in the pure package**, there is a reason why the two things are separated: only the driver side can "not produce"——
 * Letting ripgrep stop at 2,000 entries is better than materializing a million entries and looking back. But the constant belongs to the contract and not the driver
 * Private: The use cases on the engine and compilation sides must be asserted according to them, and a number written only in the driver can only be copied once in the test.
 * So one day the two portions were not equal.
 *
 * The overflow strategy is **Reject Node** (`WorldReadCapExceeded`, the script can `catch`), never truncate and add a flag.
 * Truncation gives a quietly incomplete view of the world to the script, which then uses it to fan out—fan out is the expensive step.
 */

/**
 * `world.run` Journal budget per output (16 MiB). It is not a model context budget: `dwf_node.result_json`
 * Save the result as it is and replay it in resume, so the value obtained by the script and the value in the journal must be the same byte by byte - if it exceeds the limit,
 * Rejected, cannot be truncated. If the script wants bounded output, declare it with `opts.output` (`"discard"` / `{ tail }`) at the call point.
 * Two copies are the same bounded thing. The upper limit of `{ tail: n }` also takes this number.
 */
const RUN_STREAM_MAX_BYTES = 16 * 1024 * 1024;

/** Upper bound for grep/git.diff/git.log. Numbers are contracts (see top of this module). */
export const WORLD_READ_CAPS = {
  /**
   * The maximum number of matching files for `files.glob`. Previously, glob did not have its own cap, so the file system
   * The default value of the port for UI tools (100, mtime descending order) takes effect silently - exactly what this registry wants to prohibit
   * "Silent clip to upper limit". All world-read caps must have names here.
   */
  globMaxFiles: 2000,
  /** The maximum number of hits for `files.grep`. */
  grepMaxMatches: 2000,
  /** `files.grep` The maximum number of bytes after serialization (and the upper limit of the number of entries **first come, first rejected**). */
  grepMaxSerializedBytes: 256 * 1024,
  /** The maximum number of bytes output by `git.diff`. */
  gitDiffMaxBytes: 512 * 1024,
  /** The maximum number of items that can be requested in `git.log`; if it exceeds the limit, it will be rejected in a structured manner instead of silently reaching the upper limit. */
  gitLogMaxCount: 100,
  /** `git.log` The number of entries when count is not specified. */
  gitLogDefaultCount: 20,
  /** Maximum number of bytes of stdout when `world.run` `output: "full"` (reject no truncation, cap+1 probe). */
  runStdoutMaxBytes: RUN_STREAM_MAX_BYTES,
  /** The maximum number of bytes of stderr when `world.run` `output: "full"` (same as above). */
  runStderrMaxBytes: RUN_STREAM_MAX_BYTES,
  /** `world.run` Wall clock (ms) when timeoutMs is not specified. **Unlimited Clamp**: Designed for real long-distance testing. */
  runDefaultTimeoutMs: 300_000,
} as const;
