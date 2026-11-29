import type { IExtensionsService } from "#src/extensions/contract.js";

// Usage of Renderer: Subscribe first, the first message is the current snapshot (or detached), followed by incremental and subsequent snapshots.
export function watchContributions(service: IExtensionsService): () => void {
  const subscription = service.onDynamicContributions(undefined)((message) => {
    void message.kind;
  });
  return () => subscription.dispose();
}

export async function reloadExtensions(service: IExtensionsService): Promise<void> {
  await service.reload();
}
