"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Code2,
  LayoutTemplate,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { sendJson } from "./account-forms";
import type { Profile } from "@/lib/profiles";
import { buildStarterHtml } from "@/lib/starter-template";
import { PASSWORD_MIN } from "@/lib/password-rules";

type Saved = { profile: Profile; customHtml: string; useCustomHtml: boolean };
type TextKey =
  | "name"
  | "slug"
  | "role"
  | "location"
  | "cohort"
  | "email"
  | "phone"
  | "website"
  | "headshot"
  | "availability"
  | "bio"
  | "currently";

export default function ProfileEditor({ initial }: { initial: Saved }) {
  const [p, setP] = useState<Profile>(initial.profile);
  const [interests, setInterests] = useState(
    initial.profile.interests.join(", "),
  );
  const [customHtml, setCustomHtml] = useState(initial.customHtml);
  const [useCustom, setUseCustom] = useState(initial.useCustomHtml);
  const [publishedSlug, setPublishedSlug] = useState(initial.profile.slug);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const feedback = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (message) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [message]);

  function update<K extends keyof Profile>(key: K, value: Profile[K]) {
    setP((current) => ({ ...current, [key]: value }));
    setDirty(true);
  }

  async function save() {
    setBusy(true);
    setMessage(undefined);
    try {
      const saved = await sendJson<Saved>(
        "/studio/api/profile",
        {
          profile: {
            ...p,
            interests: interests
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean),
          },
          customHtml,
          useCustomHtml: useCustom,
        },
        "PUT",
      );
      setP(saved.profile);
      setInterests(saved.profile.interests.join(", "));
      setPublishedSlug(saved.profile.slug);
      setDirty(false);
      setMessage({ text: "Saved. Your profile is live.", error: false });
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  const field = (
    key: TextKey,
    label: string,
    options: { full?: boolean; area?: boolean; hint?: string } = {},
  ) => (
    <label className={`field ${options.full ? "full" : ""}`} key={key}>
      {label}
      {options.area ? (
        <textarea
          value={p[key]}
          onChange={(e) => update(key, e.target.value)}
          rows={key === "bio" ? 6 : 3}
        />
      ) : (
        <input
          value={p[key]}
          onChange={(e) => update(key, e.target.value)}
          type={
            key === "email"
              ? "email"
              : key === "website" || key === "headshot"
                ? "url"
                : "text"
          }
        />
      )}
      {options.hint && <small>{options.hint}</small>}
    </label>
  );

  return (
    <>
      <div className="studio-heading">
        <div>
          <div className="eyebrow accent">Card {p.id} / Your profile</div>
          <h1>
            Profile studio<span className="accent">.</span>
          </h1>
          <p>Make it yours. Changes go live as soon as you save.</p>
        </div>
        <a
          className="button"
          href={`/profile/${publishedSlug}`}
          target="_blank"
          rel="noreferrer"
        >
          View my profile <ArrowUpRight size={14} />
        </a>
      </div>
      <form
        className="studio-form editor-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <fieldset className="mode-picker">
          <legend>Page style</legend>
          <label className={!useCustom ? "selected" : ""}>
            <input
              type="radio"
              name="mode"
              checked={!useCustom}
              onChange={() => {
                setUseCustom(false);
                setDirty(true);
              }}
            />
            <LayoutTemplate size={18} />
            <span>
              <strong>Patch layout</strong>
              <small>Fill in your details; we handle the design.</small>
            </span>
          </label>
          <label className={useCustom ? "selected" : ""}>
            <input
              type="radio"
              name="mode"
              checked={useCustom}
              onChange={() => {
                setUseCustom(true);
                if (!customHtml.trim()) setCustomHtml(buildStarterHtml(p));
                setDirty(true);
              }}
            />
            <Code2 size={18} />
            <span>
              <strong>My own HTML &amp; JS</strong>
              <small>Write the whole page yourself.</small>
            </span>
          </label>
        </fieldset>

        <div className="form-heading">
          <h2>The essentials</h2>
        </div>
        <div className="fields">
          {field("name", "Full name")}
          {field("slug", "Profile address", {
            hint: `/profile/${p.slug || "your-name"} — your card keeps working if you change this.`,
          })}
        </div>

        {useCustom ? (
          <section className="form-section">
            <div className="code-heading">
              <h3>Your page</h3>
              <button
                type="button"
                className="button quiet"
                onClick={() => {
                  if (
                    !customHtml.trim() ||
                    window.confirm(
                      "Replace your HTML with the Patch starter page?",
                    )
                  ) {
                    setCustomHtml(buildStarterHtml(p));
                    setDirty(true);
                  }
                }}
              >
                Start from the Patch starter
              </button>
            </div>
            <label className="field full">
              HTML, CSS and JavaScript
              <textarea
                className="code-input"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                rows={24}
                value={customHtml}
                onChange={(e) => {
                  setCustomHtml(e.target.value);
                  setDirty(true);
                }}
              />
              <small>
                A complete HTML document. Your page runs in an isolated frame:
                scripts and external libraries work, but it can’t read Patch
                sign-ins or act on anyone’s account.
              </small>
            </label>
          </section>
        ) : (
          <>
            <div className="fields details-fields">
              {field("role", "One-line introduction", { full: true })}
              {field("location", "Location")}
              {field("cohort", "Patch programme / year")}
              {field("availability", "Availability")}
              {field("headshot", "Headshot image URL", {
                hint: "An HTTPS image link. Leave blank for the illustrated placeholder.",
              })}
              {field("email", "Email address")}
              {field("phone", "Phone (optional)")}
              {field("website", "Personal website", { full: true })}
            </div>
            <section className="form-section">
              <h3>Your story</h3>
              <div className="fields">
                {field("bio", "Bio", { full: true, area: true })}
                {field("currently", "Currently curious about", {
                  full: true,
                  area: true,
                })}
                <label className="field full">
                  Interests (comma-separated)
                  <input
                    value={interests}
                    onChange={(e) => {
                      setInterests(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label className="field">
                  Accent colour
                  <select
                    value={p.accent}
                    onChange={(e) =>
                      update("accent", e.target.value as Profile["accent"])
                    }
                  >
                    <option value="blue">Blueprint blue</option>
                    <option value="green">Field green</option>
                    <option value="ink">Pencil ink</option>
                  </select>
                </label>
              </div>
            </section>
            <section className="form-section">
              <h3>Links</h3>
              {p.links.map((link, i) => (
                <div className="repeat-field" key={i}>
                  <div className="fields">
                    <label className="field">
                      Link {i + 1} label
                      <input
                        value={link.label}
                        onChange={(e) =>
                          update(
                            "links",
                            p.links.map((x, j) =>
                              j === i ? { ...x, label: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      Link {i + 1} URL
                      <input
                        type="url"
                        value={link.url}
                        onChange={(e) =>
                          update(
                            "links",
                            p.links.map((x, j) =>
                              j === i ? { ...x, url: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className="remove-button"
                    onClick={() =>
                      update(
                        "links",
                        p.links.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2 size={13} />
                    Remove link {i + 1}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="button"
                disabled={p.links.length >= 12}
                onClick={() =>
                  update("links", [
                    ...p.links,
                    { label: "LinkedIn", url: "https://" },
                  ])
                }
              >
                <Plus size={14} />
                Add link
              </button>
            </section>
            <section className="form-section">
              <h3>Selected work</h3>
              {p.projects.map((project, i) => (
                <div className="repeat-field" key={i}>
                  <div className="fields">
                    {(["title", "category", "url", "description"] as const).map(
                      (key) => (
                        <label
                          className={`field ${key === "description" ? "full" : ""}`}
                          key={key}
                        >
                          Project {i + 1} {key === "url" ? "link" : key}
                          {key === "description" ? (
                            <textarea
                              value={project[key]}
                              onChange={(e) =>
                                update(
                                  "projects",
                                  p.projects.map((v, j) =>
                                    i === j
                                      ? { ...v, [key]: e.target.value }
                                      : v,
                                  ),
                                )
                              }
                            />
                          ) : (
                            <input
                              type={key === "url" ? "url" : "text"}
                              value={project[key]}
                              onChange={(e) =>
                                update(
                                  "projects",
                                  p.projects.map((v, j) =>
                                    i === j
                                      ? { ...v, [key]: e.target.value }
                                      : v,
                                  ),
                                )
                              }
                            />
                          )}
                        </label>
                      ),
                    )}
                  </div>
                  <button
                    type="button"
                    className="remove-button"
                    onClick={() =>
                      update(
                        "projects",
                        p.projects.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2 size={13} />
                    Remove project {i + 1}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="button"
                disabled={p.projects.length >= 12}
                onClick={() =>
                  update("projects", [
                    ...p.projects,
                    {
                      title: "Your next big thing",
                      description: "What did you make, and why?",
                      category: "Side project",
                      url: "",
                    },
                  ])
                }
              >
                <Plus size={14} />
                Add project
              </button>
            </section>
          </>
        )}

        <div className="form-actions save-bar">
          {message && (
            <div
              ref={feedback}
              className={`feedback ${message.error ? "error" : ""}`}
              role={message.error ? "alert" : "status"}
            >
              {message.text}
            </div>
          )}
          <button type="submit" className="button primary" disabled={busy}>
            <Save size={14} />
            {busy ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </button>
        </div>
      </form>
      <PasswordChange />
    </>
  );
}

function PasswordChange() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="studio-form password-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await sendJson("/studio/api/password", { current, next });
          setCurrent("");
          setNext("");
          setMessage({
            text: "Password changed. Other devices have been signed out.",
            error: false,
          });
        } catch (error) {
          setMessage({ text: (error as Error).message, error: true });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-heading">
        <h2>Password</h2>
      </div>
      {message && (
        <div
          className={`feedback ${message.error ? "error" : ""}`}
          role="status"
        >
          {message.text}
        </div>
      )}
      <div className="fields">
        <label className="field">
          Current password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label className="field">
          New password
          <input
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
      </div>
      <div className="form-actions">
        <button className="button" disabled={busy}>
          {busy ? "Changing…" : "Change password"}
        </button>
      </div>
    </form>
  );
}
