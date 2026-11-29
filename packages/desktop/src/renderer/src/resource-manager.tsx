import { createRoot } from "react-dom/client";
import type {
  NetworkCaptureBridge,
  ResourceUsageSnapshot,
  StorageManagementBridge,
} from "@pixcode/shared";
import "@pixcode/ui/styles.css";
import {
  ResourceManagerApp,
  PixCodeIntlProvider,
  applyUiFontSizePx,
  loadUiFontSizePx,
  subscribeToUiFontSizeStorageChanges,
} from "@pixcode/ui";

declare global {
  interface Window {
    resourceManager?: {
      getSnapshot: () => Promise<ResourceUsageSnapshot>;
      setSamplingActive: (active: boolean) => void;
      storage?: StorageManagementBridge;
      network?: NetworkCaptureBridge;
    };
  }
}

type Theme = "light" | "dark" | "pixcode-light" | "pixcode-dark" | "system";

function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return theme === "dark" || theme === "pixcode-dark" ? "dark" : "light";
}

function applyResourceManagerTheme(): void {
  const savedTheme = (localStorage.getItem("pixcode-theme") as Theme | null) ?? "pixcode-dark";
  const resolvedTheme = resolveTheme(savedTheme);
  const appliedTheme =
    savedTheme === "system"
      ? resolvedTheme === "dark"
        ? "pixcode-dark"
        : "pixcode-light"
      : savedTheme === "dark"
        ? "pixcode-dark"
        : savedTheme === "light"
          ? "pixcode-light"
          : savedTheme;
  document.documentElement.classList.toggle("dark", resolvedTheme === "dark");
  document.documentElement.classList.toggle(
    "theme-pixcode-light",
    appliedTheme === "pixcode-light",
  );
  document.documentElement.classList.toggle("theme-pixcode-dark", appliedTheme === "pixcode-dark");
}

applyResourceManagerTheme();
// The resource manager does not create a Zustand store for the main window, and text-ui-* cannot automatically obtain a persistence baseline.
// Explicitly applied before the first screen, and then synchronized by storage events during operation, without changing the html font-size or accessing the business host.
applyUiFontSizePx(loadUiFontSizePx());
subscribeToUiFontSizeStorageChanges();

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    // The language follows the preference of the main window to write localStorage; do not connect to settingService to avoid another RPC in the independent window.
    <PixCodeIntlProvider>
      <ResourceManagerApp
        setSamplingActive={window.resourceManager?.setSamplingActive}
        getSnapshot={
          window.resourceManager ? () => window.resourceManager!.getSnapshot() : undefined
        }
        storage={window.resourceManager?.storage}
        network={window.resourceManager?.network}
      />
    </PixCodeIntlProvider>,
  );
}
