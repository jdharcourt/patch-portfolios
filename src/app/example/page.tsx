import type { Metadata } from "next";
import Header from "@/components/header";
import ProfileView from "@/components/profile-view";
import { sampleProfile } from "@/lib/profiles";

export const metadata: Metadata = {
  title: "Example portfolio — Patch People",
  description: "A placeholder Patch community portfolio.",
};

export default function ExamplePage() {
  return (
    <div className="page-shell">
      <Header />
      <main id="main">
        <ProfileView profile={sampleProfile} />
      </main>
    </div>
  );
}

export const revalidate = 300;
