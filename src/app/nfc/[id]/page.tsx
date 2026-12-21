import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Header from "@/components/header";
import { resolveCard } from "@/lib/accounts";
import { getDb } from "@/lib/db";

export const metadata = { title: "Patch card", robots: { index: false } };

export default async function CardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const state = await resolveCard(await getDb(), id);
  if (state.kind === "missing") notFound();
  if (state.kind === "profile") redirect(`/profile/${state.slug}`);
  return (
    <div className="page-shell">
      <Header />
      <main id="main" className="account-page">
        <div className="account-card">
          <div className="eyebrow accent">Card {id}</div>
          <h1>This card isn’t set up yet.</h1>
          <p>
            Tap the card again on your phone to create your profile. If that
            doesn’t work, ask the Patch team for a new setup link.
          </p>
        </div>
      </main>
    </div>
  );
}
