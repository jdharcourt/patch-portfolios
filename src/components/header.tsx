import { ArrowUpRight, SlidersHorizontal } from "lucide-react";
export function PatchMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      width="30"
      height="30"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth="1.5">
        <path d="M3 12 20 29M3 19 13 29M7 6 26 25M12 2 30 20M19 2 30 13M2 13 13 2M2 20 20 2M6 26 26 6M12 30 30 12M19 30 30 19" />
      </g>
    </svg>
  );
}
export default function Header({ studio = false }: { studio?: boolean }) {
  return (
    <header className="site-header">
      <a href="/" className="brand" aria-label="Patch People home">
        <img
          className="brand-logo"
          src="/profile-assets/brand/patch-logo.webp"
          alt="Patch"
          width="120"
          height="38"
        />
        <span className="brand-divider" />
        <span className="eyebrow">People</span>
      </a>
      <nav aria-label="Main navigation">
        <a className="community-link" href="https://www.joinpatch.org/">
          Meet the community <ArrowUpRight size={14} />
        </a>
        {/* Plain anchors: these paths can belong to another app on joinpatch.org. */}
        <a className={`studio-link ${studio ? "active" : ""}`} href="/studio">
          <SlidersHorizontal size={14} />
          <span>Profile studio</span>
        </a>
      </nav>
    </header>
  );
}
