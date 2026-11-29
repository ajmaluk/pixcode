import type { ResourceUsageSnapshot } from "@pixcode/shared";
import type { ResourceManagerAppProps } from "@/resource-manager/contract.js";

/** Desktop preload injects the existing snapshot query and sampling start and stop, and does not re-own the process in the UI. */
export function resourceManagerExample(
  getSnapshot: () => Promise<ResourceUsageSnapshot>,
  setSamplingActive: (active: boolean) => void,
): ResourceManagerAppProps {
  return { getSnapshot, setSamplingActive, initialTab: "cpu" };
}
