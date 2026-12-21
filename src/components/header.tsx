import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

// Plain anchors throughout: these paths can belong to another app on joinpatch.org.
export default function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="site-header">
      <a href="https://www.joinpatch.org/" className="brand" aria-label="Patch">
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
        {children ?? (
          <a className="community-link" href="https://www.joinpatch.org/">
            Meet the community <ArrowUpRight size={14} />
          </a>
        )}
      </nav>
    </header>
  );
}
