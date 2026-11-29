import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { NAV_ITEMS, GITHUB_URL } from "../data/site";
import { BrandLink } from "./Brand";

function GitHubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.69 5.4-5.25 5.68.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .3.2.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

export default function Header() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  // Close the drawer on navigation and when leaving the mobile breakpoint.
  useEffect(() => setOpen(false), [location]);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 901px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const setNavOpen = (next: boolean) => setOpen(next);

  return (
    <>
      <div
        className={open ? "nav-backdrop open" : "nav-backdrop"}
        id="nav-backdrop"
        hidden={!open}
        aria-hidden="true"
        onClick={() => setNavOpen(false)}
      />
      <header className="site">
        <div className="wrap">
          <button
            className="menu-toggle"
            id="menu-toggle"
            type="button"
            aria-expanded={open}
            aria-controls="main-nav"
            aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setNavOpen(!open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <BrandLink />
          <nav className={open ? "main open" : "main"} id="main-nav" aria-label="Main">
            <button
              className="nav-close"
              id="nav-close"
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setNavOpen(false)}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            {NAV_ITEMS.map((item) => {
              const isHash = item.to.startsWith("/#");
              const isActive = isHash
                ? location.pathname === "/" && location.hash === item.to.slice(1)
                : location.pathname === item.to ||
                  (item.to === "/plugins" && location.pathname.startsWith("/plugins/"));
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className={isActive ? "active" : undefined}
                  aria-current={isActive ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="head-right">
            <a
              className="btn icon-only"
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PixCode on GitHub"
              title="PixCode on GitHub"
            >
              <GitHubIcon />
            </a>
            <Link className="btn primary" to="/downloads">
              Download
            </Link>
          </div>
        </div>
      </header>
    </>
  );
}
