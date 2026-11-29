import { usePixCodeStoreWithDefault } from "@/store/StoreProvider.js";

export function useIsOfficeMode(): boolean {
  return usePixCodeStoreWithDefault((state) => state.interfaceMode === "office", false);
}
