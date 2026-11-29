/**
 * Renderer-side logging utility.
 * Forwards logs to the main process via IPC to write to ~/.pixcode/v2/logs/YYYY-MM-DD.log,
 * while keeping console output for development debugging.
 */
import { formatLogPrefix } from "@pixcode/shared";
import { isRendererProductionBuild } from "./rendererLoggingEnv.js";

export const logger = {
  info(...args: unknown[]) {
    if (isRendererProductionBuild()) return;
    console.log(formatLogPrefix("renderer"), ...args);
    window.pixcode?.log("info", args);
  },
  warn(...args: unknown[]) {
    if (isRendererProductionBuild()) return;
    console.warn(formatLogPrefix("renderer"), ...args);
    window.pixcode?.log("warn", args);
  },
  error(...args: unknown[]) {
    if (isRendererProductionBuild()) return;
    console.error(formatLogPrefix("renderer"), ...args);
    window.pixcode?.log("error", args);
  },
};
