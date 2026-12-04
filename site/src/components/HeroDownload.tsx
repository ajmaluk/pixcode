import { useEffect, useRef, useState } from "react";
import {
  DOWNLOAD_OPTIONS,
  OS_LABELS,
  detectArchitecture,
  detectOS,
  type DetectedArch,
} from "../data/site";

/**
 * Single download button with a chevron dropdown listing every platform.
 * The label personalizes to the detected OS; matching rows get a "Detected" chip.
 */
export default function HeroDownload() {
  const [open, setOpen] = useState(false);
  const [os, setOS] = useState<ReturnType<typeof detectOS>>(null);
  const [arch, setArch] = useState<DetectedArch>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOS(detectOS()), []);
  useEffect(() => {
    let live = true;
    void detectArchitecture().then((value) => {
      if (live) setArch(value);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="dl-dd" id="hero-dl-dd" ref={rootRef}>
      <button
        className="btn primary lg dl-dd-btn"
        id="hero-download"
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="hero-dl-menu"
        ref={btnRef}
        onClick={() => setOpen(!open)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span>{os ? OS_LABELS[os] : "Download PixCode"}</span>
        <svg
          className="dl-dd-chevron"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div
        className={open ? "dl-dd-menu open" : "dl-dd-menu"}
        id="hero-dl-menu"
        role="menu"
        aria-label="Choose your platform"
      >
        <span className="dl-dd-title">macOS 13+ · Windows 10/11 · Linux</span>
        {DOWNLOAD_OPTIONS.map((opt) => (
          <a
            key={opt.label + opt.ext}
            role="menuitem"
            href={opt.href}
            download
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>{opt.label}</span>
            <span className="dl-dd-ext">{opt.ext}</span>
            {os === opt.os && arch === opt.arch && (
              <span className="dl-dd-detected">Detected</span>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}
