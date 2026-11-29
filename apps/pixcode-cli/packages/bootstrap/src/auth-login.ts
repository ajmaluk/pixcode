import {
  createSharedPixCodeCredentialStore,
  SHARED_PIXCODE_CREDENTIAL_KEYS,
  type SharedPixCodeCredentialStore,
} from "@pixcode/adapters";
import type { EnvRecord } from "@pixcode/adapters/model";
import { hasStandaloneCodingPlanAccess } from "./app/standalone-account-provider-runtime.js";
import type {
  LogoutPixCodeCliOptions,
  LogoutPixCodeCliResult,
} from "./auth-login-contract.js";

export {
  PixCodeCliLoginError,
  type LogoutPixCodeCliOptions,
  type LogoutPixCodeCliResult,
} from "./auth-login-contract.js";

export async function hasConfiguredStandaloneCodingPlan(
  options: {
    credentialStore?: SharedPixCodeCredentialStore;
    env?: EnvRecord;
  } = {},
): Promise<boolean> {
  const credentialStore =
    options.credentialStore ?? createSharedPixCodeCredentialStore({ env: options.env });
  return hasStandaloneCodingPlanAccess(credentialStore, options.env ?? process.env);
}

export async function logoutPixCodeCli(
  options: LogoutPixCodeCliOptions = {},
): Promise<LogoutPixCodeCliResult> {
  const credentialStore =
    options.credentialStore ?? createSharedPixCodeCredentialStore({ env: options.env });
  const keys = [...Object.values(SHARED_PIXCODE_CREDENTIAL_KEYS)];
  const current = await credentialStore.loadMany(keys);
  // The entire group will be deleted after comparison; key-by-key comparison will accidentally delete user data with the same content in the new session.
  const committed = await credentialStore.updateMany(
    Object.fromEntries(Object.keys(current).map((key) => [key, null])),
    { expected: current },
  );
  if (!committed) throw new Error("OAuth session changed during logout; retry logout");
  return {
    credentialsPath: credentialStore.filePath,
  };
}
