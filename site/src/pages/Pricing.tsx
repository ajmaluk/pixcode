import Seo from "../components/Seo";
import PricingSection from "../generated/PricingSection";
import { ROUTES } from "../data/site";

export default function Pricing() {
  return (
    <>
      <Seo meta={ROUTES["/pricing"]} canonicalPath="/pricing" />
      <main id="main">
        <section className="block">
          <div className="wrap">
            <h1
              className="lede"
              style={{ textAlign: "center", maxWidth: "760px", marginTop: "48px" }}
            >
              PixCode is free to use with your own API key — free for all time. Future PixCode
              provider models may be free or paid.
            </h1>
          </div>
        </section>
        <PricingSection />
        <section className="block">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Details</div>
              <h2>What "free for all time" means.</h2>
            </div>
            <div className="doc-block">
              <ul>
                <li>
                  The PixCode desktop app and CLI are free — no subscription, no trial, no feature
                  paywall, licensed under Apache-2.0.
                </li>
                <li>
                  PixCode ships with no default model provider. You bring your own API key and pay
                  that provider directly for what you consume.
                </li>
                <li>
                  Login is optional: choose "Skip for now" on the first launch screen and use
                  PixCode without an account.
                </li>
                <li>
                  Future PixCode provider models (hosted inference) may be free or paid — that is
                  separate and optional, and BYOK stays supported either way.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
