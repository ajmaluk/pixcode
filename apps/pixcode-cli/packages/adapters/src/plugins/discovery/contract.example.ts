import { parsePluginManifest } from "./index.js";
/** First load and hot update share manifest parsing rules. */
export const manifestExample = parsePluginManifest({ name: "example", version: "1.0.0" });
