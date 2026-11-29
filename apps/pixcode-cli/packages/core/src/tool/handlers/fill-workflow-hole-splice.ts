// ============================================================
// FillWorkflowHole: Valid script for confirmation window preview
// ============================================================
// docs/dynamic-workflow/launch.md "Approval": When the run window of another session is opened, the picture of **valid script** is drawn in the window.
// (The one after the function body is added), and the splicing and compilation actually occur on the port implementation side and after approval. So here in resolveInput
// Pre-assemble it once, just to give prepareApproval something to draw; it is not the execution path, the `fillHole` on the port side is.
//
// The splice body is the `spliceHoleBody` of the analyzer package (apps/pixcode-cli/packages/dynamic-workflow/docs/analysis.md
// "Sites"): The function body is inserted before the closing bracket of the blank call, and the numbering rule of the site id is guaranteed by the analyzer.

import { collectSites, createWorkflowProgram, spliceHoleBody } from "@pixcode/dynamic-workflow";

/**
 * Spell the function body into the run script and return the valid script text; return if it cannot be spelled (the blank is unknown, has been filled in, the script cannot even create a site table)
 * `undefined`——The caller opens a window without preview accordingly and never throws it.
 */
export function spliceHoleBodyPreview(
  scriptText: string,
  holeSiteId: string,
  body: string,
): string | undefined {
  try {
    const table = collectSites(createWorkflowProgram(scriptText));
    return spliceHoleBody(scriptText, table, holeSiteId, body)?.text;
  } catch {
    return undefined;
  }
}
