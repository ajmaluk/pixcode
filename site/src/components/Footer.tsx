import { Link } from "react-router-dom";
import { GITHUB_URL, CONTACT_EMAIL, RELEASE_TAG } from "../data/site";
import { BrandLink } from "./Brand";

const PRODUCT_LINKS = [
  { label: "Downloads", to: "/downloads" },
  { label: "Why PixCode", to: "/#why" },
  { label: "Plugins (19)", to: "/plugins" },
  { label: "Features", to: "/#features" },
  { label: "Models & BYOK", to: "/models" },
  { label: "Pricing", to: "/pricing" },
  { label: "FAQ", to: "/faq" },
  { label: "Changelog", to: "/changelog" },
  { label: "Documentation", to: "/docs" },
];

const COMMUNITY_LINKS = [
  { label: "GitHub Repository", href: GITHUB_URL },
  { label: "Report Issue", href: GITHUB_URL + "/issues" },
  { label: "Release Notes", href: `${GITHUB_URL}/releases/tag/${RELEASE_TAG}` },
  { label: "UTHAKKAN Website", href: "https://uthakkan.in" },
];

const LEGAL_LINKS = [
  { label: "Terms of Service", to: "/terms" },
  { label: "Privacy Policy", to: "/privacy" },
  { label: "Apache-2.0 License", href: GITHUB_URL + "/blob/main/LICENSE" },
  { label: "Third-Party Notices", href: GITHUB_URL + "/blob/main/NOTICE.md" },
];

export default function Footer() {
  return (
    <footer className="site">
      <div className="wrap">
        <div className="foot-grid">
          <div className="foot-brand">
            <BrandLink />
            <p>
              Free, open-source AI agent for work and code — desktop app, CLI, 19 bundled plugins,
              and bring-your-own-key models.
            </p>
            <p className="operator-line">
              PixCode is operated by <strong>Muhammed Ajmal U K (UTHAKKAN)</strong>, Kerala, India.
              <br />
              Contact: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
            </p>
          </div>
          <div className="foot-col">
            <h2>Product</h2>
            {PRODUCT_LINKS.map((l) => (
              <Link key={l.label} to={l.to}>
                {l.label}
              </Link>
            ))}
          </div>
          <div className="foot-col">
            <h2>Community</h2>
            {COMMUNITY_LINKS.map((l) => (
              <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer">
                {l.label}
              </a>
            ))}
          </div>
          <div className="foot-col">
            <h2>Legal</h2>
            {LEGAL_LINKS.map((l) =>
              l.to ? (
                <Link key={l.label} to={l.to}>
                  {l.label}
                </Link>
              ) : (
                <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer">
                  {l.label}
                </a>
              ),
            )}
          </div>
        </div>
        <div className="foot-bottom">
          <span>© 2026 UTHAKKAN · PixCode · Apache-2.0 Open Source</span>
          <span className="mono">pixcode.uthakkan.in</span>
        </div>
      </div>
    </footer>
  );
}
