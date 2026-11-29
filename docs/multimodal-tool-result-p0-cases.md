# Multimodal Tool Result P0 Regression Cases

## Goal

Verify that when PixCode converts MCP/built-in tool results to Anthropic `tool_result.content[]`, multi-block text, images, and status text are not silently lost in the account provider Anthropic-compatible interface.

This case set simultaneously covers two boundaries:

```text
Tool/MCP CallToolResult
        ↓
PixCode model-content projection
        ↓
Anthropic tool_result.content[]
        ↓
account provider compatibility projection
        ↓
model-visible content
```

The P0 runner reads only environment variables and does not store API keys in code or fixtures:

```bash
ANTHROPIC_API_KEY=... \
PIXCODE_MODEL=glm-x-preview-f \
PIXCODE_BASE_URL=https://api.anthropic.com/api/anthropic \
node scripts/multimodal-tool-result-p0.mjs
```

## Cases

| ID                         | Input block order                                                 | Goal                                                             | Failure meaning                                            |
| -------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------- |
| `text-three-blocks`        | `text0, text1, text2`                                             | All three nonces are visible and order is unchanged              | Compatibility layer silently discards later text           |
| `mcp-text-image-text`      | `text, image, text`                                               | Both texts and the marker inside the image are visible           | Ordinary MCP mixed results lose blocks                     |
| `android-screenshot-shape` | `text, image`                                                     | metadata and marker inside screenshot are simultaneously visible | Android screenshot image is lost                           |
| `ios-screenshot-shape`     | `text, image`                                                     | metadata and marker inside screenshot are simultaneously visible | iOS screenshot image is lost                               |
| `browser-multiple-images`  | `imageA, imageB, text`                                            | Both images and text are visible                                 | Browser Use later images or text are lost                  |
| `cua-observation`          | `image, frame_ref, ax_tree, outcome`                              | raster, frame, AX tree, and outcome are all visible              | CUA status barrier/action constraints are lost             |
| `multiple-tool-results`    | Two independent `tool_result`s, each containing two text segments | Results for each `tool_use_id` are completely visible            | Projection truncation occurs between multiple tool results |

All markers are uniquified by a nonce generated on each run; prompts do not contain marker values, avoiding the model guessing answers from instructions.

## Determination

- `PASS`: HTTP 200, model output contains all markers for that case, and order is correct.
- `FAIL`: HTTP 200 but any marker is missing, or order is wrong.
- `BLOCKED`: the model service returns service states such as 403, 429, or 529; it cannot be judged as chain pass or failure.

`scripts/multimodal-tool-result-p0.mjs` verifies only compatibility-interface semantics; the real PixCode chain needs separate confirmation that PixCode's emitted original `content[]` matches tool output.

Captured results serve only as chain evidence; API keys or image base64 are not written into test fixtures.
