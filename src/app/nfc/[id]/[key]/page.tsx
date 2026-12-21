import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Header from "@/components/header";
import { ClaimForm, ResetForm } from "@/components/account-forms";
import { resolveCard } from "@/lib/accounts";
import { getDb } from "@/lib/db";

export const metadata = {
  title: "Set up your Patch card",
  robots: { index: false },
};

export default async function CardLinkPage({
  params,
}: {
  params: Promise<{ id: string; key: string }>;
}) {
  await connection();
  const { id, key } = await params;
  const state = await resolveCard(await getDb(), id, key);
  if (state.kind === "missing") notFound();
  if (state.kind === "profile") redirect(`/profile/${state.slug}`);
  return (
    <div className="page-shell">
      <Header />
      <main id="main" className="account-page">
        {state.kind === "setup" && <ClaimForm cardId={id} cardKey={key} />}
        {state.kind === "reset" && (
          <ResetForm cardId={id} cardKey={key} slug={state.slug} />
        )}
        {state.kind === "unclaimed" && (
          <div className="account-card">
            <div className="eyebrow accent">Card {id}</div>
            <h1>This setup link no longer works.</h1>
            <p>
              The Patch team replaced it with a new one. Ask them for your
              current setup link.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
