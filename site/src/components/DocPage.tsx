import Seo from "../components/Seo";
import DocsContent from "../generated/DocsContent";
import TermsContent from "../generated/TermsContent";
import PrivacyContent from "../generated/PrivacyContent";
import { ROUTES } from "../data/site";

/**
 * Static legal/documentation pages: the content is the exact converted HTML
 * from the legacy pages, wrapped in the shared layout.
 */
export function Docs() {
  return (
    <>
      <Seo meta={ROUTES["/docs"]} canonicalPath="/docs" />
      <main id="main" className="doc-page">
        <DocsContent />
      </main>
    </>
  );
}

export function Terms() {
  return (
    <>
      <Seo meta={ROUTES["/terms"]} canonicalPath="/terms" />
      <main id="main" className="doc-page">
        <TermsContent />
      </main>
    </>
  );
}

export function Privacy() {
  return (
    <>
      <Seo meta={ROUTES["/privacy"]} canonicalPath="/privacy" />
      <main id="main" className="doc-page">
        <PrivacyContent />
      </main>
    </>
  );
}
