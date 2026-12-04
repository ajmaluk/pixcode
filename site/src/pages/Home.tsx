import { Link } from "react-router-dom";
import Seo from "../components/Seo";
import AppMock from "../components/AppMock";
import HeroDownload from "../components/HeroDownload";
import { FaqList, FinalCta } from "../components/FaqList";
import GitHubStats from "../components/GitHubStats";
import { RELEASE_TAG } from "../data/site";
import { PluginCard } from "../components/PluginGrid";
import WhySection from "../generated/WhySection";
import FeaturesSection from "../generated/FeaturesSection";
import ModelsSection from "../generated/ModelsSection";
import WhoSection from "../generated/WhoSection";
import PricingSection from "../generated/PricingSection";
import { FAQ_ITEMS } from "../data/faq";
import { ROUTES, GITHUB_URL } from "../data/site";

const HOME_PLUGIN_SLUGS = [
  "github",
  "gitlab",
  "computer-use",
  "browser-use",
  "android-emulator",
  "ios-simulator",
  "canva",
  "design",
];

const HOME_JSON_LD = [
  {
    id: "ld-software",
    data: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "PixCode",
      operatingSystem: "macOS 13+, Windows, Linux",
      applicationCategory: "DeveloperApplication",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      description: ROUTES["/"].description,
      author: { "@type": "Person", name: "Muhammed Ajmal U K (UTHAKKAN)" },
      license: "https://opensource.org/licenses/Apache-2.0",
      url: GITHUB_URL,
    },
  },
  {
    id: "ld-faq",
    data: {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  },
];

export default function Home() {
  return (
    <>
      <Seo meta={ROUTES["/"]} canonicalPath="/" jsonLd={HOME_JSON_LD} />
      <main id="main">
        <section className="hero">
          <div className="hero-glow" />
          <div className="wrap">
            <div className="eyebrow">
              <span className="badge-dot" />
              <span className="full">
                Free &amp; Open Source · Apache-2.0 · Bring Your Own Keys
              </span>
              <span className="short">Free &amp; Open Source</span>
            </div>
            <h1>
              Your AI agent for <span className="dim">work and code</span>
            </h1>
            <p className="lede">
              Give PixCode a goal — code or daily work — and it plans, builds, runs tools, and
              verifies the result. All on your machine, with your own model keys or local models.
            </p>
            <div className="cta">
              <HeroDownload />
            </div>
            <p className="fineprint">
              <span>{RELEASE_TAG} available now</span>
              <span className="sep">·</span>{" "}macOS 13+ · Windows · Linux
              <span className="sep">·</span>{" "}free for all time with your own API key
            </p>
            <div className="mock-wrap">
              <AppMock />
            </div>
          </div>
        </section>

        <div id="why">
          <WhySection />
        </div>

        <section className="block" id="plugins">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Extensibility</div>
              <h2>19 built-in plugins. Endless agent capabilities.</h2>
              <p className="sec-sub">
                PixCode bundles 19 production-tested plugins directly inside the application, plus
                native Model Context Protocol (MCP) server support for unlimited extensibility.
                Click any plugin to see what it does, example prompts, and requirements.
              </p>
            </div>
            <div className="plugin-grid" id="plugin-grid">
              {HOME_PLUGIN_SLUGS.map((slug) => (
                <PluginCard key={slug} slug={slug} />
              ))}
            </div>
            <div className="plugin-more">
              <Link className="btn" to="/plugins">
                Show all 19 plugins
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </Link>
            </div>
          </div>
        </section>

        <div id="features">
          <FeaturesSection />
        </div>
        <ModelsSection />
        <WhoSection />

        <section className="block" id="proof">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Built In Public</div>
              <h2>Real project metrics, loaded live from GitHub.</h2>
              <p className="sec-sub">
                No invented numbers, ratings, or testimonials — just the live, public repository.
              </p>
            </div>
            <div className="grid4">
              <GitHubStats />
            </div>
          </div>
        </section>

        <section className="block" id="downloads">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Get PixCode</div>
              <h2>Download for macOS, Windows, and Linux.</h2>
              <p className="sec-sub">
                The desktop package includes both the graphical app and the terminal CLI.
              </p>
            </div>
            <div className="dl-summary">
              <div className="dl-summary-chips">
                <span className="tag">macOS 13+ · .dmg (arm64 / x64)</span>
                <span className="tag">Windows 10/11 · .exe (x64 / ARM64)</span>
                <span className="tag">Linux · .AppImage / .deb / .rpm</span>
              </div>
              <Link className="btn lg" to="/downloads">
                All downloads, install steps &amp; system requirements →
              </Link>
            </div>
          </div>
        </section>

        <PricingSection />

        <section className="block" id="faq">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">FAQ</div>
              <h2>Frequently asked questions.</h2>
              <p className="sec-sub">
                Clear, honest answers on pricing, model keys, security, and platforms.
              </p>
            </div>
            <FaqList />
            <FinalCta />
          </div>
        </section>
      </main>
    </>
  );
}
