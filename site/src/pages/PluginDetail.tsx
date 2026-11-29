import { Link, Navigate, useParams } from "react-router-dom";
import Seo from "../components/Seo";
import { PLUGINS } from "../data/plugins";
import { pluginMeta, ROUTES, RELEASES_URL } from "../data/site";

export default function PluginDetail() {
  const { slug } = useParams();
  const index = PLUGINS.findIndex((p) => p.slug === slug);
  if (index === -1) return <Navigate to="/404" replace />;

  const plugin = PLUGINS[index];
  const prev = PLUGINS[(index - 1 + PLUGINS.length) % PLUGINS.length];
  const next = PLUGINS[(index + 1) % PLUGINS.length];

  return (
    <>
      <Seo
        meta={pluginMeta(plugin.name, plugin.tagline)}
        canonicalPath={`/plugins/${plugin.slug}`}
      />
      <main id="main">
        <div className="wrap">
          <nav className="back-line detail-crumb" aria-label="Breadcrumb">
            <Link className="back-link" to="/">
              PixCode
            </Link>
            <span className="back-link" aria-hidden="true">
              /
            </span>
            <Link className="back-link" to="/plugins">
              Plugins
            </Link>
            <span className="back-link" aria-hidden="true">
              /
            </span>
            <span className="back-link" aria-current="page">
              {plugin.name}
            </span>
          </nav>
          <div className="detail-hero">
            <span className="detail-icon">
              <img src={plugin.icon} alt={`${plugin.name} plugin icon`} width="84" height="84" />
            </span>
            <div>
              <h1>{plugin.name}</h1>
              <span className="pkg">{plugin.pkg}</span>
              <div className="detail-meta">
                <span className="meta-chip">{plugin.category}</span>
                <span className="meta-chip on">Enable it in Settings → Plugins</span>
                <span className="meta-chip on">Built-in · Free</span>
              </div>
            </div>
          </div>
          <p className="detail-lead">{plugin.tagline}</p>
          <p className="detail-desc">{plugin.description}</p>
          <div className="detail-grid">
            <div className="detail-card">
              <h2>What it does</h2>
              <ul>
                {plugin.does.map((item) => (
                  <li key={item.slice(0, 24)}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="detail-card prompts">
              <h2>Example prompts</h2>
              <ul>
                {plugin.prompts.map((item) => (
                  <li key={item.slice(0, 24)}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="detail-card req-card">
            <h2>Requirements</h2>
            <p>{plugin.requirements}</p>
          </div>
          <div className="back-line detail-prevnext">
            <Link className="back-link" to={`/plugins/${prev.slug}`}>
              ← {prev.name}
            </Link>
            <Link className="back-link" to="/plugins">
              ← All 20 plugins
            </Link>
            <Link className="back-link" to={`/plugins/${next.slug}`}>
              {next.name} →
            </Link>
            <a className="back-link" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
              Download PixCode →
            </a>
          </div>
        </div>
      </main>
    </>
  );
}
