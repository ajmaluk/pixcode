# Read Tool

## position

`Read` reads files in the local file system, covering text, images, videos and PDFs; Jupyter Notebook is a follow-up implementation.

## Enter contract

`Read` inputs are strict objects:

| Field | Type | Required | Description |
| ----------- | -------- | ---- | ------------------------------------------------------------------------------------- |
| `file_path` | `string` | Yes | The path to be read; the relative path is parsed according to session cwd, and the absolute path will be normalized and handed directly to the file system adapter |
| `offset` | `number` | No | The row from which to start reading, a non-negative integer. Default starts with `1` |
| `limit` | `number` | No | How many lines to read, positive integer |
| `pages` | `string` | No | PDF page number range, such as `1-5`, `3`, `10-20`; up to 20 pages at a time |

Design requirements:

- The model prompt must be clear. `file_path` can use an absolute path or a path relative to the session cwd; it will be standardized to an absolute path at runtime. The model side should give priority to using the absolute path provided by the user or the absolute path that has been parsed to avoid path ambiguity.
- `offset`, `limit` are only used for large files or known target ranges. `offset` adopts model-visible line number semantics: `0` and `1` both mean starting from line 1; the adapter internally converts this to a zero base line offset.
- When `limit` is not passed explicitly, the first `2000` lines are read by default; when `limit` is passed explicitly, `limit` lines are read.
- Only when the model of the current turn explicitly `supportsPdf=true`, the provider-visible schema and executor schema both contain `pages`; `false` / `undefined` maintains the existing Read shape and does not accept this field.
- PDF `pages` supports single page `N`, closed interval `N-M` and open tail interval syntax `N-`. Page numbers start at 1; there is a maximum of 20 pages at a time, so open tail intervals are rejected as "more than 20 pages" rather than expanded locally to an arbitrary upper limit.
- The model prompt must be clear: when the user provides images, screenshots or supported image paths, `Read` must be used first. Do not use `Bash` to read base64, call `file`/`identify` or write temporary scripts to replace visual reading. `Bash` is only useful for listing directories, searching paths, or handling file types that are not currently supported by `Read`.
- The current implementation supports text, common images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`), videos (`.mp4`, `.m4v`, `.mov`, `.webm`, `.mkv`, `.avi`) and PDFs open according to model capability conditions. Jupyter Notebook, SVG, and device paths are still follow-on implementations; unimplemented capabilities must not be written to the provider-visible prompt.
- provider-visible Description: The range reads a line written as "When you already know which part of the file you need, only read that part..."; when PDF is supported, the PDF sentence is connected to the end of the image line (the same line). Not to mention Jupyter Notebook (not implemented); videos are on their own line, after the image line.

### Input correction

Models often write `offset` / `limit` as an array, string, negative number or `0`, or use `length` instead of `limit`. `Read` runtime schema before verification
Correct the input in the following order, and then enter the field verification:

1. When `offset` or `limit` is an array with only one element, replace it with this element.
2. When `offset`, `limit`, and `length` are strings, and the leading and trailing blanks are removed and the format looks like `^[-+]?\d+(\.\d+)?$`, replace them with corresponding numbers (for example, `"50"`, `" -1 "`).
3. Delete `offset` when `offset` is a finite number less than `0`.
4. Delete `limit` when `limit` is a finite number less than or equal to `0`.
5. When there is `length`: there is no `limit` (including the situation just deleted in Article 4) and `length` is a finite number greater than `0`, write it to `limit`; `length` is always deleted.

Other fields are not rewritten, and values ​​of other types are submitted to field verification as they are (for example, `limit: "abc"` will still be returned as a type error, `limit: "1.5"` will fail to be verified as an integer).
The corrected input is used for both JSON Schema validation, hooks, permissions, and handlers; the provider-visible schema remains unchanged. Remove `offset` and read from line 1,
Delete `limit` and read the default number of lines.

Reason for fix: `limit: -1`, `limit: 0` originally passed JSON Schema (which did not check `exclusiveMinimum`), and then were passed by runtime schema inside handler
Rejected, model received raw ZodError JSON; `offset: -5`, `limit: [50]`, `limit: "50"` received parameter errors; `length` was silently discarded. These input
The intention is clear, read it directly after correction, and prevent the model from spending another round of retry.

## Output contract

The output is a union differentiated by `type` (`notebook` is a subsequent implementation item):

| `type` | content |
| ---------------- | ------------------------------------------------------------ |
| `text` | `filePath`, `content`, `numLines`, `startLine`, `totalLines` |
| `image` | base64 image, MIME type, original size, optional size information |
| `video` | base64 video, MIME type, original size |
| `notebook` | notebook path and cells |
| `pdf` | PDF path, base64, original size |
| `parts` | PDF page extraction results, output directory, number of pages, original size |
| `file_unchanged` | File path. Indicates that the same range has been read before and has not changed |

The visible result of the model is not simple JSON:

- The text content must be visible and serialized output through a special model, and cannot use the general `JSON.stringify(output)`.
- Line numbers will be added to the text content, and the format is similar to `cat -n`. The current provider-visible format is `<lineNumber>\t<fileContentLine>`.
- The line number and the first tab are the Read view prefix and do not belong to the file content; all characters after the first tab, including extra tabs and space indentation, are the actual content that should be copied by subsequent `Edit.old_string`.
- The text read result is Unicode logical text decoded by the filesystem adapter. The adapter must automatically recognize UTF-8, UTF-16LE and common Chinese legacy encodings (GB2312 / GBK / GB18030), and save the original encoding in metadata for subsequent mutation tools to write back with fidelity; the model does not need to and should not be edited through shell or script transcoding.
- To be compatible with history sessions, log playback and model caching, `Edit` line number prefix stripping must accept both `<lineNumber>\t<fileContentLine>` and `<lineNumber>: <fileContentLine>`; currently `Read` output uses the former to keep the provider-visible baseline consistent.
- After successfully reading non-empty text, the provider-visible tool result only contains conditionally generated freshness / truncation reminder and body text with line numbers, without appending historical suffixes such as malware reminder.
- User-submitted text file attachments are combined into `Called the Read tool...` and `Result of calling the Read tool...` reminders. Reminder bodies of the same attachment are connected using single line breaks; different attachments still use double line breaks in the same mid-conversation system turn. When the attachment exceeds the default maximum number of lines, the prompt must be explicitly truncated to the first `2000` lines and prompted to continue reading the file as needed.
- When the text is empty, it is distinguished by the reading result (the content is a warning packaged by system reminder):
  - Empty file (`totalLines` is 0, or has only 1 line and is empty): `Warning: the file exists but the contents are empty.`
  - When the file has multiple lines and offset points to a blank line: a blank line with a line number (such as `3\t`) is returned without warning.
  - offset exceeds the number of file lines (`numLines = 0` and `totalLines > 0`): `Warning: the file exists but is shorter than the provided offset (<offset>). The file has <totalLines> lines.`
- The text structured output should carry metadata such as the original file size, actual number of bytes read, and whether to truncate, for display by UI/PixCode app-server/debug; the visible text of the model still only displays line number content or operable errors.
- Images are converted into provider-visible image content blocks. For Anthropic wire format,
  The `Read` image result must fall into the `content` array corresponding to the tool result, for example
  `{ type: "image", source: { type: "base64", data, media_type } }` instead of
  Insert the `{ type: "image", base64, mimeType }` JSON string into `tool_result.content`.
  At the AI ​​SDK boundary, the equivalent internal shape is
  `output: { type: "content", value: [{ type: "image-data", data, mediaType }] }`.
- The provider-visible `content` of the image tool result only contains the media block. Even if the image is scaled, the original size, display size and coordinate conversion ratio are only retained in the structured output, and no additional text block is inserted to prevent the image result form from drifting with whether it is resized or not.
- For OpenAI-like chat providers (`openai`, `openai-compatible`, `gateway`),
  AI SDK will serialize the structured `content` JSON of the tool result into text; therefore
  `Read` image results must be split into short text tool result placeholders at the provider adapter boundary
  and a subsequent synthetic user media message. The synthesized user message must appear in consecutive
  After the tool-result message, avoid interrupting the OpenAI tool call / tool result pairing.
- The image payload is the structured media content during the model request period; session event, DB tool output,
  TUI/debug displays should only save short text summaries or artifact references and should not persist base64 image text.
- The video result is not transcoded or compressed, and is projected using the provider-neutral video block; the provider adapter then presses the endpoint to convert it to `video_url` or video source. When there is no native video part in the tool result, keep the short text tool result, and append the synthesized user media message after the consecutive tool-result blocks.
- If the successful result of Read is entirely composed of data-backed image/video/file block, the complete media snapshot must be written
  artifact store, and recorded in the corresponding `ToolStateCompleted.attachments` in the original order; `completed.output` still only retains
  Short text summary. Both cold recovery and in-session model switching rebuild the provider-neutral block from the attachment artifact,
  The current provider is then projected to base64 wire, and the single request payload cannot be regarded as the DB fact source.
- notebook is converted into notebook cell tool result.
- PDF is injected as a native `application/pdf` file block when `pages` is not passed; when `pages` is passed, a fixed summary and JPEG page images arranged in ascending order of page numbers are returned.
- Return a fixed stub when repeatedly reading unchanged files, allowing the model to reference the previous read results in the context.

PixCode needs to separate internal structured output and model visible serialization to avoid coupling between UI, SDK, and provider.

## PDF Execution and Result Contract

PDF implementation does not have Poppler built in, nor does it introduce Python, PDFium, Pillow, PDF.js or additional fallbacks. provider-visible copy uses the fixed copy listed in this section as a verbatim baseline. `PdfDocumentPort` is only responsible for external command I/O; core is responsible for capability judgment, page number semantics, file budget and model result assembly.

```text
Read(file_path=.pdf)
        |
        +-- current turn supportsPdf !== true --> original Read schema / original text branch
        |
        +-- supportsPdf === true
              |
              +-- pages omitted
              |     +-- pdfinfo best effort (10s)
              | +-- known pages > 10 --> required pages
              |     +-- <= 20MiB + %PDF- magic --> native PDF block
              |
              +-- pages present
                    +-- supportsImages === false --> <tool_use_error>
                    +-- validate N / N-M / N- and <= 20 pages
                    +-- pdftoppm -jpeg -r 100 (120s, PATH)
                    +-- existing image preparation per page
                    +-- summary text + ordered page images
