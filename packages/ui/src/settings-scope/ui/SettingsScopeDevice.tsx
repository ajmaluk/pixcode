import { createContext, useContext, type ReactNode } from "react";
import type { SettingsScopeDevice } from "@/settings-scope/contract.js";

interface SettingsScopeDeviceContextValue {
  device: SettingsScopeDevice;
  /** Whether the device has a "user" (old format remote, Direct URL, Web/Mobile remote does not). */
  userAvailable: boolean;
}

const SettingsScopeDeviceContext = createContext<SettingsScopeDeviceContextValue>({
  device: { kind: "local" },
  userAvailable: true,
});

/**
 * The scope menu in the edit form only lists the "users" and items of the current device in the partition:
 * The writing target of the form is resolved by the partition according to the "same device" and cannot be switched across devices in the form.
 */
export function SettingsScopeDeviceProvider({
  device,
  userAvailable = true,
  children,
}: {
  device: SettingsScopeDevice;
  userAvailable?: boolean;
  children?: ReactNode;
}) {
  return (
    <SettingsScopeDeviceContext.Provider value={{ device, userAvailable }}>
      {children}
    </SettingsScopeDeviceContext.Provider>
  );
}

export function useSettingsScopeDevice(): SettingsScopeDeviceContextValue {
  return useContext(SettingsScopeDeviceContext);
}
