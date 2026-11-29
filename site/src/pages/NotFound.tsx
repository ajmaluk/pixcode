import { Link } from "react-router-dom";
import Seo from "../components/Seo";
import { ROUTES, GITHUB_URL } from "../data/site";

export default function NotFound() {
  return (
    <>
      <Seo meta={ROUTES["/404"]} canonicalPath="/404" />
      <main id="main" className="nf-main">
        <div className="wrap">
          <div className="code">404</div>
          <h1>This page does not exist.</h1>
          <p>The address may be mistyped, or the page moved.</p>
          <div className="links">
            <Link className="primary" to="/">
              Back to home
            </Link>
            <Link to="/docs">Docs</Link>
            <a href={GITHUB_URL + "/issues"} target="_blank" rel="noopener noreferrer">
              Report a problem
            </a>
          </div>
        </div>
      </main>
    </>
  );
}
