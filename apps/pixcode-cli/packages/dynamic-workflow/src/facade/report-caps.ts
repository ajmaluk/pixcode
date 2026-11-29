/**
 * Upper bound constant for `report`.
 *
 * and `world-read-caps.ts` are divided into two modules because the **execution sides of the two are different**: the upper limit of world-read is given by
 * driver execution (only it can "not produce" - let ripgrep stop at 2000 entries), the upper limit of report is determined by **engine core**
 * Execution (report is just the driver, it ends when the journal is dropped in the core). The same module will lead readers to think that they are composed of
 * The same side is mandatory; the fact that the numbers are all contracts makes the two places the same.
 *
 * The strategy for overflow is to fail the entire run (`ReportCapExceeded`) instead of rejecting the node like world-read does.
 * This is not a judgment of severity but of the fact that channel is denied: `report` returns `void` and there is no place for `catch` in the script.
 * Precisely because the script author cannot write the recovery path, these two numbers must be so wide that a reasonable script will never touch them.
 */

/**
 * The maximum number of reports per run, the number of serialized bytes per run, and the total number of run-level bytes. Numbers are contracts (see top of this module).
 *
 * The real limited resource is bytes (two copies of each entry are stored on the disk: one for the node row and one for the event); the number of entries and the bytes of a single entry are just its
 * Two agents. The three together give a worst-case scenario: a run item is at most 1 GiB, and about 2 GiB on disk.
 */
export const REPORT_CAPS = {
  /**
   * The maximum number of `report` items in a run. Originally 256: That was set according to "same width" when the node upper limit (100) was still there.
   * After the node upper limit is deleted, a fan-out of "one report per task" can reasonably hit it, and the cost of hitting it is the entire run
   * fail. The number of items itself is not expensive: no reader will read items beyond the display range into memory (docs/execution-engine.md
   * "Reading the journal"), the total amount on disk is managed by {@link REPORT_CAPS.maxBytesPerRun}.
   */
  maxItemsPerRun: 65_536,
  /**
   * The maximum number of bytes after serialization of a single item. Originally 32 KiB; the 1 MiB boundary comes from an item that needs to fit into a protocol
   * message (the upper limit of a single frame is 16 MiB, and the billboard and event log page is 4 MiB with at least one), and provides the ability to read the entire item.
   * Reader allowance - Cold replay and GetWorkflowRun can read up to 64 items at a time, which is up to 64 MiB of transient memory.
   * For larger output, use `artifact.file` (limited to 20 MiB, read in blocks).
   */
  maxItemSerializedBytes: 1024 * 1024,
  /**
   * The upper limit of the total number of serialized bytes for all items in a run. Without it, 65,536 entries × 1 MiB is 64 GiB
   * item (128 GiB on disk). During resume, `sumResultBytes` is used to resume from journal, continuously across resume.
   */
  maxBytesPerRun: 1024 * 1024 * 1024,
} as const;
