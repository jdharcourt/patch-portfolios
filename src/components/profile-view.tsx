"use client";
import { useState } from "react";
import {
  ArrowUpRight,
  ArrowDownToLine,
  Share2,
  MapPin,
  Mail,
  Plus,
  Check,
} from "lucide-react";
import { buildVCard, type Profile } from "@/lib/profiles";
export function download(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Portrait({
  profile,
  small = false,
}: {
  profile: Profile;
  small?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`portrait ${small ? "small" : ""}`}>
      <div className="tape" />
      <div className="portrait-image">
        {profile.headshot && !failed ? (
          <img
            src={profile.headshot}
            onError={() => setFailed(true)}
            alt={`Portrait of ${profile.name}`}
          />
        ) : (
          <svg
            viewBox="0 0 240 240"
            role="img"
            aria-label="Placeholder headshot"
          >
            <circle cx="120" cy="91" r="43" />
            <path d="M36 240v-35a84 84 0 0 1 168 0v35" />
            <path
              className="portrait-cross"
              d="M20 20h15M27.5 12.5v15M205 220h15M212.5 212.5v15"
            />
          </svg>
        )}
        <span className="image-note">
          {profile.headshot && !failed ? "PATCH PEOPLE" : "YOUR PHOTO HERE"}
        </span>
      </div>
      <div className="portrait-caption">
        FIG. {Number(profile.id).toString().padStart(3, "0")} — A WORK IN
        PROGRESS
      </div>
    </div>
  );
}
export default function ProfileView({
  profile: p,
  preview = false,
}: {
  profile: Profile;
  preview?: boolean;
}) {
  const [shared, setShared] = useState("");
  async function share() {
    try {
      const url = new URL(`/profile/${p.slug}`, window.location.origin).href;
      await navigator.clipboard.writeText(url);
      setShared("Profile link copied");
    } catch {
      setShared("Copy the profile address from your browser.");
    }
    setTimeout(() => setShared(""), 4000);
  }
  return (
    <div className={`profile theme-${p.accent}`}>
      <section className="hero">
        <div className="blueprint-annotations" aria-hidden="true">
          <img
            className="sketch rocket-sketch"
            src="/profile-assets/brand/rocket.webp"
            alt=""
          />
          <img
            className="sketch graph-sketch"
            src="/profile-assets/brand/graph.webp"
            alt=""
          />
          <span className="blueprint-cross top-left">+</span>
          <span className="blueprint-cross top-right">+</span>
          <span className="blueprint-reference">
            PATCH PEOPLE / DRAWING NO. {p.id}
          </span>
          <span className="blueprint-scale">
            SCALE 1:1 — ALWAYS IN PROGRESS
          </span>
        </div>
        <div className="portrait-wrap">
          <div className="photo-annotation eyebrow">
            FIG. {Number(p.id)} — MEET THE BUILDER
          </div>
          <Portrait key={p.headshot} profile={p} />
          <span className="hand-note">
            the next chapter starts here{" "}
            <svg viewBox="0 0 65 32" width="60">
              <path
                d="M3 5Q39 38 59 4m-15 3 16-4-2 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          </span>
        </div>
        <div className="identity">
          <div className="eyebrow accent">
            <span className="tiny-star">+</span> The Patch community{" "}
            <span className="label-slash">/</span> {p.cohort}
          </div>
          <h1>
            {p.name}
            <span className="accent">.</span>
          </h1>
          <p className="role">{p.role}</p>
          <div className="meta">
            {p.location && (
              <span>
                <MapPin size={14} />
                {p.location}
              </span>
            )}
            {p.availability && (
              <span>
                <i className="status-dot" />
                {p.availability}
              </span>
            )}
          </div>
          <div className="actions">
            {p.email && (
              <a className="button primary" href={`mailto:${p.email}`}>
                Say hello <ArrowUpRight size={16} />
              </a>
            )}
            <button
              className="button"
              onClick={() =>
                download(
                  buildVCard(p),
                  `${p.slug}.vcf`,
                  "text/vcard;charset=utf-8",
                )
              }
            >
              <ArrowDownToLine size={15} />
              Save contact
            </button>
            {!preview && (
              <button className="button quiet" onClick={share}>
                {shared ? <Check size={15} /> : <Share2 size={15} />}Share
                profile
              </button>
            )}
          </div>
          <div className="share-status" role="status">
            {shared}
          </div>
        </div>
      </section>
      <nav className="profile-index" aria-label="On this profile">
        <a href="#about">
          <span>01</span> About me
        </a>
        {p.projects.length > 0 && (
          <a href="#work">
            <span>02</span> Selected work
          </a>
        )}
        <a href="#contact">
          <span>03</span> Get in touch
        </a>
        <span className="index-note">
          A LITTLE INTRODUCTION. A LOT OF POSSIBILITY.
        </span>
      </nav>
      <div className="profile-columns">
        <aside className="sidebar">
          <section id="contact">
            <h2 className="eyebrow">03 / Get in touch</h2>
            <div className="contact-links">
              {p.email && (
                <a href={`mailto:${p.email}`}>
                  <Mail size={16} />
                  <span>{p.email}</span>
                  <ArrowUpRight size={15} />
                </a>
              )}
              {p.phone && (
                <a href={`tel:${p.phone}`}>
                  <span>{p.phone}</span>
                  <ArrowUpRight size={15} />
                </a>
              )}
              {p.website && (
                <a href={p.website} target="_blank" rel="noreferrer">
                  <span>Personal website</span>
                  <ArrowUpRight size={15} />
                </a>
              )}
              {p.links.map((l, i) => (
                <a key={i} href={l.url} target="_blank" rel="noreferrer">
                  <span>{l.label}</span>
                  <ArrowUpRight size={15} />
                </a>
              ))}
            </div>
          </section>
          {p.currently && (
            <section className="margin-note">
              <div className="eyebrow">In the margins</div>
              <h3>Currently curious about…</h3>
              <p>{p.currently}</p>
              <span className="note-spark" aria-hidden="true">
                ✳
              </span>
            </section>
          )}
          <div className="member-stamp">
            <span className="stamp-symbol">↗</span>
            <div className="eyebrow">
              Made of curiosity.
              <br />
              <span>Part of Patch.</span>
            </div>
          </div>
        </aside>
        <div className="main-details">
          <section className="about" id="about">
            <h2 className="eyebrow">01 / A little about me</h2>
            <h3>
              Good things start with
              <br className="desktop-break" /> a little curiosity.
            </h3>
            <div className="bio">
              {p.bio
                .split("\n")
                .filter(Boolean)
                .map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
            </div>
            {p.interests.length > 0 && (
              <div className="interests">
                {p.interests.map((x, i) => (
                  <span key={i}>{x}</span>
                ))}
              </div>
            )}
          </section>
          {p.projects.length > 0 && (
            <section className="projects" id="work">
              <div className="section-heading">
                <h2>A few things I’ve made</h2>
                <span className="eyebrow">02 / Selected work</span>
              </div>
              <div className="project-grid">
                {p.projects.map((project, i) => (
                  <article className="project" key={i}>
                    <div
                      className={`project-art art-${i % 2}`}
                      aria-hidden="true"
                    >
                      <Plus className="corner-plus" size={12} />
                      {i % 2 === 0 ? (
                        <svg viewBox="0 0 100 100">
                          <path d="M25 75 75 25M25 25h50v50M15 85h70V15" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 100 100">
                          <circle cx="50" cy="50" r="28" />
                          <ellipse
                            cx="50"
                            cy="50"
                            rx="12"
                            ry="40"
                            transform="rotate(45 50 50)"
                          />
                        </svg>
                      )}
                      <span>EXPERIMENT 0{i + 1}</span>
                    </div>
                    <div className="project-copy">
                      <span className="eyebrow">{project.category}</span>
                      <h3>
                        {project.url ? (
                          <a
                            href={project.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {project.title}
                            <ArrowUpRight size={20} />
                          </a>
                        ) : (
                          project.title
                        )}
                      </h3>
                      <p>{project.description}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      <footer className="profile-footer">
        <div className="footer-brand">
          <img
            src="/profile-assets/brand/patch-logo.webp"
            alt="Patch"
            width="102"
            height="32"
          />
          <p>Good people. Great possibilities.</p>
        </div>
        <a href="https://www.joinpatch.org/" className="eyebrow">
          Part of Patch <ArrowUpRight size={14} />
        </a>
        <span className="eyebrow folio">Profile {p.id}</span>
      </footer>
    </div>
  );
}
