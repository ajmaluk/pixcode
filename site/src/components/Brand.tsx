import { Link } from "react-router-dom";

export function PixCodeMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      className="mark"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ borderRadius: Math.round(size * 0.27) }}
    >
      <rect width="512" height="512" rx="112" fill="#ffffff" />
      <path
        fill="#0b0b0c"
        d="M173 88H312a120 120 0 0 1 0 240H214q-12 0-21 8l-98.6 87.1Q72 443 78.2 413.6L102.5 300Q116.6 234 170 234h132a26 26 0 0 0 0-52H121q-17 0-9.1-15.1l31.9-61.2Q153 88 173 88Z"
      />
    </svg>
  );
}

export function BrandLink({ onClick }: { onClick?: () => void }) {
  return (
    <Link className="brand" to="/" aria-label="PixCode Home" onClick={onClick}>
      <PixCodeMark />
      PixCode
    </Link>
  );
}
