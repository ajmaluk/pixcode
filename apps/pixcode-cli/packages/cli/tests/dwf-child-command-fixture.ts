import { Readable } from "node:stream";
import type { RunContext } from "@pixcode/shared-types";

export const createCapturedStdout = () => {
  let output = "";
  return {
    output: () => output,
    stream: {
      isTTY: false,
      write: (chunk: string | Uint8Array): boolean => {
        output += typeof chunk === "string" ? chunk : chunk.toString();
        return true;
      },
    } as unknown as NodeJS.WriteStream,
  };
};

/**
 * RunContext of the child process context: stdin must be **true** Readable (childMain uses it to build readline,
 * The `{ isTTY: false }` in cli.unit.test.ts will cause readline to throw an error directly if stdin is false).
 * Here is an empty stream with immediate EOF: the script in this use case does not send ask, and the parent process has no response to feed.
 */
export const createChildContext = (
  argv: string[],
): { ctx: RunContext; stdout: () => string; stderr: () => string } => {
  const stdout = createCapturedStdout();
  const stderr = createCapturedStdout();
  return {
    ctx: {
      argv,
      stderr: stderr.stream,
      stdin: Readable.from([]) as unknown as NodeJS.ReadStream,
      stdout: stdout.stream,
    },
    stdout: stdout.output,
    stderr: stderr.output,
  };
};
