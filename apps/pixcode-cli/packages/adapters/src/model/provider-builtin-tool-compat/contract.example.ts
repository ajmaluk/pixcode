/**
 * provider-builtin-tool-compat Standard call example: in SSE transform frame by frame rewriter, retransmit the buffer frame when the stream ends.
 */
import { ProviderBuiltinToolStreamRewriter, type SseFrame } from "./contract.js";

export function exampleRewriteFrames(
  frames: ReadonlyArray<{ frame: SseFrame; parsed: Record<string, unknown> | undefined }>,
): SseFrame[] {
  const rewriter = new ProviderBuiltinToolStreamRewriter();
  const output: SseFrame[] = [];
  for (const { frame, parsed } of frames) output.push(...rewriter.push(frame, parsed));
  output.push(...rewriter.finish());
  return output;
}
