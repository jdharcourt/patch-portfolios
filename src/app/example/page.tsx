import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Header from "@/components/header";
import ProfileView from "@/components/profile-view";
import { EXAMPLE_PROFILE_SLUG, getProfile } from "@/lib/profiles";

export const metadata: Metadata = {
  title: "Example portfolio — Patch People",
  description:
    "A placeholder Patch community portfolio. Make it yours in the profile studio.",
};

export default function ExamplePage() {
  const profile = getProfile(EXAMPLE_PROFILE_SLUG);
  if (!profile) notFound();
  return (
    <div className="page-shell">
      <Header />
      <main id="main">
        <ProfileView profile={profile} />
      </main>
      <div className="example-note">
        EXAMPLE PROFILE · FICTIONAL CONTENT ·{" "}
        <a href="/studio">MAKE IT YOURS ↗</a>
      </div>
    </div>
  );
}
