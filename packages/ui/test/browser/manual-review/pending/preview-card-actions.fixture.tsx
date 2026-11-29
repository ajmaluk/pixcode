import { useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import type { IServiceAccessor } from "@pixcode/services";
import type { IPlatformService } from "@pixcode/shared";
import { AssistantPreviewCards } from "@/AssistantPreviewCards.js";
import { MessageChangeSummaryPanel } from "@/MessageChangeSummaryPanel.js";
import { PlatformProvider } from "@/hooks/usePlatform.js";
import { ServiceProvider } from "@/hooks/useServices.js";
import { TabStoreProvider } from "@/store/TabStoreProvider.js";
import { PixCodeIntlProvider } from "@/i18n/IntlProvider.js";
import "@/styles.css";

const params = new URLSearchParams(location.search);
const locale = params.get("locale") === "en-US" ? "en-US" : "zh-CN";
localStorage.setItem("pixcode-locale-preference", locale);
const theme = params.get("theme");
document.documentElement.className =
  theme === "light"
    ? ""
    : theme === "dark"
      ? "dark"
      : theme === "pixcode-light"
        ? "theme-pixcode-light"
        : "theme-pixcode-dark dark";

// The browser fixture does not have a desktop host: the entire card click contract only cares about whether the callback is triggered exactly once.
// The platform capability closes the local file channel in Web form, and the fileService fixed echo exists.
const platform = { canOpenLocalFiles: false } as IPlatformService;
const services = {
  fileService: {
    checkFilesExist: async ({ paths }: { paths: string[] }) =>
      paths.map((path) => ({ path, exists: true })),
  },
} as unknown as IServiceAccessor;

const cards = [
  {
    id: "file-card",
    type: "file" as const,
    kind: "docx" as const,
    title: "项目 简介.docx",
    subtitleId: "chat.previewCards.docx" as const,
    path: "/workspace/项目 简介.docx",
  },
  {
    id: "web-card",
    type: "website" as const,
    title: "APC Local Preview",
    subtitleId: "chat.previewCards.website" as const,
    url: "http://127.0.0.1:41789/assistant-preview",
  },
];

function Fixture() {
  const [events, setEvents] = useState<string[]>([]);
  const record = useCallback((event: string) => {
    setEvents((previous) => [...previous, event]);
  }, []);
  return (
    <main className="min-h-screen bg-background p-4 text-foreground">
      <div className="flex w-full max-w-2xl flex-col gap-3">
        <AssistantPreviewCards
          cards={cards}
          workspacePath="/workspace"
          onOpenCodeViewer={(source) => record(`codeViewer:${source.title}`)}
          onOpenBrowserUrl={(url) => record(`browserUrl:${url}`)}
        />
        <div data-testid="hover-summary">
          <MessageChangeSummaryPanel
            workspacePath="/workspace"
            summary={{
              fileCount: 1,
              added: 3,
              removed: 0,
              files: [],
            }}
          />
        </div>
      </div>
      <ol data-testid="preview-events" aria-label="preview events">
        {events.map((event, index) => (
          <li key={index}>{event}</li>
        ))}
      </ol>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <PixCodeIntlProvider initialLocale={locale}>
    <ServiceProvider services={services}>
      <PlatformProvider platform={platform}>
        <TabStoreProvider>
          <Fixture />
        </TabStoreProvider>
      </PlatformProvider>
    </ServiceProvider>
  </PixCodeIntlProvider>,
);
