/* eslint-disable max-lines -- Model provider schemas, migrations, and runtime projection helpers share the same type boundary; kept in one file for now to avoid scattering the contract. */

/** PixCode has no built-in official account-based model provider templates; users connect their own model services via custom providers. */
export const BUILTIN_PROVIDER_TEMPLATE_IDS = {} as const;

export const OFFICIAL_PROVIDER_TEMPLATE_IDS: readonly string[] = [];

export const BUILTIN_MODEL_PROVIDER_IDS = {} as const;

export type BuiltinOAuthProviderId = keyof typeof BUILTIN_MODEL_PROVIDER_IDS;

export type BuiltinModelProviderId = (typeof BUILTIN_MODEL_PROVIDER_IDS)[BuiltinOAuthProviderId];

export function isBuiltinModelProviderId(_id: string): _id is BuiltinModelProviderId {
  return false;
}

export function isStartPlanModelProviderId(_id: string): boolean {
  return false;
}

export function isIndividualCodingPlanModelProviderId(_id: string): boolean {
  return false;
}

export function isCodingPlanModelProviderId(_id: string): boolean {
  return false;
}

/** Connectivity test result for an official Model. */
export type ModelConnectivityResult =
  | { readonly success: true }
  | {
      readonly success: false;
      readonly error: {
        readonly message: string;
        /** Sets entitlement failure confirmed at the connection test boundary; other execution errors preserve the original message. */
        readonly code?: "provider-unavailable" | "model-unavailable";
      };
    };
