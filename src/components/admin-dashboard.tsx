"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, Link2 } from "lucide-react";
import { sendJson } from "./account-forms";
import { download } from "./profile-view";
import type { CardSummary } from "@/lib/accounts";

type Generated = { cards: { id: string; url: string }[]; csv: string };
type IssuedLink = { id: string; kind: "setup" | "reset"; url: string };

export default function AdminDashboard({
  initialCards,
  origin,
}: {
  initialCards: CardSummary[];
  origin: string;
}) {
  const [count, setCount] = useState(10);
  const [batch, setBatch] = useState<Generated>();
  const [issued, setIssued] = useState<IssuedLink>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lookup, setLookup] = useState("");
  const router = useRouter();
  const cards = initialCards;
  const claimed = cards.filter((card) => card.status === "claimed").length;

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const result = await sendJson<Generated>("/admin/api/cards", { count });
      setBatch(result);
      router.refresh();
      download(
        result.csv,
        `patch-cards-${result.cards[0].id}.csv`,
        "text/csv;charset=utf-8",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function newLink(id: string, claimedCard?: boolean) {
    const question =
      claimedCard === undefined
        ? `Create a new link for card ${id}? If it's still waiting, its current setup link stops working. If it's set up, this creates a one-time password reset link.`
        : claimedCard
          ? `Create a one-time password reset link for card ${id}? Send it only to the card's owner.`
          : `Replace the setup link for card ${id}? The link already written to the card will stop working, so the card must be rewritten.`;
    if (!window.confirm(question)) return;
    setError("");
    try {
      setIssued(await sendJson<IssuedLink>(`/admin/api/cards/${id}/link`, {}));
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <div className="studio-heading">
        <div>
          <div className="eyebrow accent">Patch admin / Cards</div>
          <h1>
            Card admin<span className="accent">.</span>
          </h1>
          <p>
            {cards.length} cards · {claimed} set up · {cards.length - claimed}{" "}
            waiting. Links use {origin}.
          </p>
        </div>
      </div>
      {error && (
        <div className="feedback error" role="alert">
          {error}
        </div>
      )}
      <section className="studio-form admin-generate">
        <div className="form-heading">
          <h2>Generate blank cards</h2>
        </div>
        <p className="admin-note">
          Each card gets the next card number and a secret, one-time setup link.
          Write the URL column to each NFC tag in order. Setup links are shown
          only now, so keep the CSV until the cards are written. Or skip the CSV
          and tap blank cards one after another with the Patch Cards iPhone app,
          which signs in with the admin password.
        </p>
        <form
          className="admin-generate-form"
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
        >
          <label className="field">
            Number of cards
            <input
              type="number"
              min={1}
              max={500}
              required
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
          <button className="button primary" disabled={busy}>
            {busy ? "Generating…" : "Generate and download CSV"}
          </button>
        </form>
        {batch && (
          <div className="batch-result">
            <div className="batch-heading">
              <strong>
                Cards {batch.cards[0].id}–{batch.cards.at(-1)!.id}
              </strong>
              <button
                type="button"
                className="button"
                onClick={() =>
                  download(
                    batch.csv,
                    `patch-cards-${batch.cards[0].id}.csv`,
                    "text/csv;charset=utf-8",
                  )
                }
              >
                <Download size={14} /> Download CSV again
              </button>
            </div>
            <ol className="url-list">
              {batch.cards.map((card) => (
                <li key={card.id}>
                  <span>{card.id}</span>
                  <code>{card.url}</code>
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>
      {issued && (
        <div className="feedback issued-link" role="status">
          <strong>
            {issued.kind === "setup"
              ? `New setup link for card ${issued.id}. Rewrite the card with it:`
              : `One-time password reset link for card ${issued.id}, valid for 72 hours:`}
          </strong>
          <code>{issued.url}</code>
          <button
            type="button"
            className="button quiet"
            onClick={() => navigator.clipboard.writeText(issued.url)}
          >
            <Copy size={14} /> Copy
          </button>
        </div>
      )}
      <form
        className="admin-generate-form card-lookup"
        onSubmit={(e) => {
          e.preventDefault();
          const id = lookup.trim();
          if (id) newLink(id);
        }}
      >
        <label className="field">
          Card number
          <input
            inputMode="numeric"
            pattern="[0-9]{6,9}"
            placeholder="000123"
            value={lookup}
            onChange={(e) => setLookup(e.target.value)}
          />
        </label>
        <button className="button">
          <Link2 size={14} /> New link for this card
        </button>
      </form>
      <section className="card-table-wrap">
        <table className="card-table">
          <thead>
            <tr>
              <th>Card</th>
              <th>Status</th>
              <th>Profile</th>
              <th>Created</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cards.length === 0 && (
              <tr>
                <td colSpan={5}>
                  No cards yet. Generate your first batch above.
                </td>
              </tr>
            )}
            {cards.map((card) => (
              <tr key={card.id}>
                <td className="mono">{card.id}</td>
                <td>
                  <span
                    className={`status ${card.status === "unclaimed" && card.written ? "written" : card.status}`}
                  >
                    {card.status === "claimed"
                      ? "Set up"
                      : card.written
                        ? "Written"
                        : "Waiting"}
                  </span>
                </td>
                <td>
                  {card.slug ? (
                    <a
                      href={`/profile/${card.slug}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {card.name} · /profile/{card.slug}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="mono">{card.createdAt.slice(0, 10)}</td>
                <td>
                  <button
                    type="button"
                    className="button quiet"
                    onClick={() => newLink(card.id, card.status === "claimed")}
                  >
                    <Link2 size={14} />
                    {card.status === "claimed"
                      ? "Reset link"
                      : "New setup link"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
