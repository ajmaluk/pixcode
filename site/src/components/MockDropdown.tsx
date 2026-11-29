import { useEffect, useRef, useState } from "react";

export interface MockDdOption {
  value: string;
  sub?: string;
  disabled?: boolean;
}

/**
 * One of the two composer dropdowns inside the interactive app mockup
 * ("Ask before changes / Edit automatically / Plan only" and "BYOK model").
 */
export default function MockDropdown({
  side,
  options,
  initial,
  shortLabels,
}: {
  side: "mode-dd" | "model-dd";
  options: MockDdOption[];
  initial: string;
  shortLabels: Record<string, string>;
}) {
  const [selected, setSelected] = useState(initial);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const sel = options.find((o) => o.value === selected) ?? options[0];

  return (
    <span className={side === "model-dd" ? "dd right" : "dd"} ref={rootRef}>
      <button
        className="composer-control dd-btn"
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {side === "mode-dd" && (
          <span className="icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6Z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </span>
        )}
        <span className="dd-label">{sel.value}</span>
        <span className="dd-label-short">{shortLabels[sel.value] ?? sel.value}</span>
        <span className="icon sm" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            width="12"
            height="12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>
      <span className="dd-menu" role="menu">
        {options.map((opt) => (
          <button
            key={opt.value}
            className={opt.value === selected ? "dd-item sel" : "dd-item"}
            type="button"
            disabled={opt.disabled}
            onClick={() => {
              if (opt.disabled) return;
              setSelected(opt.value);
              setOpen(false);
            }}
          >
            <span>
              {opt.value}
              {opt.sub && <span className="sub">{opt.sub}</span>}
            </span>
            {!opt.disabled && <span className="tick">✓</span>}
          </button>
        ))}
      </span>
    </span>
  );
}
