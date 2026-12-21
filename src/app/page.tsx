import Header from "@/components/header";
import ProfileView from "@/components/profile-view";
import { getProfiles } from "@/lib/profiles";
export default function Home() {
  return (
    <div className="page-shell">
      <Header />
      <main id="main">
        <ProfileView profile={getProfiles()[0]} />
      </main>
      <div className="example-note">
        EXAMPLE PROFILE · FICTIONAL CONTENT ·{" "}
        <a href="/studio">MAKE IT YOURS ↗</a>
      </div>
    </div>
  );
}
