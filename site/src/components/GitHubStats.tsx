import { useEffect, useState } from "react";
import { GITHUB_URL, RELEASE_TAG } from "../data/site";

interface RepoStats {
  stars: string | null;
  forks: string | null;
  failed: boolean;
}

/** Live GitHub stars/forks. No invented numbers: on failure the note says so. */
export default function GitHubStats() {
  const [stats, setStats] = useState<RepoStats>({ stars: null, forks: null, failed: false });

  useEffect(() => {
    let cancelled = false;
    fetch("https://api.github.com/repos/ajmaluk/pixcode", {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((r) => {
        if (!r.ok) throw new Error("repo");
        return r.json();
      })
      .then((repo) => {
        if (cancelled) return;
        setStats({
          stars: repo.stargazers_count !== undefined ? String(repo.stargazers_count) : null,
          forks: repo.forks_count !== undefined ? String(repo.forks_count) : null,
          failed: false,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setStats({ stars: null, forks: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const note = stats.failed
    ? "Live count unavailable — see the repository."
    : "Live count from the public repository.";

  return (
    <>
      <div className="card">
        <div className="price-tag">GitHub Stars</div>
        <div className="stat-num">{stats.stars ?? "—"}</div>
        <p>{note}</p>
      </div>
      <div className="card">
        <div className="price-tag">GitHub Forks</div>
        <div className="stat-num">{stats.forks ?? "—"}</div>
        <p>{note}</p>
      </div>
      <div className="card">
        <div className="price-tag">License</div>
        <div className="stat-num" style={{ fontSize: "26px" }}>
          Apache-2.0
        </div>
        <p>Permissive open source for personal and commercial use.</p>
      </div>
      <div className="card">
        <div className="price-tag">Latest Release</div>
        <div className="stat-num">{RELEASE_TAG}</div>
        <p>
          Download the current installers —{" "}
          <a
            href={`${GITHUB_URL}/releases/tag/${RELEASE_TAG}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            view release
          </a>
          .
        </p>
      </div>
    </>
  );
}
