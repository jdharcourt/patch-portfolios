import Header from "@/components/header";
import Studio from "@/components/studio";
import { getProfiles } from "@/lib/profiles";
export const metadata = {
  title: "Profile studio — Patch People",
  robots: { index: false, follow: false },
};
export default function StudioPage() {
  return (
    <div className="page-shell">
      <Header studio />
      <main id="main">
        <Studio initial={getProfiles()} />
      </main>
    </div>
  );
}
