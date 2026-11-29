import type { PixCodeSessionFile, PixCodeTaskMeta } from "@pixcode/shared";
import {
  pixcodeSessionFileSchema,
  pixcodeTaskMetaSchema,
  pixcodeTaskModeSchema,
} from "@pixcode/shared";

export type LegacyTaskSessionFile = Omit<PixCodeSessionFile, "meta"> & {
  meta: Omit<PixCodeTaskMeta, "mode"> & { mode?: PixCodeTaskMeta["mode"] };
};

const legacyTaskSessionFileSchema = pixcodeSessionFileSchema.extend({
  // Claude's native migration will delete meta.mode according to the cleaning path.
  // Legacy snapshot reads/writes still need to verify other required fields, but the filtered fields can no longer be forced to be added back to the file.
  meta: pixcodeTaskMetaSchema.extend({
    mode: pixcodeTaskModeSchema.optional(),
  }),
});

export function parseLegacyTaskSessionFile(input: unknown): LegacyTaskSessionFile {
  return legacyTaskSessionFileSchema.parse(input);
}

export function safeParseLegacyTaskSessionFile(input: unknown) {
  return legacyTaskSessionFileSchema.safeParse(input);
}
