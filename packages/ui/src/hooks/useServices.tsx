/**
 * useServices - Provide IServiceAccessor through React Context
 *
 * Instead of props drilling, components obtain services directly through useServices().
 */
import { createContext, useContext, type ReactNode } from "react";
import type { IServiceAccessor } from "@pixcode/services";

const ServiceContext = createContext<IServiceAccessor | null>(null);
const ComposerClientNamespaceContext = createContext("desktop");
const TerminalOwnerContext = createContext<string | undefined>(undefined);

export function useTerminalOwnerId(): string | undefined {
  return useContext(TerminalOwnerContext);
}

/** The same mobile phone can connect to multiple desktops; the stable device identity cannot be replaced by a temporary bridge ID. */
export function useComposerClientNamespace(): string {
  return useContext(ComposerClientNamespaceContext);
}

export function ServiceProvider({
  services,
  children,
  composerClientNamespace,
  terminalOwnerId,
}: {
  services: IServiceAccessor;
  children: ReactNode;
  composerClientNamespace?: string;
  terminalOwnerId?: string;
}) {
  const inheritedNamespace = useComposerClientNamespace();
  const inheritedTerminalOwner = useTerminalOwnerId();
  return (
    <ComposerClientNamespaceContext.Provider value={composerClientNamespace ?? inheritedNamespace}>
      <TerminalOwnerContext.Provider value={terminalOwnerId ?? inheritedTerminalOwner}>
        <ServiceContext.Provider value={services}>{children}</ServiceContext.Provider>
      </TerminalOwnerContext.Provider>
    </ComposerClientNamespaceContext.Provider>
  );
}

export function useServices(): IServiceAccessor {
  const ctx = useContext(ServiceContext);
  if (!ctx) {
    throw new Error("useServices must be used within a ServiceProvider");
  }
  return ctx;
}

export function useOptionalServices(): IServiceAccessor | null {
  return useContext(ServiceContext);
}
