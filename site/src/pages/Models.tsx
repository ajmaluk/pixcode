import Seo from "../components/Seo";
import ModelsSection from "../generated/ModelsSection";
import { ROUTES } from "../data/site";

export default function Models() {
  return (
    <>
      <Seo meta={ROUTES["/models"]} canonicalPath="/models" />
      <main id="main">
        <section className="block">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Models</div>
              <h1>Bring your own key. Bring your own model.</h1>
              <p className="sec-sub">
                PixCode calls model providers directly from your machine with the API keys you
                already own — nothing is proxied, resold, or metered by us.
              </p>
            </div>
            <div className="doc-block">
              <h2>How BYOK works</h2>
              <ul>
                <li>
                  Open <b>Settings → Model providers</b> and add the provider you use.
                </li>
                <li>
                  Paste the API key from that provider's dashboard — it is stored in your OS
                  credential keyring (Keychain, Credential Manager, or libsecret) and sent only to
                  that provider.
                </li>
                <li>
                  Pick the model per task or per agent. Streaming, vision/multimodal input,
                  structured outputs, and thinking blocks are supported where the provider offers
                  them.
                </li>
              </ul>
              <h2>Supported provider types</h2>
              <ul>
                <li>
                  <b>Direct cloud providers</b> — Anthropic, OpenAI, Google Gemini, DeepSeek,
                  OpenRouter, Groq.
                </li>
                <li>
                  <b>Local runners</b> — Ollama, LM Studio, llama.cpp, vLLM (100% offline, no
                  network requests).
                </li>
                <li>
                  <b>Custom endpoints &amp; gateways</b> — any OpenAI-compatible base URL: your
                  enterprise proxy, LiteLLM, Cloudflare AI Gateway, or a self-hosted router.
                </li>
              </ul>
              <h2>Custom endpoints</h2>
              <p>
                Point a provider entry at any compatible endpoint — useful for corporate gateways,
                regional mirrors, or your own load balancer. Requests go straight from your machine
                to that endpoint.
              </p>
              <h2>Future PixCode provider models</h2>
              <p>
                PixCode ships with no default model provider. Optional PixCode Models (hosted
                inference) are planned — they may be free or paid, and BYOK stays fully supported
                either way.
              </p>
            </div>
          </div>
        </section>
        <ModelsSection />
      </main>
    </>
  );
}
