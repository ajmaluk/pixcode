import { Fragment } from "react";
import Seo from "../components/Seo";
import { RELEASE_NOTES, type ReleaseNoteKind } from "../data/changelog.generated";
import { ROUTES } from "../data/site";

const SECTION_TITLES: Record<ReleaseNoteKind, string> = {
  features: "New",
  improvements: "Improvements",
  fixes: "Fixes",
};

function anchorFor(version: string) {
  return `v${version.replace(/\./gu, "-")}`;
}

/** Renders the limited inline markdown the notes use: `code` spans plus plain text. */
function renderInline(text: string) {
  return text
    .split(/(`[^`]+`)/u)
    .map((part, index) =>
      part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
        <code key={`${index}-${part}`}>{part.slice(1, -1)}</code>
      ) : (
        <Fragment key={`${index}-${part}`}>{part}</Fragment>
      ),
    );
}

export default function Changelog() {
  return (
    <>
      <Seo meta={ROUTES["/changelog"]} canonicalPath="/changelog" />
      <main id="main">
        <section className="block">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Changelog</div>
              <h1>Every PixCode release.</h1>
              <p className="sec-sub">
                New features, improvements, and fixes, newest first — the same notes PixCode shows
                in the app after an update.
              </p>
            </div>
            <div className="changelog">
              {RELEASE_NOTES.map((entry) => (
                <article
                  key={entry.version}
                  className="card changelog-entry"
                  id={anchorFor(entry.version)}
                >
                  <header className="changelog-entry-head">
                    <div className="changelog-version">
                      <h2>v{entry.version}</h2>
                      <time dateTime={entry.date}>{entry.date}</time>
                    </div>
                    <p className="changelog-headline">{entry.headline}</p>
                    <p className="changelog-summary">{entry.summary}</p>
                  </header>
                  <div className="changelog-sections">
                    {entry.sections.map((section) => (
                      <div key={section.kind} className="changelog-section">
                        <h3>{SECTION_TITLES[section.kind]}</h3>
                        <ul>
                          {section.items.map((item) => (
                            <li key={item}>{renderInline(item)}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
