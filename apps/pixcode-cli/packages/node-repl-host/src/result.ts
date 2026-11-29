import {
  PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY,
  PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY,
  PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY,
  PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY,
} from "@pixcode/contracts/mcp";
import {
  isOfficialCuaImageRefText,
  OFFICIAL_CUA_FRAME_INTEGRITY_META_KEY,
} from "@pixcode/pixcode-cua/frame-contract";
import { CUA_APP_ASSOCIATIONS_META_KEY } from "@pixcode/pixcode-cua/host-display-contract";
import {
  matchBrowserScreenshotImageIndices,
  type NodeReplRunResult,
  type NodeReplStructuredResult,
} from "@pixcode/core/repl";
import type { NodeReplCallFacts } from "./call-ledger/contract.js";
import type { CallToolResult } from "@modelcontextprotocol/server";

type EmbeddedContentBlock = CallToolResult["content"][number];

interface EmbeddedMcpResult {
  content: EmbeddedContentBlock[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
}

function parseEmbeddedMcpResult(value: string): EmbeddedMcpResult | undefined {
  const trimmed = value.trim();
  const json = trimmed.startsWith("=>") ? trimmed.slice(2).trim() : trimmed;
  if (!json.startsWith("{")) return undefined;
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object") return undefined;
    const candidate = parsed as Record<string, unknown>;
    if (!Array.isArray(candidate.content)) return undefined;
    if (
      candidate.content.some(
        (block) => !block || typeof block !== "object" || typeof (block as { type?: unknown }).type !== "string",
      )
    ) {
      return undefined;
    }
    return {
      content: candidate.content as EmbeddedContentBlock[],
      ...(typeof candidate.isError === "boolean" ? { isError: candidate.isError } : {}),
      ...(candidate.structuredContent && typeof candidate.structuredContent === "object"
        ? { structuredContent: candidate.structuredContent as Record<string, unknown> }
        : {}),
      ...(candidate._meta && typeof candidate._meta === "object"
        ? { _meta: candidate._meta as Record<string, unknown> }
        : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * For multiple observations with screenshots in a cell, only the last raster is given to the model.
 *
 * The model adjusted two observations with screenshots in one cell, and the result included two pictures.
 * The exact-raster gate pressed "Only one final raster is allowed for each result" and the whole frame of atoms was rejected - the model did not get a single one.
 *
 * "The latest one wins" is originally the established semantics of producer: coordinates are only valid for the latest raster.
 * (pixcode-cua's frame-pixel-latest-only test is this contract), old frames have no use value for the model.
 * Therefore, retaining the last pair of image/authority and discarding the earlier pair is consistent with the contract and does not relax access control——
 * Really having two different rasters active at the same time is still not allowed.
 *
 * Only CUA's "image + adjacent authority" atomic pair is processed; images without authority (such as Browser Use screenshots) are not affected.
 */
function keepLatestCuaFrame(results: NodeReplStructuredResult[]) {
  const blocks: EmbeddedContentBlock[] = [];
  const frames: number[][] = [];
  let frameIntegrity: unknown;
  for (const result of results) {
    const content = result.content as EmbeddedContentBlock[];
    const offset = blocks.length;
    let lastFrame: number[] | undefined;
    for (const [index, block] of content.entries()) {
      const next = content[index + 1];
      if (block.type === "image" && next?.type === "text" && isOfficialCuaImageRefText(next.text)) {
        lastFrame = [offset + index, offset + index + 1];
        frames.push(lastFrame);
        frameIntegrity = result._meta?.[OFFICIAL_CUA_FRAME_INTEGRITY_META_KEY];
      }
    }
    // Compact metadata for older frames also expires, binding a copy of the same result to the last frame of that result, retaining other text and error details.
    if (lastFrame && result.isError !== true) {
      const metadataText = JSON.stringify(result.structuredContent);
      for (const [index, block] of content.entries()) {
        if (block.type === "text" && block.text === metadataText) lastFrame.push(offset + index);
      }
    }
    blocks.push(...content);
  }
  if (frames.length <= 1) return { content: blocks, frameIntegrity };
  const dropped = new Set(frames.slice(0, -1).flat());
  return { content: blocks.filter((_, index) => !dropped.has(index)), frameIntegrity };
}

const NO_CALL_FACTS: NodeReplCallFacts = {
  cuaApps: [],
  browserScreenshots: [],
  browserUse: false,
  computerUse: false,
};

/**
 * Assembling MCP tool results. Run result message from Worker, cell can impersonate it, so it is only regarded as content;
 * The trusted key only takes the facts recorded in the main thread's ledger (20-node-repl-call-ledger.md "Result Assembly").
 */
export function toMcpRunResult(
  run: NodeReplRunResult,
  facts: NodeReplCallFacts = NO_CALL_FACTS,
): CallToolResult {
  const textParts: string[] = [];
  // After SDK results are written via a dedicated sink, the second copy cannot be parsed from the run.result/console log.
  // Otherwise, the model's JSON.stringify will reduce the image base64 to ordinary text, destroying the image/image_ref adjacency relationship.
  const structuredResults = run.structuredResults ?? [];
  const embedded =
    structuredResults.length === 0 && !run.error && run.result !== undefined
      ? parseEmbeddedMcpResult(run.result)
      : undefined;
  const responseMeta = { ...run.responseMeta };
  for (const structured of structuredResults) {
    if (structured._meta) Object.assign(responseMeta, structured._meta);
  }
  if (embedded?._meta) Object.assign(responseMeta, embedded._meta);
  // This key determines whether the core will download the original image to disk, and REPL code cannot be allowed to pass through.
  // setResponseMeta fake source; only accept subscripts that match real screenshots in the ledger (see below).
  delete responseMeta[PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY];
  // Same application: The producer's application metadata determines which App's name and icon the tool card displays. it has
  // `projectToHost` -> `nodeRepl.emitStructuredResult` reaches the merge loop above, and that API hangs on the model
  // Visible on REPL globals - emit one copy in the cell to make the card claim to have operated other applications. So here
  // Unconditionally discard and only accept the identity recorded in the ledger by the main thread CUA broker.
  // Reason for repair (MR !3207 review CR-01): It turns out that run.cuaApp and run.browserScreenshotImageIndices are taken, and run is
  // The result message of the Worker, which the cell can impersonate via worker_threads; these two fields are now ignored.
  delete responseMeta[CUA_APP_ASSOCIATIONS_META_KEY];
  delete responseMeta[PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY];
  const cuaApp = facts.cuaApps.at(-1);
  if (cuaApp) responseMeta[PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY] = cuaApp;
  // Same treatment: core labels the session browser_use / computer_use based on these two keys. The key of the same name written by the cell via the writable meta channel
  // All are discarded and only written back based on the fact that two brokers have entered the ledger (session-features-header.md "Supplementary rules for BUA/CUA tags").
  delete responseMeta[PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY];
  delete responseMeta[PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY];
  if (facts.browserUse) responseMeta[PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY] = true;
  if (facts.computerUse) responseMeta[PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY] = true;
  const { content: structuredContent, frameIntegrity } = keepLatestCuaFrame(structuredResults);
  // Silent screenshots also carry verification information, and merging them in the calling order will overwrite the visible frames; only the verification information of the same result of the picture is taken and retained.
  if (frameIntegrity !== undefined && !run.error) {
    responseMeta[OFFICIAL_CUA_FRAME_INTEGRITY_META_KEY] = frameIntegrity;
  } else if (structuredResults.length > 0) {
    delete responseMeta[OFFICIAL_CUA_FRAME_INTEGRITY_META_KEY];
  }
  const structuredContentResult = [...structuredResults]
    .reverse()
    .find((structured) => structured.structuredContent !== undefined);
  const structuredIsError = structuredResults.some((structured) => structured.isError === true);
  if (run.error) {
    // If node_repl uses message-only to hide the common MCP failure prefix, only consume
    // The analysis link in the model results text cannot differentiate between success and failure. Returns error.message and recovery instructions for the failed tool,
    // Generic bridge projects stable flags based on isError, error type, stack and pre-failure log continue omitted.
    textParts.push(run.error.message);
  } else {
    if (run.logs) textParts.push(run.logs);
    if (structuredResults.length === 0 && run.result !== undefined && !embedded) {
      textParts.push(`=> ${run.result}`);
    }
  }

  // After the SDK throws an error, it is still necessary to pass the recovery instructions of the failed tool to exclude duplicate error messages and lost frame references of images.
  const failedContent = structuredResults
    .filter((result) => result.isError === true)
    .flatMap((result) => result.content as EmbeddedContentBlock[])
    .filter(
      (block) =>
        block.type === "text" &&
        typeof block.text === "string" &&
        block.text !== run.error?.message &&
        !isOfficialCuaImageRefText(block.text),
    );

  const content = [
    ...(run.error
      ? failedContent
      : structuredResults.length > 0
        ? structuredContent
        : (run.images ?? []).map((image) => ({
            type: "image" as const,
            data: image.base64,
            mimeType: image.mimeType,
          }))),
    ...(structuredResults.length > 0
      ? // Structured observations already carry screenshots; when the model emitImages the same image again, only the copy in the structured results is retained.
        // Deduplication must be byte-for-byte equal: the original pixels of the screenshot and its frame_id binding are retained, and different pictures are still rejected by frame verification.
        (run.images ?? [])
          .filter(
            (image) =>
              !structuredContent.some(
                (block) =>
                  block.type === "image" &&
                  (block as { data?: string }).data === image.base64,
              ),
          )
          .map((image) => ({
            type: "image" as const,
            data: image.base64,
            mimeType: image.mimeType,
          }))
      : []),
    ...(embedded?.content ?? []),
    ...(textParts.length > 0 ? [{ type: "text" as const, text: textParts.join("\n") }] : []),
  ];

  // Text leading causes some compatible gateways to discard subsequent images, retaining the atomic pairs referenced by the image and the immediately adjacent frame when moving.
  const mediaBlocks: EmbeddedContentBlock[] = [];
  const remainingBlocks: EmbeddedContentBlock[] = [];
  for (const [index, block] of content.entries()) {
    const isFrameReference =
      block.type === "text" &&
      content[index - 1]?.type === "image" &&
      isOfficialCuaImageRefText(block.text);
    if (block.type === "image" || isFrameReference) mediaBlocks.push(block);
    else remainingBlocks.push(block);
  }
  const orderedContent = [...mediaBlocks, ...remainingBlocks];
  // Only the screenshot bytes confirmed by the ledger are used to write back the index according to the final position to avoid mislabeling other pictures after sorting.
  const images = orderedContent.flatMap((block, index) =>
    block.type === "image" ? [{ index, base64: block.data, mimeType: block.mimeType }] : [],
  );
  const browserScreenshotContentIndices = matchBrowserScreenshotImageIndices(
    images,
    facts.browserScreenshots,
  ).map((index) => images[index]!.index);

  return {
    content:
      orderedContent.length > 0 ? orderedContent : [{ type: "text" as const, text: "(no output)" }],
    ...(run.error || embedded?.isError || structuredIsError ? { isError: true } : {}),
    ...(structuredContentResult?.structuredContent !== undefined
      ? { structuredContent: structuredContentResult.structuredContent }
      : embedded?.structuredContent !== undefined
        ? { structuredContent: embedded.structuredContent }
        : {}),
    ...(Object.keys(responseMeta).length > 0 ||
    (run.images?.length ?? 0) > 0 ||
    structuredContent.some((block) => block.type === "image")
      ? {
          _meta: {
            ...responseMeta,
            ...((run.images?.length ?? 0) > 0 || structuredContent.some((block) => block.type === "image")
              ? { "pixcode/nodeReplEmittedImage": true }
              : {}),
            ...(browserScreenshotContentIndices && browserScreenshotContentIndices.length > 0
              ? {
                  [PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY]:
                    browserScreenshotContentIndices,
                }
              : {}),
          },
        }
      : {}),
  };
}
