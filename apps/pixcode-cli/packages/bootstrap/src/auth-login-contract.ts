import type { SharedPixCodeCredentialStore } from "@pixcode/adapters";
import type { EnvRecord } from "@pixcode/adapters/model";

export interface LogoutPixCodeCliOptions {
  credentialStore?: SharedPixCodeCredentialStore;
  env?: EnvRecord;
}

export interface LogoutPixCodeCliResult {
  credentialsPath: string;
}

export class PixCodeCliLoginError extends Error {
  readonly code: "auth_failed" | "auth_timeout" | "credential_write_failed";

  constructor(
    code: PixCodeCliLoginError["code"],
    message: string,
    options: { cause?: unknown } = {},
  ) {
    super(message, options);
    this.name = "PixCodeCliLoginError";
    this.code = code;
  }
}
