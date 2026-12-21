import { notFound } from "next/navigation";
import Header from "@/components/header";
import ProfileView from "@/components/profile-view";
import { getProfile, getProfiles } from "@/lib/profiles";
export function generateStaticParams() {
  return getProfiles().map((p) => ({ slug: p.slug }));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const p = getProfile((await params).slug);
  return {
    title: p ? `${p.name} — Patch People` : "Profile not found — Patch",
    description: p?.bio.slice(0, 160),
  };
}
export default async function ProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const p = getProfile((await params).slug);
  if (!p) notFound();
  return (
    <div className="page-shell">
      <Header />
      <main id="main">
        <ProfileView profile={p} />
      </main>
    </div>
  );
}
