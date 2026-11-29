import type { ImageComposerTarget } from "@/image-preview-editor/contract.js";
/** The receiver inherits the existing attachment API; the send command cannot be called from here. */
export const exampleImageComposerTarget: ImageComposerTarget = {
  append: (file) => file.type === "image/png",
};
