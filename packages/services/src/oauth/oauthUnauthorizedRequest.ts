import type { ICredentialService } from "#src/credential/credential.js";
import type { OAuthAccountMaterial } from "#src/oauth/repo/oauthCredentialRepo.js";

/**
 * PixCode no longer has any built-in business OAuth provider, so there is no business credential request classification;
 * The following functions retain signatures for existing callers and return misses uniformly.
 */
export async function isOAuthBusinessRequest(_options: {
  input: string | URL;
  credentialService?: Pick<ICredentialService, "load">;
  env?: NodeJS.ProcessEnv;
  provider?: string | null;
}): Promise<boolean> {
  return false;
}

export async function resolveOAuthBusinessCredentialValidationRequest(_options: {
  input: string | URL;
  headers: Headers;
  credentialService: Pick<ICredentialService, "load">;
  env?: NodeJS.ProcessEnv;
}): Promise<{ url: string; authorization: string; emptyBodyMeansInvalid: boolean } | null> {
  return null;
}

export async function isCurrentOAuthBusinessCredentialRequest(_options: {
  input: string | URL;
  headers: Headers;
  credentialService: Pick<ICredentialService, "load">;
  env?: NodeJS.ProcessEnv;
}): Promise<boolean> {
  return false;
}

export async function resolveAssociatedOAuthCredentialRequest(_options: {
  input: string | URL;
  headers: Headers;
  loadMaterial: () => Promise<OAuthAccountMaterial | null>;
  env?: NodeJS.ProcessEnv;
}): Promise<OAuthAccountMaterial | null> {
  return null;
}

// Only candidate requests are determined here; the actual exit must be reviewed by OAuthService in the session change queue and cannot rely on asynchronous old snapshots.
export async function isCurrentOAuthCredentialRequest(options: {
  input: string | URL;
  headers: Headers;
  credentialService: Pick<ICredentialService, "load">;
  env?: NodeJS.ProcessEnv;
}): Promise<boolean> {
  const authorization = options.headers.get("authorization")?.trim() ?? "";
  if (!authorization) return false;
  const currentJwt = (await options.credentialService.load("pixcodejwttoken"))?.trim() ?? "";
  return Boolean(currentJwt) && authorization === `Bearer ${currentJwt}`;
}
