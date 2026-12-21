import { cache } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import Header from "@/components/header";
import ProfileView from "@/components/profile-view";
import { findProfileBySlug } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { CUSTOM_PAGE_SANDBOX, userContentOrigin } from "@/lib/security";

const load = cache(async (slug: string) => {
  await connection();
  return findProfileBySlug(await getDb(), slug);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const stored = await load((await params).slug);
  return {
    title: stored
      ? `${stored.profile.name} — Patch People`
      : "Profile not found — Patch",
    description: stored?.profile.bio.slice(0, 160) || undefined,
  };
}

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const stored = await load((await params).slug);
  if (!stored) notFound();
  const { profile } = stored;
  if (stored.useCustomHtml) {
    // Owner code runs in an opaque-origin sandbox, so it cannot read Patch
    // cookies or storage, or make same-origin requests with a visitor's session.
    return (
      <main id="main" className="custom-profile">
        <iframe
          src={`${userContentOrigin()}/profile/${profile.slug}/content`}
          sandbox={CUSTOM_PAGE_SANDBOX}
          title={`${profile.name}'s profile`}
          referrerPolicy="no-referrer"
        />
      </main>
    );
  }
  return (
    <div className="page-shell">
      <Header />
      <main id="main">
        <ProfileView profile={profile} />
      </main>
    </div>
  );
}
