"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, LogOut } from "lucide-react";
import { PASSWORD_MIN } from "@/lib/password-rules";

export async function sendJson<T = Record<string, unknown>>(
  url: string,
  body: unknown,
  method = "POST",
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (data as { error?: string }).error ?? "Something went wrong. Try again.",
    );
  return data as T;
}

function useSubmit(action: () => Promise<void>) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return { error, busy, onSubmit };
}

function AccountCard({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="account-card">
      <div className="eyebrow accent">{eyebrow}</div>
      <h1>
        {title}
        <span className="accent">.</span>
      </h1>
      <p>{intro}</p>
      {children}
    </div>
  );
}

function ErrorMessage({ error }: { error: string }) {
  return error ? (
    <div className="feedback error" role="alert">
      {error}
    </div>
  ) : null;
}

function PasswordFields({
  password,
  confirm,
  setPassword,
  setConfirm,
}: {
  password: string;
  confirm: string;
  setPassword: (value: string) => void;
  setConfirm: (value: string) => void;
}) {
  return (
    <>
      <label className="field">
        Password
        <input
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <small>At least {PASSWORD_MIN} characters.</small>
      </label>
      <label className="field">
        Confirm password
        <input
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </label>
    </>
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function ClaimForm({
  cardId,
  cardKey,
}: {
  cardId: string;
  cardKey: string;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const { error, busy, onSubmit } = useSubmit(async () => {
    if (password !== confirm) throw new Error("The passwords don’t match.");
    await sendJson("/studio/api/claim", {
      cardId,
      key: cardKey,
      name,
      slug,
      password,
    });
    window.location.assign("/studio");
  });
  return (
    <AccountCard
      eyebrow={`Card ${cardId} / New profile`}
      title="Make this card yours"
      intro="Pick your name and profile address, then set a password. Only you can edit your profile."
    >
      <form className="account-form" onSubmit={onSubmit}>
        <ErrorMessage error={error} />
        <label className="field">
          Your name
          <input
            required
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!slugEdited) setSlug(slugify(e.target.value));
            }}
          />
        </label>
        <label className="field">
          Profile address
          <span className="slug-input">
            <span>/profile/</span>
            <input
              required
              maxLength={64}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value.toLowerCase());
              }}
            />
          </span>
          <small>
            Lowercase letters, numbers and hyphens. You can change it later.
          </small>
        </label>
        <PasswordFields
          password={password}
          confirm={confirm}
          setPassword={setPassword}
          setConfirm={setConfirm}
        />
        <button className="button primary" disabled={busy}>
          {busy ? "Creating your profile…" : "Create my profile"}
          <ArrowUpRight size={16} />
        </button>
      </form>
    </AccountCard>
  );
}

export function ResetForm({
  cardId,
  cardKey,
  slug,
}: {
  cardId: string;
  cardKey: string;
  slug: string;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const { error, busy, onSubmit } = useSubmit(async () => {
    if (password !== confirm) throw new Error("The passwords don’t match.");
    await sendJson("/studio/api/reset", { cardId, key: cardKey, password });
    window.location.assign("/studio");
  });
  return (
    <AccountCard
      eyebrow={`Card ${cardId} / Password reset`}
      title="Choose a new password"
      intro={
        <>This resets the password for /profile/{slug}. The link works once.</>
      }
    >
      <form className="account-form" onSubmit={onSubmit}>
        <ErrorMessage error={error} />
        <PasswordFields
          password={password}
          confirm={confirm}
          setPassword={setPassword}
          setConfirm={setConfirm}
        />
        <button className="button primary" disabled={busy}>
          {busy ? "Saving…" : "Save new password"}
        </button>
      </form>
    </AccountCard>
  );
}

export function OwnerLogin() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const { error, busy, onSubmit } = useSubmit(async () => {
    await sendJson("/studio/api/login", { identifier, password });
    window.location.reload();
  });
  return (
    <AccountCard
      eyebrow="Profile studio"
      title="Sign in to edit your profile"
      intro="New here? Tap your Patch card on your phone to set up your profile."
    >
      <form className="account-form" onSubmit={onSubmit}>
        <ErrorMessage error={error} />
        <label className="field">
          Profile address or card number
          <input
            required
            autoComplete="username"
            placeholder="your-name"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="button primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AccountCard>
  );
}

export function AdminLogin() {
  const [password, setPassword] = useState("");
  const { error, busy, onSubmit } = useSubmit(async () => {
    await sendJson("/admin/api/login", { password });
    window.location.reload();
  });
  return (
    <AccountCard
      eyebrow="Patch admin"
      title="Card admin"
      intro="Generate blank cards and manage setup links."
    >
      <form className="account-form" onSubmit={onSubmit}>
        <ErrorMessage error={error} />
        <label className="field">
          Admin password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="button primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AccountCard>
  );
}

export function SignOutButton({ endpoint }: { endpoint: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="button quiet sign-out"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await sendJson(endpoint, {}).catch(() => undefined);
        window.location.reload();
      }}
    >
      <LogOut size={14} />
      Sign out
    </button>
  );
}
