import { createWebPlatform } from "#src/platform/index.js";

export async function saveBrowserFileExample(data: ArrayBuffer) {
  // Here success indicates the download was initiated; the browser does not report actual disk write completion.
  return createWebPlatform().saveFile!({ data, suggestedName: "report.pdf" });
}
