import { z } from "zod";

// This schema is used by both the validation barrel and legacy protocol, so it must live in a leaf module with no reverse dependencies.
// Root cause: protocol imports it from validation, while validation imports resource sampling schemas from protocol;
// in clean Docker, ESM/Jiti may read an uninitialized binding first, causing `.optional()` to crash at startup.
export const pixcodeTaskModeSchema = z.enum([
  "default",
  "yolo",
  "guarded",
  "plan",
  "edit",
  "acceptEdits",
  "auto",
  "dontAsk",
  "bypassPermissions",
  "autoEdit",
  "build",
]);
