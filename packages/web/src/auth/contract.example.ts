import { SUPABASE_PROVIDER_ID } from "@pixcode/shared";
import type { WebAuthContract } from "#src/auth/contract.js";

/** Reads only restore cache; explicit login is initiated by click events, and abort signals cover all network waits. */
export async function exampleWebAuth(auth: WebAuthContract, signal: AbortSignal): Promise<void> {
  if (!(await auth.restoreCachedSession()))
    await auth.startLogin({ provider: SUPABASE_PROVIDER_ID, signal });
}
