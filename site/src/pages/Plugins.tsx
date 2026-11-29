import Seo from "../components/Seo";
import PluginGrid from "../components/PluginGrid";
import { ROUTES } from "../data/site";

export default function Plugins() {
  return (
    <>
      <Seo meta={ROUTES["/plugins"]} canonicalPath="/plugins" />
      <main id="main">
        <section className="block">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Extensibility</div>
              <h1>20 built-in plugins. Endless agent capabilities.</h1>
              <p className="sec-sub">
                PixCode bundles 20 production-tested plugins directly inside the application, plus
                native Model Context Protocol (MCP) server support for unlimited extensibility.
                Click any plugin to see what it does, example prompts, and requirements.
              </p>
            </div>
            <PluginGrid />
          </div>
        </section>
      </main>
    </>
  );
}
