import { z } from "zod";
import { modelSelectionSchema } from "../model-selection.js";

export const createSessionRequestedConfigSchema = z.object({
  modelSelection: modelSelectionSchema.optional(),
  provider: z.string().optional(),
  model: z.string().optional(),
  thought: z.string().optional(),
  followupMode: z.enum(["queue", "guide"]).optional(),
  // Bugfix: createSession.config represents "requested override fields" and must not reuse snapshot's
  // sessionConfigStateSchema.partial(); snapshot sets default("build") on mode for legacy snapshot compatibility,
  // which would turn "mode omitted" into "request switching back to build" and override the workspace default yolo.
  mode: z.string().optional(),
  planEnabled: z.boolean().optional(),
});
