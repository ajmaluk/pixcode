/** PixCode does not bundle a built-in official GLM model list; export is kept for existing import path compatibility. */
export const OFFICIAL_GLM_MODEL_IDS: readonly string[] = [];

export function normalizeOfficialGlmModelId(modelId: string): string {
  return modelId;
}
