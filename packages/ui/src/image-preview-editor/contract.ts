export interface ImageComposerTarget {
  /** Synchronize the admission of existing attachments; return false when rejected, and no message will be sent. */
  append: (file: File) => boolean;
}
export interface ImagePreviewSurfaceProps {
  src: string;
  alt: string;
  filename?: string;
  imageTestId?: string;
  onDownload: () => Promise<string | null>;
  downloading: boolean;
  onSaved: () => void;
  onNavigationGuardChange?: (guard: ((proceed: () => void) => void) | null) => void;
  onClose: () => void;
}
