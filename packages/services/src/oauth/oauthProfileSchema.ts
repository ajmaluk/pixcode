import type { OAuthProviderId, OAuthUserProfile } from "@pixcode/shared";

function isFallbackUserInfoProfile(profile: OAuthUserProfile): boolean {
  return profile.id === "unknown" && profile.username === "user" && profile.displayName === "User";
}

/** The upstream userinfo only has the display field; the business account ID cannot be the PixCode subject. */
export function mergeOAuthDisplayProfile(
  cachedProfile: OAuthUserProfile,
  businessProfile: OAuthUserProfile,
): OAuthUserProfile {
  if (isFallbackUserInfoProfile(businessProfile)) return cachedProfile;
  return {
    ...cachedProfile,
    username: businessProfile.username,
    displayName: businessProfile.displayName,
    ...(businessProfile.avatarUrl ? { avatarUrl: businessProfile.avatarUrl } : {}),
  };
}

export function withProviderProfileSchema(
  _provider: OAuthProviderId,
  profile: OAuthUserProfile,
): OAuthUserProfile {
  return profile;
}
