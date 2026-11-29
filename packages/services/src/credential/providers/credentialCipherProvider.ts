import {
  createLegacyCredentialCipher,
  type CredentialCipher,
} from "@pixcode/shared/credential-security";
export type CredentialCipherProvider = CredentialCipher;
/** The old format is only used for history imports or explicit fixtures, the default service uses system secure storage. */
export function createCredentialCipherProvider(options: { env?: NodeJS.ProcessEnv } = {}) {
  return createLegacyCredentialCipher(options.env);
}