```

### Dependencies and process boundaries

- `pdfinfo` and `pdftoppm` are started directly through `ExecutionPort` with executable + argv, disabling shell string splicing.
- Poppler only resolves from the runtime environment `PATH`. PixCode does not download, compile, or package Poppler with Desktop / SEA / remote runtime.
- `pdfinfo` only tries its best to detect the total number of pages when `pages` is not passed, with a timeout of 10 seconds; ordinary execution or parsing failure does not prevent subsequent native PDF reading, but `cancelled` generated by runtime shutdown or user cancellation must bubble up along the tool executor cancellation path.
- `pdftoppm` first uses `-v` to do a 5-second availability check, and then renders with `-jpeg -r 100`; the detection result is `exitCode=0`, or `exitCode!=127` and stderr is not empty. It is considered available. Returns verbatim `pdftoppm is not installed. Install poppler-utils (e.g. \`brew install poppler\` or \`apt-get install poppler-utils\`) to enable PDF page rendering.` when the command is missing. Child process rendering timeout is 120 seconds. Only the PDF `pages` branch uses the outer Read executor budget of 150 seconds, leaving room for availability checks, page image normalization, and temporary directory cleanup; other Read calls remain at 30 seconds. Only successful availability checks are cached to avoid having to restart the process after installing Poppler.
- Use a unique temporary directory for page rendering and clean it up uniformly after success, failure, cancellation and timeout. Temporary directory creation, enumeration, and page reading failures are uniformly mapped to `io_error`; cleanup failures must not overwrite existing Poppler main errors. A maximum of 20 pages at a time, so the page file can be read in parallel after rendering is complete, without introducing a 600-page streaming protocol.

### File and page boundaries

- The maximum size of native PDF without `pages` is `20MiB`; first verify ordinary files, non-empty and `%PDF-` magic.
- The maximum page extraction input passed to `pages` is `100MiB`; `offset` / `limit` does not take effect for PDF.
- If the total number of known pages exceeds 10 and `pages` is not passed, a clear error will be returned, prompting the use of `pages`; a maximum of 20 pages can be requested at one time.
- PDF `pages` syntax and 20 page limit must be completed before the Read `validateInput` phase, PreToolUse Hook and permission checks. Use `errorCode=7` and fixed copy for illegal syntax; use `errorCode=8` and fixed copy for pages exceeding 20 pages; executors are uniformly projected to `<tool_use_error>`, and handlers do not splice error envelopes by themselves.
- The following file errors use fixed copy and remain verbatim: non-ordinary files use `Path is not a regular file: <path>`; native PDFs exceeding 20MiB use `PDF file exceeds maximum allowed size of 20MB.`; paged extraction inputs exceeding 100MiB use `PDF file exceeds maximum allowed size for text extraction (100MB).`; missing `%PDF-` magic uses `File is not a valid PDF (missing %PDF- header): <path>`. Ability to combine, dependency injection, cancellation and temporary directory I/O using local stable errors.
- The `Wrong page range given` of `pdftoppm` must be mapped to an explicit error containing the total number of pages in the document and the legal range; where `last page (0)` maps to `corrupted` and returns an explicit copy of the empty page tree. The input side only recognizes Poppler explicit `I/O Error:` / `Permission Error:`; password protection is only recognized by `password` diagnostics in stderr; corruption is only recognized by `damaged` / `corrupt` / `invalid` or known trailer/xref structure errors. Processes that succeeded but did not generate a page image are also mapped to explicit `corrupted`; unrecognized stderr uses `process_failed`, missing Poppler, cancellation and timeout use their respective stable errors.
- The mapping of `PdfDocumentPortError` to Read tool error code is maintained by core single point: `unavailable -> PDF_CONFIGURATION_ERROR`, `corrupted -> PDF_INVALID`, timeout, password protection, page number out of bounds, permissions, general I/O and unknown process failure use independent `PDF_*` error codes respectively; cancel and continue to follow the cancellation path of the executor and cannot be downgraded to a business error.
- `pages` only takes effect for `.pdf`; compatibility calls that pass `pages` to non-PDF must not change the existing behavior of normal Read.

### Provider-visible tool result

- `pages` is not passed: `PDF file read: <filePath> (<size>)`, and native PDF file block is carried.
- Pass `pages`: `PDF pages extracted: <count> page(s) from <filePath> (<size>)`, followed by page images in ascending order of original page numbers.
- The file size uses one decimal place and removes the trailing `.0` format, such as `1536 bytes -> 1.5KB`, `2048 bytes -> 2KB`.
- Does not generate `<Page_N_image>`, `<Page_N_parse_result>`, text layers, PNGs or 120 DPI, nor does it preserve the old 600 page semantics.
- Anthropic Messages and OpenAI Responses preserve structured text/media tool results. OpenAI Chat Completions follows the existing general projection of PixCode: `role: tool` contains the above summary and page-by-page image text placeholders, and the actual page images enter a synthetic user message immediately following the consecutive tool-result messages in the original order; PDF does not add exclusive placeholder suppression rules.
- live, resume, fork and cold start restore the same order through the existing tool media artifact + `modelContentLayout`, without adding a new PDF-specific manifest or persistence protocol.
- E2E must initiate the `Read` tool call from the real runtime and have the final OpenAI Chat Completions HTTP body asserted by the local provider capture endpoint; tests must not call the message conversion helper directly. The first tool-result request and the cold-resume request after recreating the runtime must contain the same summary and in-sequence page image data URL to cover the complete links to executors, artifact persistence, history recovery, and provider serialization.
- `supportsPdf` and `supportsImages` are independent: native PDF without `pages` only depends on `supportsPdf`; when `pages` is present and the model explicitly does not support images, a unified tool error is returned before any Poppler I/O.
- Read images, PDF page images, native PDFs and videos share `40MiB` Request media aggregation budget, press full
  data URL bytes meter; individual videos must still meet the `30MiB` original file limit. No increase
  PDF exclusive budget or exemption. The budget only applies to the current provider request copy and continues to use the existing
  The latest user media is given priority, historical media is retained according to recency, and placeholder semantics are stabilized.

## Behavioral semantics

Core process:

1. Press session cwd to expand relative paths and normalize to absolute paths.
2. The current version does not hard deny paths outside the workspace, but only retains absolute path normalization; later, the filesystem permission adapter takes over the ask/deny policy of reading and writing outside the workspace.
3. Verify PDF page number range.
4. Perform permission deny rules and special path verification.
5. Select a read strategy by type.
6. Implement token/size restrictions on text and notebooks.
7. Text files are uniformly completed by `FileSystemPort` from bytes to Unicode decoding, LF normalization, original `encoding` and `lineEndings` records; when it cannot be reliably determined to be text or contains mixed/unsupported encoding, a stable `unsupported` error is returned, and garbled characters are not displayed to the model.
8. Record `readFileState` for read-before-write protection of subsequent `Edit` and `Write`.
9. Repeated reading dedup only compares the view of the latest record of the file: this view comes from Read, the offset/limit is the same as this time,
   If the file mtime/size has not changed, `file_unchanged` will be returned. The recorded status after Edit/Write is written does not participate in dedup.
   The subsequent Read returns the file content (the model has not seen the written content); after reading other ranges in the middle, reading the original range will also return the content.
10. Reuse existing size, API byte budget and token budget compression for image and PDF extraction pages.
11. Perform format recognition and `30MiB` input upper limit verification on the video without transcoding or compression.
12. Large PDFs require paged reading or page extraction.

### Video Budget

- `READ_VIDEO_MAX_INPUT_BYTES = 30 * 1024 * 1024`, check by raw bytes.
- Support for MP4, M4V, MOV, WEBM, MKV and AVI; extension-to-MIME mapping shares the same source of truth as prompt attachment parsing.
- Overrun files return stable errors; model-I/O records must be desensitized to video base64 text.

### Image budget and compression

PixCode's picture `Read` adopts a multi-stage protection strategy, using the longest side
`2000px` upper limit:

- `READ_IMAGE_MAX_BASE64_BYTES = 5 * 1024 * 1024`. This is the provider/API side
  Base64 payload hard upper limit, the verification object is the length of the base64 string, not the original bytes.
- `READ_IMAGE_TARGET_BYTES = READ_IMAGE_MAX_BASE64_BYTES * 3 / 4`. This is the default raw
  bytes target, about `3.75MiB`, used to leave safe space before base64 expansion.
- `READ_IMAGE_MAX_DIMENSION = 2000`. When the longest side of the image exceeds this value, it will be scaled down and not enlarged.
  Small picture.
- `READ_IMAGE_MAX_INPUT_BYTES = 20 * 1024 * 1024`. Images exceeding the input size are being read
  Bytes before returning a stable error to avoid reading very large media into memory.
- Empty images must return a stable error, and sending empty base64 to the provider is not allowed.
- Image MIME is subject to magic bytes detection, and the extension is only used when entering the image path and unknown format.
  fallback.
- If the raw bytes, base64 bytes and size of the original image are within the budget, keep the original bytes.
- If it is only oversized but not oversized, give priority to trying to preserve format compression; PNG gives priority to optimization/color reduction, JPEG/WebP
  Gradually reduce quality; if still failing, convert to JPEG.
- If it is oversized, first limit it to `2000px`, then repeat format preservation, PNG optimization, JPEG quality ladder and
  Smaller size and bottom compression.
- Read also uses `ceil(base64.length * 0.125)` to estimate the consumption of the image on the model output budget; exceeding
  `READ_MAX_OUTPUT_TOKENS`, press `maxBytes = floor((maxTokens / 0.125) * 0.75)`
  Continue to compress.
- Image output carries original size, display size, original bytes, converted bytes, whether to compress, and whether to scale
  and compression strategies. This information only belongs to the structured output; the visible content of the model always only contains image media blocks.
  Text is not appended depending on whether scaling occurs.

The current Node/SEA default adapter still uses pure JS Jimp to keep the cross-platform packaging path stable. Jimp
WebP cannot be recoded; WebP remains as is within budget and returns stable recoverable errors when budget is exceeded. If the follow-up
To introduce optional sharp/native or WASM WebP processing, you need to update the packaging, downgrading and
Test strategy.

### Text Large File Budget

Reads of text ranges larger than `10MiB` use the first `4096` byte probing encoding. Sample boundary is not end of file:
If the end is an unfinished UTF-8 candidate sequence, the missing quantity is calculated based on the first byte and the number of bytes received, and only the sequence is read.
For the missing `1–3` bytes, the entire sample is strictly verified; UTF-8 cannot be accepted just because the streaming decoding has not yet reported an error.
When the supplementary reading encounters an illegal continuation byte, it enters the existing legacy detection. The short reading continues to read. The sequence that is still incomplete after EOF cannot pass.
UTF-8 checksum. There is no additional expansion of the complete character boundary, no discarding of the last bytes, and no fixed extension of the sample to another truncation point.
Sampling is still a heuristic judgment: completing UTF-8 candidates does not guarantee that the actual encoding is UTF-8, nor does it verify the subsequent entire file.
The recognition order of BOM and Chinese legacy encoding remains unchanged. The text is read from the beginning, and the same streaming decoder is reused to splice cross-block characters.
The row range and output budget are not changed. Attachment synthesis Read shares this behavior.

PixCode text `Read` uses two levels of budgeting:

- `READ_MAX_FILE_SIZE_BYTES = 256 * 1024`. When `limit` is not passed explicitly, the adapter first checks the total size of the file; when the upper limit is exceeded, a `too_large` / `read_file_too_large` class error is returned, prompting the use of `offset` and `limit`.
- When `limit` is passed explicitly, the total size of the file is not intercepted, but the actual line range of the complete file is read. The implementation cannot read the file header first and then slice it in the core, otherwise the second half of the large file will never be readable.
- `READ_MAX_OUTPUT_TOKENS = 25_000`. The selected content after the range is read still needs to be verified by the model output budget; when the upper limit is exceeded, `read_output_too_many_tokens` is returned and prompted to reduce the range.
- When the first full file read without passing offset/limit and the user attachment exceeds the token upper limit, no error will be reported and a partial view will be returned:
  - Keep number of rows = `floor(Number of lines × 25_000 / full text token × 0.85)`,At least 1 OK; if it still exceeds the limit, press `0.7` Zoom out, up to 6 Second-rate.
  - When the file still cannot fit after being reduced by line 6 times (for example, a single line is too long, or the first part of the file is very dense), the prefix is ​​intercepted by characters (also estimated by `0.85` and reduced by `0.7`).
  - Whether the candidate view can be placed into the upper limit is recalculated using the same token estimate as the entire document, and is not calculated based on the average character density of the full text. When the front part of the file is denser than the full text (for example, the front part has more Chinese and the back part has more ASCII), the partial view does not exceed 25_000 tokens. When the number of times of reduction is exhausted and the image still cannot fit, the partial view will not be returned and an error will be reported according to the token limit limit (`read_output_too_many_tokens`).
  - The partial view prompt starts with `[Truncated: PARTIAL view — <path>: `: when pressing the line, it gives `showing lines 1-N of T total`, and `offset=N+1 limit=N` of the next page; when pressing the character, it means that paging by line cannot be performed, and prompts to use Grep or offset/limit. Both prompts end with `Do NOT answer from this … alone …]`.
  - The tool_result of the Read tool result only contains text with line numbers; the prompt is sent as a `read_truncation_notice` attachment, immediately after the tool result of the tool batch (projected the same as attachments after other tool batches, and enters the same system under MCS). The user attachment does not have a tool_result, and the prompt is still placed at the beginning of the attachment Result body.
  - When Stop interrupts the file checkpoint of this batch, the prompt is still written before canceling the throw; the historical sequence is tool result → prompt → interruption mark, and live is consistent with cold recovery.
- `READ_DEFAULT_MAX_LINES = 2000`. When `limit` is not passed explicitly and the file size passes the check, at most the first `2000` rows will be returned.
- `resultBudget` is the last resort, not a normal path. Normally `Read` itself should return an actionable error or true range contents, and not rely on the executor to truncate huge output.

## Permission model

`Read` is read-only and concurrency-safe, but still requires path permissions:

- explicit read deny highest priority.
- explicit read ask precedes implicit allow.
- edit permission can implicitly allow read, but cannot bypass read deny/ask.
- Reading within the workspace is allowed by default.
- Internal readable paths such as session memory, plan, tool results, etc. can be allowed.
- Reading the current version outside the workspace is not intercepted by the core path-policy layer; in the future, ask will be the default, and it is recommended to add session read rule.

PixCode should make path permissions into a unified filesystem permission adapter, `Read` only declares `getPath` and operation type `read`.

## Checksum error

Failure paths include (part of which needs to be completed, see implementation status):

- Invalid PDF page range.
- The PDF page number range exceeds the maximum number of pages at a time.
- The path hits the deny rule.
- UNC paths require permission confirmation to avoid Windows NTLM leaks.
- Binary file and not a PDF, image or SVG.
- Device paths that will block or infinite output, such as `/dev/zero`, `/dev/stdin`.
- Comes with cwd and similar file suggestions when the file does not exist.
- Text or notebook exceeds size/token budget.
- Video exceeds `30MiB` input limit.
- Large PDF has no pages specified.
- Return stable `unsupported` error when the text encoding is not supported, suspected to be binary or mixed encoding is detected, to avoid giving garbled characters to subsequent `Edit.old_string` matching.

These errors should retain stable error codes and structured reasons, and the CLI entry layer should then format them into human prompts.

The pre-checking of paths and page numbers is completed before Read `validateInput`, PreToolUse Hook and permission check. The order is: `pages` (`errorCode=7` / `8`)→
Binary extension (`errorCode=4`) → device file (`errorCode=9`). The executor is uniformly projected as `<tool_use_error>…</tool_use_error>`;
`error.message` and UI only have original text without tags. These checks are not written into the runtime schema (`ReadInputSchema` only does input modification and field verification),
Otherwise, if runtime schema fails, InputValidationError will be returned first (root directory `docs/model-tool-call-validation.md`). handler and compression recovery reading
The same check function is still called, overwriting the rewritten input of the hook.

Text (2026-11-14):

```text
Invalid pages parameter: "<pages>". Give one page ("3") or one range ("1-5"), not a list. To read several pages or ranges, read each one separately. Pages are 1-indexed.
This tool cannot read binary files. The file appears to be a binary <ext> file. Use a skill for this file type if one is available, or a shell command or script that can read the format.
Cannot read '<path>': this path names a device or process file that this tool does not read.
```

The binary extension table is unchanged (19 entries). `pages` does not accept lists (`1,3`), only single pages, closed ranges and open-ended ranges, so the text reads "not a list".
The same sentence is used for similar checks during handler paging extraction. The original text is `Use formats like "1-5", "3", or "10-20".`,
`Please use appropriate tools for binary file analysis.` and `this device file would block or produce infinite output.`.

Reason for repair: The check of binary and device files is originally in the superRefine of the runtime schema, and the handler throws an error with the `<tool_use_error>` tag
`error.message`, hooks and permissions are run first, and the errors displayed in the UI are also labeled.

## PixCode design conclusion

## Implementation status (2026-05-08)

| ability                               | state        | illustrate                                                                                                                                                                       |
| ---------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Basic text reading | implemented | Currently `Read` reads text via `FileSystemPort.readTextFile` and supports `offset` / `limit`.                                                                                       |
| Relative paths are resolved according to session cwd | implemented | Current path resolution does not depend on the host process cwd.                                                                                                                                           |
| Workspace external path hard interception | disabled | The current version only normalizes the path and does not deny reading outside the workspace in the core path-policy; the reason is that the subagent needs to read the user-specified external warehouse or file, and the fine-grained ask/deny subsequently converges to the filesystem permission adapter. |
| Image reading | implemented | Common image formats and resize adapters are supported.                                                                                                                                      |
| PDF native reading and paging extraction | implemented | `supportsPdf` conditional shape; native PDF or PATH Poppler JPEG page extraction, up to 20 pages at a time; share `40MiB` with images and videos. Request media budget after encoding.                                       |
| Video reading | implemented | Supports MP4, M4V, MOV, WEBM, MKV, AVI; up to `30MiB`, no transcoding/compression, results are projected by provider-neutral video block.                                                                  |
| Model visible line number format | implemented | The current text output is converted into cat-n style `<lineNumber>: <content>` through `formatModelContent` to avoid JSON escape contamination of `Edit.old_string`; `Edit` is still compatible with the old `<lineNumber>\t<content>` input.  |
| readFileState | missing | The current `Read` has not recorded the complete read cache, and subsequent `Edit` / `Write` cannot determine unread, partial read or stale mutation.                                                                  |
| Duplicate read dedup | missing | `file_unchanged` stub not returned yet.                                                                                                                                           |
| File types, device path and large file protection | partial | Text large file `256KB` total size protection, true range read and `25_000` token output protection are currently implemented; binary and device path failure paths are still to be completed.                                                     |

Subsequent priority: retain the existing semantics of large text files and read cache; PDF does not overlay media in the read handler
The budget is special, and the shared request media policy continues to be uniformly maintained by the runtime provider-request projection boundary.

`Read` is the stateful basis of the file toolchain. PixCode should build it into `FileReadService` and `ReadTool`:

- `ReadTool` is responsible for schema, permissions, and tool result serialization.
- `FileReadService` is responsible for type identification, range reading, content budgeting, and read cache updates.
- File system I/O must go through `FileSystemPort`.
- `FileSystemPort` can be implemented by the local Node adapter or the remote/PixCode protocol client adapter; the Read tool must not import `fs/promises` directly.
- PDF, image, and notebook processing should be replaceable adapters to avoid core tools directly relying on specific libraries.
- `readFileState` has one record for each file, recording `path`, `mtime`, `content`, `offset`, `limit`, and whether it is partial view; each read overwrites the old records of the same file (see `17-read-file-state-resume.md` for rules).
- All reads and cache hits must have a `traceId` to facilitate playback and auditing.
