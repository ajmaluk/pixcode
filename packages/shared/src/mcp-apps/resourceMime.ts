/**
 * Total size cap per page-initiated `resources/read` (`mcp/uiReadResource`) result, plus MIME allowlist.
 * Allowlist entries ending in `/` match prefixes (e.g. `text/`); others match exact essence (ignoring parameters and case).
 */
export const MCP_APPS_UI_READ_RESOURCE_MAX_BYTES = 8 * 1024 * 1024;
// The original list omitted PDFs and other common assets, causing handshaken plugins to fail reading files; expand with explicit MIMEs while keeping unknown types rejected.
export const MCP_APPS_UI_READ_RESOURCE_MIME_ALLOWLIST: readonly string[] = [
  "text/",
  "application/json",
  "application/xml",
  "application/yaml",
  "application/x-yaml",
  // Documents and office files.
  "application/pdf",
  "application/rtf",
  "application/msword",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/vnd.oasis.opendocument.presentation",
  // Images.
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/tiff",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/heic",
  "image/heif",
  // Audio and video.
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/aac",
  "audio/flac",
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
  "video/mpeg",
  // Archives, fonts, and models only transfer content; the plugin decides how to use them.
  "application/zip",
  "application/gzip",
  "application/x-gzip",
  "application/x-tar",
  "application/x-7z-compressed",
  "application/vnd.rar",
  "font/woff",
  "font/woff2",
  "font/ttf",
  "font/otf",
  "model/gltf+json",
  "model/gltf-binary",
  "application/octet-stream",
];
export function isMcpAppsUiReadResourceMimeAllowed(mimeType: string): boolean {
  const essence = mimeType.split(";")[0]!.trim().toLowerCase();
  if (!essence) return false;
  return MCP_APPS_UI_READ_RESOURCE_MIME_ALLOWLIST.some((entry) =>
    entry.endsWith("/") ? essence.startsWith(entry) : essence === entry,
  );
}
