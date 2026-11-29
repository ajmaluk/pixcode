import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CATEGORIES, PLUGINS } from "../data/plugins";

export function PluginIcon({ icon, name }: { icon: string; name: string }) {
  return (
    <span className="plugin-icon">
      <img src={icon} alt="" width="40" height="40" loading="lazy" />
    </span>
  );
}

export function PluginCard({
  slug,
  headingTag = "h3",
}: {
  slug: string;
  headingTag?: "h2" | "h3";
}) {
  const p = PLUGINS.find((x) => x.slug === slug)!;
  const Heading = headingTag;
  return (
    <Link className="plugin-card" to={`/plugins/${p.slug}`}>
      <div className="plugin-card-top">
        <PluginIcon icon={p.icon} name={p.name} />
        <div className="plugin-name">
          <Heading>{p.name}</Heading>
          <div className="plugin-pkg">{p.pkg}</div>
        </div>
      </div>
      <p>{p.tagline}</p>
      <span className="plugin-badge">Built-in · Ready</span>
    </Link>
  );
}

/** Search + category filter grid used by /plugins. */
export default function PluginGrid() {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLUGINS.filter((p) => {
      if (cat !== "all" && p.category !== cat) return false;
      if (!q) return true;
      return (
        (p.name + " " + p.pkg + " " + p.tagline + " " + p.description).toLowerCase().includes(q) ||
        p.slug.includes(q)
      );
    });
  }, [query, cat]);

  return (
    <>
      <div className="plugin-tools">
        <div className="plugin-search">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            placeholder="Search plugins…"
            aria-label="Search plugins by name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="plugin-chips" role="group" aria-label="Filter plugins by category">
          {(["all", ...CATEGORIES] as string[]).map((c) => (
            <button
              key={c}
              className={cat === c ? "plugin-chip sel" : "plugin-chip"}
              type="button"
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
            >
              {c === "all" ? "All" : c}
            </button>
          ))}
        </div>
      </div>
      <p className="plugin-empty" hidden={filtered.length !== 0}>
        No plugins match your search. Try a different name or category.
      </p>
      <div className="plugin-grid" id="plugin-grid">
        {filtered.map((p) => (
          <PluginCard key={p.slug} slug={p.slug} headingTag="h2" />
        ))}
      </div>
    </>
  );
}
