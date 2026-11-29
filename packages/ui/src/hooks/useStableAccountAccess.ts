import { useRef } from "react";
import type { PixCodeAccountAccess, PixCodeProviderAccountAccess } from "@pixcode/shared";

type StableAccountAccess = PixCodeProviderAccountAccess | PixCodeAccountAccess;

/** Schema parsing will generate new objects for the same Account Access; hook dependencies must be stable according to configuration values. */
export function useStableAccountAccess(
  accountAccess: StableAccountAccess | null | undefined,
): StableAccountAccess | undefined {
  const normalized = accountAccess ?? undefined;
  const key = JSON.stringify(accountAccess ?? null);
  const stable = useRef({ key, value: normalized });
  if (stable.current.key !== key) {
    stable.current = { key, value: normalized };
  }
  return stable.current.value;
}
