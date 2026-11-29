import { FAQ_ITEMS } from "../data/faq";
import { Link } from "react-router-dom";
import { GITHUB_URL } from "../data/site";

export function FaqList() {
  return (
    <div className="faq-list">
      {FAQ_ITEMS.map((item) => (
        <details className="faq-item" key={item.q}>
          <summary>
            <span>{item.q}</span>
            <svg className="chevron" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </summary>
          <p>{item.a}</p>
        </details>
      ))}
    </div>
  );
}

export function FinalCta() {
  return (
    <div className="final-cta">
      <div>
        <h2>Start working with your agent today.</h2>
        <p>
          Download PixCode, connect the model you already use, and ship code and daily work with
          verified goals.
        </p>
      </div>
      <div className="cta" style={{ margin: "0" }}>
        <Link className="btn primary lg" to="/downloads">
          Download PixCode
        </Link>
        <a className="btn lg" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          Star on GitHub
        </a>
      </div>
    </div>
  );
}
