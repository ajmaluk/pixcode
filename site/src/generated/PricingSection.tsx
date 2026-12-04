/* Auto-converted from the legacy static site. legacy index.html #pricing
 * Keep class names in sync with src/styles/global.css. */
export default function PricingSection({
  headingLevel = "h2",
}: {
  headingLevel?: "h1" | "h2";
}) {
  const Heading = headingLevel;
  return (
    <>
      <section className="block">
        {" "}
        <div className="wrap">
          {" "}
          <div className="sec-head">
            {" "}
            <div className="kicker">Pricing</div>{" "}
            <Heading>Free to use with your own API key — free for all time.</Heading>{" "}
            <p className="sec-sub">
              {" "}
              PixCode ships with no default model provider: you connect your own keys (or local
              models) and pay that provider directly. Future PixCode provider models may be free or
              paid. Login is optional — choose “Skip for now”.{" "}
            </p>{" "}
          </div>{" "}
          <div className="pricing-grid">
            {" "}
            <div className="pricing-card featured">
              {" "}
              <div className="price-tag">Free · Your Own API Key</div> <h3>PixCode App</h3>{" "}
              <div className="pricing-val">$0</div>{" "}
              <span className="pricing-sub">Free for all time · personal &amp; commercial use</span>{" "}
              <ul className="pricing-features">
                {" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Desktop application (macOS, Windows, Linux)
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Unified CLI in terminal (<span className="mono">pixcode</span>)
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  19 official bundled plugins pre-installed
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Unlimited BYOK model keys with zero markup
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  100% offline local models (Ollama, LM Studio)
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Full MCP client &amp; server integration
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Permissive Apache-2.0 license
                </li>{" "}
              </ul>{" "}
            </div>{" "}
            <div className="pricing-card">
              {" "}
              <div className="price-tag">Optional Cloud Convenience</div> <h3>PixCode Models</h3>{" "}
              <div className="pricing-val">Coming Soon</div>{" "}
              <span className="pricing-sub">Optional · may be free or paid</span>{" "}
              <ul className="pricing-features">
                {" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Hosted model inference without key setup
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Promotional free token credits
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Flexible pay-as-you-go or usage tiers
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  BYOK remains 100% free and supported
                </li>{" "}
              </ul>{" "}
            </div>{" "}
            <div className="pricing-card">
              {" "}
              <div className="price-tag">Teams &amp; Organizations</div>{" "}
              <h3>Enterprise &amp; Self-Hosted</h3> <div className="pricing-val">Custom</div>{" "}
              <span className="pricing-sub">Airgapped &amp; custom team deployments</span>{" "}
              <ul className="pricing-features">
                {" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Self-hosted remote relay infrastructure
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Centralized team policies &amp; permission guardrails
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Custom model gateways &amp; audit logging
                </li>{" "}
                <li>
                  <svg viewBox="0 0 24 24">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>{" "}
                  Priority enterprise support from UTHAKKAN
                </li>{" "}
              </ul>{" "}
            </div>{" "}
          </div>{" "}
        </div>{" "}
      </section>
    </>
  );
}
