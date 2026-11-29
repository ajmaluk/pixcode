# Web Platform Adapter

`createWebPlatform` is the shared `IPlatformService` implementation for standard Web and mobile remote control. The platform proxy still only routes previously approved operations; file saving always happens in the current browser, without passing remote file paths to the desktop downloader.

- `saveFile` accepts a raw `ArrayBuffer` or URL fetch result, up to 50 MiB, allowing empty files.
- URL content is read as a stream and checked for actual byte count; throws on error to stop reading. Only HTTP, HTTPS, `data`, and `blob` sources are accepted.
- Download filenames strip path segments and illegal characters; after triggering, the temporary link is removed and the Blob URL is revoked.
- `success` only means handed off to the browser for download, not that the user confirmed or the file was written to disk. Cancelled downloads cannot be reliably observed by the page.
- This module holds no workspace, task, session, or stream state; existing remote control connection, event, and owner semantics remain unchanged.
