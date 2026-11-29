# MCP Apps Common Resource MIME Allowlist

## Goal and Boundary

When plugin pages read common files such as PDF through `resources/read`, the existing allowlist rejects legitimate content before returning it to the page. This pass extends explicit entries in the shared allowlist while retaining existing matching rules and resource boundaries; it does not use new broad prefixes such as `application/` or `image/`.

The sole rule source is `packages/shared/src/mcp-apps/resourceMime.ts`, continuing to export existing interfaces such as `MCP_APPS_UI_READ_RESOURCE_MIME_ALLOWLIST` through `contract.ts`. The list is stored independently to keep the main contract's line-count boundary. The Agent's mcp-ui execution checks it; the service bridge and plugin pages do not build another allowlist.

```text
Plugin page -> instance credential and server ownership checks -> MCP resources/read
         -> MIME allowlist and 8 MiB total checks -> remove _meta -> return to page
```

## Acceptance Scope

| Category         | Accepted common formats                              |
| ---------------- | ---------------------------------------------------- |
| Existing types   | `text/*`, JSON, PNG, JPEG, WebP, GLB, generic binary |
| Documents        | PDF, RTF, DOC/XLS/PPT, DOCX/XLSX/PPTX, ODT/ODS/ODP   |
| Structured data  | XML, YAML (including `application/x-yaml`)           |
| Images           | SVG, GIF, AVIF, BMP, TIFF, ICO, HEIC, HEIF           |
| Audio            | MP3, MP4 audio, Ogg, WAV, WebM audio, AAC, FLAC      |
| Video            | MP4, WebM, Ogg, QuickTime, MPEG                      |
| Archives         | ZIP, GZIP, TAR, 7z, RAR                              |
| Fonts and models | WOFF, WOFF2, TTF, OTF, JSON glTF                     |

MIME ignores case, leading/trailing whitespace, and parameters after semicolons; otherwise it matches exactly. Existing `text/` prefix behavior is retained. Common MIME aliases for WAV, GZIP, and ICO are explicitly listed; arbitrary extensions or vendor types are not inferred.

## Unchanged

- Unlisted MIME, empty MIME, and blobs without MIME are still rejected; explicitly declared executable types such as `application/x-msdownload` are not newly allowed.
- Each result accumulates UTF-8 text and base64-decoded bytes across all content items, up to 8 MiB; exceeding the limit rejects the whole result without truncation.
- Existing checks for instance credentials, server ownership, invalid instances, sandbox, CSP, and download-save confirmation are retained.
- Only resources are transported; the host or plugin is not guaranteed to have a decoder for the corresponding format; resource `_meta` is not passed through to the page.
- UI, reload button, handshake, and lifecycle are not modified. Desktop continuous and mobile replayable semantics are unchanged; when Web/remote is unavailable, existing capability boundaries still apply.

## Regression Verification

- Shared contract: common categories accepted; case and parameter compatibility; unknown types, forged suffixes, and executable types rejected.
- Agent handler: PDF blob and SVG text returned as-is with `_meta` removed; total size, missing MIME, and server ownership continue to take effect.
- Electron integration: a real plugin iframe reads PDF/SVG through App SDK, host, Agent, and MCP process, checking MIME and bytes; after an unknown type fails, the page can still continue reading legitimate resources.
- Use existing `mcp-apps-host-e2e.mjs --managed-only` to verify the controlled Electron chain; do not describe this result as complete regression for all desktop platforms or mobile Web.
