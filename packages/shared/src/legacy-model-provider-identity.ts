// Legacy provider identities from published PixCode/ZCode-era data are upgraded
// one-way to current PixCode provider IDs. This is not a runtime alias table:
// unknown legacy IDs stay unknown instead of guessing a provider.
export function migrateLegacyOfficialGlmModelId(providerId: string, modelId: string): string {
  if (!providerId.startsWith("builtin:")) return modelId;
  return modelId.replace(/^glm-/i, "GLM-");
}

export function migrateLegacyModelProviderId(providerId: string): string | undefined {
  const id = providerId.trim();
  if (!id.startsWith("builtin:")) return providerId;
  const name = id.slice("builtin:".length);
  if (name.endsWith("-team-coding-plan")) return "account:pixcode-team-coding-plan";
  if (name.endsWith("-start-plan")) return "account:pixcode-start-plan";
  if (name.endsWith("-coding-plan")) return "account:pixcode-individual-coding-plan";
  if (name === "zai" || name === "bigmodel" || name === "pixcode" || name === "account-provider") {
    return "account-provider-api";
  }
  return undefined;
}
