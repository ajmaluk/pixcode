/* Auto-converted from the legacy static site. legacy index.html #models
 * Keep class names in sync with src/styles/global.css. */
export default function ModelsSection() {
  return (
    <>
      <section className="block">
        {" "}
        <div className="wrap">
          {" "}
          <div className="sec-head">
            {" "}
            <div className="kicker">Models</div>{" "}
            <h2>Use the models you already pay for. Zero markup.</h2>{" "}
            <p className="sec-sub">
              {" "}
              Your API keys are stored in your native OS credential keyring and never leave your
              machine. Choose any provider or go completely offline.{" "}
            </p>{" "}
          </div>{" "}
          <div className="grid3">
            {" "}
            <div className="card">
              {" "}
              <div className="ico">
                <svg viewBox="0 0 24 24">
                  <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              </div>{" "}
              <h3>Direct Cloud Providers</h3>{" "}
              <p>
                Native adapters supporting streaming, vision/multimodal input, structured outputs,
                and thinking blocks.
              </p>{" "}
              <div className="tags">
                {" "}
                <span className="tag">Anthropic Claude</span>{" "}
                <span className="tag">OpenAI GPT-4o</span>{" "}
                <span className="tag">Google Gemini</span>{" "}
                <span className="tag">DeepSeek V3 / R1</span>{" "}
                <span className="tag">OpenRouter</span> <span className="tag">Groq</span>{" "}
              </div>{" "}
            </div>{" "}
            <div className="card">
              {" "}
              <div className="ico">
                <svg viewBox="0 0 24 24">
                  <rect x="2" y="2" width="20" height="8" rx="2" />
                  <rect x="2" y="14" width="20" height="8" rx="2" />
                  <line x1="6" y1="6" x2="6.01" y2="6" />
                  <line x1="6" y1="18" x2="6.01" y2="18" />
                </svg>
              </div>{" "}
              <h3>100% Offline Local Models</h3>{" "}
              <p>
                Run open weights directly on Apple Silicon or NVIDIA GPUs with zero network requests
                and full airgap privacy.
              </p>{" "}
              <div className="tags">
                {" "}
                <span className="tag">Ollama</span> <span className="tag">LM Studio</span>{" "}
                <span className="tag">llama.cpp</span> <span className="tag">vLLM</span>{" "}
                <span className="tag">Qwen 2.5 Coder</span>{" "}
              </div>{" "}
            </div>{" "}
            <div className="card">
              {" "}
              <div className="ico">
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
                  <path d="M2 12h20" />
                </svg>
              </div>{" "}
              <h3>Custom Gateways &amp; Proxies</h3>{" "}
              <p>
                Route requests through your enterprise proxy, load balancer, or cost-optimizing LLM
                routing gateway.
              </p>{" "}
              <div className="tags">
                {" "}
                <span className="tag">LiteLLM</span>{" "}
                <span className="tag">Cloudflare AI Gateway</span>{" "}
                <span className="tag">Self-Hosted</span>{" "}
                <span className="tag">Custom Endpoints</span>{" "}
              </div>{" "}
            </div>{" "}
          </div>{" "}
        </div>{" "}
      </section>
    </>
  );
}
