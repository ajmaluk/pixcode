import {
  createLegacyCredentialCipher,
  type CredentialCipher,
} from "@pixcode/shared/credential-security";
export type PixCodeCredentialCipher = CredentialCipher;
export interface PixCodeCredentialCipherOptions {
  env?: Record<string, string | undefined>;
}
/** Compatible with older formats only; official credential repository uses system secure storage by default. */
export function createPixCodeCredentialCipher(options: PixCodeCredentialCipherOptions = {}) {
  return createLegacyCredentialCipher(options.env);
}
export function isEncryptedPixCodeCredentialValue(value: string): boolean {
  return value.startsWith("enc:");
}
