"use client";
import { useEffect, useState, useRef } from "react";
import {
  Download,
  Plus,
  Trash2,
  ArrowUpRight,
  Save,
  Upload,
} from "lucide-react";
import ProfileView, { download } from "./profile-view";
import { validateProfile, buildNfcCsv, type Profile } from "@/lib/profiles";
const DRAFT_KEY = "patch-profile-drafts-v1";
export default function Studio({ initial }: { initial: Profile[] }) {
  const [profiles, setProfiles] = useState(initial),
    [selected, setSelected] = useState(0),
    [tab, setTab] = useState("edit"),
    [message, setMessage] = useState(""),
    [error, setError] = useState(false),
    [origin, setOrigin] = useState("https://joinpatch.org");
  const importer = useRef<HTMLInputElement>(null);
  const p = profiles[selected];
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [message]);
  function notify(text: string, isError = false) {
    setMessage(text);
    setError(isError);
  }
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!Array.isArray(parsed) || !parsed.length)
          throw Error("Invalid saved profiles");
        const data = parsed.map(validateProfile);
        assertUnique(data);
        setProfiles(data);
        setMessage("Local drafts restored. Published profiles are unchanged.");
      }
    } catch {
      setMessage(
        "Saved drafts could not be loaded. The published examples are shown.",
      );
      setError(true);
    }
  }, []);
  function update<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfiles((old) =>
      old.map((v, i) => (i === selected ? { ...v, [key]: value } : v)),
    );
    setMessage("");
  }
  function assertUnique(items: Profile[]) {
    if (new Set(items.map((v) => v.slug)).size !== items.length)
      throw Error("Each profile needs a unique URL name.");
    if (new Set(items.map((v) => v.id)).size !== items.length)
      throw Error("Each profile needs a unique card ID.");
    for (const published of initial) {
      const existing = items.find((v) => v.id === published.id);
      if (!existing)
        throw Error(
          `Keep published card ${published.id} in the export; never recycle a flashed card ID.`,
        );
    }
  }
  function validated() {
    const items = profiles.map((profile) =>
      validateProfile({
        ...profile,
        interests: profile.interests.map((x) => x.trim()).filter(Boolean),
      }),
    );
    assertUnique(items);
    return items;
  }
  function save() {
    try {
      const items = validated();
      localStorage.setItem(DRAFT_KEY, JSON.stringify(items));
      setProfiles(items);
      notify(
        "Draft saved on this browser. Export profiles to publish your changes.",
      );
    } catch (e) {
      notify(
        e instanceof Error ? e.message : "Could not save this draft.",
        true,
      );
    }
  }
  function exportProfiles() {
    try {
      const items = validated();
      download(
        JSON.stringify(items, null, 2) + "\n",
        "profiles.json",
        "application/json",
      );
      notify(
        "Profiles exported. Replace data/profiles.json in the repository and deploy to publish.",
      );
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  function add() {
    const id = String(
      Math.max(
        ...profiles.map((x) => Number(x.id)),
        ...initial.map((x) => Number(x.id)),
      ) + 1,
    ).padStart(6, "0");
    if (id.length > 6) {
      notify("All six-digit card IDs have been allocated.", true);
      return;
    }
    let slug = `new-builder-${id}`;
    while (profiles.some((x) => x.slug === slug)) slug += "-new";
    setProfiles([
      ...profiles,
      {
        ...initial[0],
        id,
        slug,
        name: "Your name",
        role: "A little introduction to what you do.",
        bio: "Tell your story. What are you building, exploring, or excited about?",
        email: "",
        phone: "",
        website: "",
        headshot: "",
        location: "",
        cohort: "Patch community",
        availability: "Open to collaborate",
        currently: "",
        interests: [],
        links: [],
        projects: [],
      },
    ]);
    setSelected(profiles.length);
    setTab("edit");
    notify(
      "New local profile added. Its card ID stays fixed when you rename the profile.",
    );
  }
  async function importFile(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 1_000_000)
        throw Error("Choose a JSON file smaller than 1 MB.");
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed) || !parsed.length || parsed.length > 1000)
        throw Error("Import an array of 1–1,000 profiles.");
      const items = parsed.map(validateProfile);
      assertUnique(items);
      setProfiles(items);
      setSelected(0);
      notify(
        "Imported into the editor only. Save drafts to keep them on this browser.",
      );
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      if (importer.current) importer.current.value = "";
    }
  }
  function switchTab(next: string) {
    if (next === "preview") {
      try {
        setProfiles(validated());
      } catch (e) {
        notify((e as Error).message, true);
        return;
      }
    }
    setTab(next);
    setMessage("");
  }
  function exportNfc() {
    try {
      const items = validated();
      const csv = buildNfcCsv(items, origin);
      download(csv, "patch-nfc-batch.csv", "text/csv;charset=utf-8");
      notify(
        "NFC batch exported in card ID order. Only published profiles will resolve on the live domain.",
      );
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  const field = (
    key:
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
      | "currently",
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
          <div className="eyebrow accent">
            Your little corner of the internet
          </div>
          <h1>
            Profile studio<span className="accent">.</span>
          </h1>
          <p>Make it yours. Keep your card. Let your story grow.</p>
        </div>
        <button className="button" onClick={exportProfiles}>
          <Download size={14} />
          Export profiles
        </button>
      </div>
      <div className="studio-tabs" role="tablist" aria-label="Studio views">
        {[
          ["edit", "Edit profile"],
          ["preview", "Preview profile"],
          ["nfc", "NFC card batch"],
        ].map(([id, label]) => (
          <button
            key={id}
            id={`tab-${id}`}
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => switchTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {message && (
        <div
          ref={feedback}
          className={`feedback ${error ? "error" : ""}`}
          role={error ? "alert" : "status"}
        >
          {message}
        </div>
      )}
      {tab === "edit" && (
        <div
          className="studio-layout"
          role="tabpanel"
          id="panel-edit"
          aria-labelledby="tab-edit"
        >
          <aside>
            <div className="profile-list">
              {profiles.map((x, i) => (
                <button
                  key={x.id}
                  aria-pressed={i === selected}
                  onClick={() => {
                    setSelected(i);
                    setMessage("");
                  }}
                >
                  <span className="initials">{x.name.slice(0, 1)}</span>
                  <span>
                    <strong>{x.name || "Unnamed profile"}</strong>
                    <small>CARD {x.id}</small>
                  </span>
                </button>
              ))}
              <button onClick={add}>
                <Plus size={16} />
                New profile
              </button>
            </div>
            <p className="local-note">
              A local workspace, not a live admin.
              <br />
              Changes stay in this browser until you export and deploy them.
              Only publish contact details with the person’s consent.
            </p>
            <button
              className="button quiet"
              onClick={() => importer.current?.click()}
            >
              <Upload size={14} />
              Import profiles
            </button>
            <input
              ref={importer}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => importFile(e.target.files?.[0])}
            />
          </aside>
          <form
            className="studio-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="form-heading">
              <h2>The essentials</h2>
              <span className="eyebrow">Local draft / not published</span>
            </div>
            <div className="fields">
              {field("name", "Full name")}
              {field("slug", "Profile URL name", {
                hint: `/profile/${p.slug || "your-name"}`,
              })}
              {field("role", "One-line introduction", { full: true })}
              {field("location", "Location")}
              {field("cohort", "Patch programme / year")}
              {field("availability", "Availability")}
              <label className="field">
                Permanent card ID
                <input value={p.id} readOnly />
                <small>Never changes when your profile URL changes.</small>
              </label>
              {field("headshot", "Headshot image URL", {
                full: true,
                hint: "Use an HTTPS image URL. Leave blank for the illustrated placeholder.",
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
                    value={p.interests.join(",")}
                    onChange={(e) =>
                      update("interests", e.target.value.split(","))
                    }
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
              {p.links.map((l, i) => (
                <div className="repeat-field" key={i}>
                  <div className="fields">
                    <label className="field">
                      Link {i + 1} label
                      <input
                        value={l.label}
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
                        value={l.url}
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
                    { label: "New link", url: "https://example.com" },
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
                          Project {i + 1} {key}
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
            <div className="form-actions">
              <button type="submit" className="button primary">
                <Save size={14} />
                Save local draft
              </button>
              <button
                type="button"
                className="button"
                onClick={() => switchTab("preview")}
              >
                Preview profile
                <ArrowUpRight size={14} />
              </button>
            </div>
          </form>
        </div>
      )}
      {tab === "preview" && (
        <div role="tabpanel" id="panel-preview" aria-labelledby="tab-preview">
          <div className="preview-banner">
            <span>
              Preview of your local draft. This does not change the published
              page.
            </span>
            <button onClick={() => switchTab("edit")}>Back to editing</button>
          </div>
          <ProfileView profile={validateProfile(p)} preview />
        </div>
      )}
      {tab === "nfc" && (
        <section
          className="nfc-panel"
          role="tabpanel"
          id="panel-nfc"
          aria-labelledby="tab-nfc"
        >
          <div className="nfc-intro">
            <div>
              <div className="eyebrow accent">One tap. A whole person.</div>
              <h2 style={{ marginTop: 12 }}>
                New stories.
                <br />
                Same little card.
              </h2>
              <p>
                Write a permanent, sequential URL to each NFC card. The card
                points to a person’s ID, not their name — so their profile can
                evolve without reflashing.
              </p>
            </div>
            <div className="nfc-origin">
              <label htmlFor="origin">Public site origin</label>
              <input
                id="origin"
                type="url"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
              />
              <small>
                Use your deployed domain, e.g. https://joinpatch.org or
                https://profiles.joinpatch.org. Deploy and test before
                programming cards.
              </small>
              <button className="button primary" onClick={exportNfc}>
                <Download size={14} />
                Export ordered CSV
              </button>
            </div>
          </div>
          <div className="table-scroll">
            <table className="batch-table">
              <thead>
                <tr>
                  <th>Card ID</th>
                  <th>Person</th>
                  <th>URL to write</th>
                  <th>Test route</th>
                </tr>
              </thead>
              <tbody>
                {[...profiles]
                  .sort((a, b) => Number(a.id) - Number(b.id))
                  .map((x) => (
                    <tr key={x.id}>
                      <td>{x.id}</td>
                      <td>{x.name}</td>
                      <td>
                        {origin.replace(/\/$/, "")}/nfc/{x.id}
                      </td>
                      <td>
                        {initial.some((v) => v.id === x.id) ? (
                          <a
                            href={`/nfc/${x.id}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Published page ↗
                          </a>
                        ) : (
                          <span>Not published</span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="batch-steps">
            <p>
              <strong>01 / Export</strong>One row per person, ordered by
              permanent card ID. Keep assigned IDs forever; never recycle a card
              ID.
            </p>
            <p>
              <strong>02 / Write</strong>Use your NFC writer’s sequential or CSV
              mode. Write each URL as an NDEF URI record, not a plain text
              record.
            </p>
            <p>
              <strong>03 / Tap to check</strong>Test each card with a phone
              before handing it over. This page prepares the batch; it does not
              flash hardware.
            </p>
          </div>
        </section>
      )}
    </>
  );
}
