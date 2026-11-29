# MCP Tool Output Budget

## Background

An MCP server is an external input source, and tool results cannot be trusted by default for their size. Previously, MCP images were converted into model-visible inline image blocks; `resultBudget` counted only the placeholder text via `modelMessageContentToText`, so large base64 images were not truncated at the tool-result layer. Although the main model request still has a 4 MiB media budget, a single MCP screenshot of about 2 MiB can still exceed a provider/proxy HTTP body limit and trigger a 413.

## Goals

- MCP text results continue to be constrained by `resultBudget`.
- When an ordinary third-party MCP image's base64 payload exceeds 200 KiB, it is no longer inlined into the model request.
- The retained `node_repl/js` is browser use's trusted host tool; when its `nodeRepl.emitImage(...)` image exceeds 200 KiB, it is first compressed into the budget, and on success continues to enter the model as an image block rather than directly losing visual capability.
- An over-limit MCP image that cannot be compressed saves a local artifact copy, and the model receives only the artifact path/URI and size notes.
- Without an artifact store, an over-limit image still must not continue to be inlined; it must degrade to a text explanation.
- The session/task semantics of desktop `desktop-continuous` and mobile `web-remote-replayable` are unchanged; this is tool-result projection inside the agent runtime and does not change remote-control owner, queue, or snapshot boundaries.

## Design

The MCP tool handler normalizes the result immediately after calling `McpPort.callTool`, rather than waiting until `formatModelContent`. The reason is that the handler owns `artifactStore`, `sessionId`, `turnId`, and `toolCallId` and can save a copy; `formatModelContent` has only the output and cannot persist to disk.

Normalization rules:

1. When `type: "image"` and `data` / `mimeType` are valid, compute the UTF-8 byte count of the base64 payload.
2. When the payload does not exceed `200 * 1024` bytes, keep it inline, compatible with small images and existing visual capability.
3. For host images with `serverName=node_repl && toolName=js`, first call `ImageProcessorPort.prepareForModel`:
   - The base64 payload limit is fixed at `200 * 1024` bytes;
   - The decoded binary limit is fixed at `floor(200 * 1024 * 3 / 4) = 153600` bytes, ensuring the re-encoded base64 does not exceed the boundary;
   - The longest-edge limit is 2000, consistent with the readable size of existing `Read` model images;
   - Reuse the adapter's existing candidate sequence: format preservation/PNG optimization, 2000-boundary scaling, JPEG quality ladder, PNG quantization, progressive scaling, and only finally a low-quality small-size JPEG fallback; adding another codec in the MCP bridge is prohibited.
4. After a host image is compressed successfully, it must be re-validated by actual base64 byte count as `<= 200 KiB`, and only the transformed `data` / `mimeType` is given to the model as an image block; the original image does not enter the provider request.
5. Ordinary third-party MCP images do not run CPU-intensive compression and still go directly to the artifact strategy, avoiding turning untrusted MCP payloads into a general image-decoding attack surface.
6. When a host image lacks `ImageProcessorPort`, decoding/compression fails, or defensive re-validation still exceeds the budget, it also enters the original tool artifact degradation. Prefer `writeToolResultBinaryArtifact` to save the decoded binary, choosing an extension such as `.png` / `.jpg` / `.gif` / `.webp` by `mimeType`; the model sees only the local path/URI.
7. The model-visible content block is replaced with text: explaining that the MCP image has been saved, the local path/URI, the original size, and the threshold.
8. If the current artifact store does not yet support binary writes, fall back to a text artifact: the JSON contains `dataUrl`, `mimeType`, the server/tool name, the original base64 byte count, and the generation time.
9. If the artifact store is unavailable, replace it with a text explanation explicitly stating that no copy was saved, avoiding continued sending of large base64.

### Scope and State Combinations

| Source         | Original base64 | ImageProcessor                          | Result                                               | Status   |
| -------------- | --------------: | --------------------------------------- | ---------------------------------------------------- | -------- |
| `node_repl/js` |    `<= 200 KiB` | Any                                     | Original image inline                                | accepted |
| `node_repl/js` |     `> 200 KiB` | Compressed into budget successfully     | Compressed image inline                              | accepted |
| `node_repl/js` |     `> 200 KiB` | Missing/failed/re-validation over limit | Original image artifact or no-store text degradation | accepted |
| Other MCP      |    `<= 200 KiB` | Any                                     | Original image inline                                | accepted |
| Other MCP      |     `> 200 KiB` | Any                                     | Original image artifact or no-store text degradation | accepted |

This change occurs only at the agent tool-result projection stage; it adds no protocol fields, changes no session/task state, and does not distinguish `desktop-continuous` from `web-remote-replayable`: both ends share the same budgeted tool result.

## Verification

- Small MCP images still project as image blocks.
- Large MCP images are replaced with text; when the binary artifact store is supported, the decoded image bytes are saved and the image path/URI is returned.
- Over-limit PNG/JPEG from `node_repl/js` is compressed into an image block of no more than 200 KiB base64 when `ImageProcessorPort` is available, and no artifact is written.
- When host image compression fails or the compressed result still exceeds the boundary, it is not inlined and the original image artifact continues to be saved.
- The real Jimp adapter covers both the 2000 longest-edge and 200 KiB base64 budgets for PNGs with long-page screenshot proportions.
- The old artifact store can still fall back to a JSON artifact, and the model request contains no original base64.
- Without an artifact store, large images are still replaced with text and do not enter the model request.
- Run the MCP bridge and runtime tool loop related unit tests.
- Run `pnpm typecheck` and `pnpm lint`.
