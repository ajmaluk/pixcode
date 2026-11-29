import { Emitter, type Event } from "@pixcode/rpc";
import type { ExtensionEnv } from "@pixcode/shared/extension-host";

// App environment (docs/plugins/extension-host.md §16.11): The only owner is Renderer (the interface language is only in Renderer).
// The same path as the workbench report: Renderer report, Window Host only holds the latest copy, and the content does not change and is not triggered.

export interface EnvState {
  report(next: ExtensionEnv): void;
  /** The Renderer has not yet reported deprecation as null. */
  current(): ExtensionEnv | null;
  readonly onDidChange: Event<ExtensionEnv>;
  dispose(): void;
}

export function createEnvState(): EnvState {
  let current: ExtensionEnv | null = null;
  const changed = new Emitter<ExtensionEnv>();
  return {
    report(next) {
      if (current && current.locale === next.locale) return;
      current = next;
      changed.fire(next);
    },
    current: () => current,
    onDidChange: changed.event,
    dispose() {
      changed.dispose();
    },
  };
}
