import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ConversationDraftEmptyState } from "@/v4/ConversationDraftEmptyState.js";
import { PixCodeIntlProvider, usePixCodeIntl } from "@/i18n/IntlProvider.js";
import "@/styles.css";

const params = new URLSearchParams(location.search);
const theme = params.get("theme") ?? "light";
document.documentElement.className = `${theme} theme-zai-${theme}`;
const compact = params.has("compact");

function Fixture() {
  const { locale, setLocale } = usePixCodeIntl();
  const [revision, setRevision] = useState(0);
  return (
    <main className="min-h-dvh bg-background p-4 text-ui-base text-foreground">
      <button onClick={() => setLocale(locale === "zh-CN" ? "en-US" : "zh-CN")}>
        Switch language
      </button>
      <button onClick={() => setRevision(revision + 1)}>Render parent {revision}</button>
      <section
        data-testid="greeting-column"
        className="mt-24"
        style={{ width: compact ? "100%" : 672 }}
      >
        <ConversationDraftEmptyState compactForRemoteControl={compact} />
        {/* Only the positional impact of the header on the next sibling node is measured; the real composer is overridden by desktop E2E. */}
        <input
          data-testid="following-input"
          aria-label="Message"
          className="h-24 w-full rounded-2xl border border-input-border bg-input"
        />
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <PixCodeIntlProvider initialLocale={params.get("locale") === "en-US" ? "en-US" : "zh-CN"}>
    <Fixture />
  </PixCodeIntlProvider>,
);
