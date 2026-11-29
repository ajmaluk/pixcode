import type {
  ExtensionHostSupervisor,
  ExtensionHostSupervisorDeps,
} from "#src/extension-host/contract.js";

// Usage of Main: Create once; register after each Window Host spawn; exit the barrier and dispose in parallel.
export async function useSupervisor(
  create: (deps: ExtensionHostSupervisorDeps) => ExtensionHostSupervisor,
  windowHost: Parameters<ExtensionHostSupervisor["trackWindowHost"]>[0],
): Promise<void> {
  const supervisor = create({ logger: console });
  supervisor.trackWindowHost(windowHost);
  await supervisor.dispose();
}
