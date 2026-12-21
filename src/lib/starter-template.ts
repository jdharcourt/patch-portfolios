import type { Profile } from "./profiles";

function escape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A self-contained HTML page in the Patch style that owners can edit freely. */
export function buildStarterHtml(profile: Profile): string {
  const contacts = [
    profile.email &&
      `<a href="mailto:${escape(profile.email)}">${escape(profile.email)}</a>`,
    profile.website &&
      `<a href="${escape(profile.website)}" target="_blank" rel="noopener">Website</a>`,
    ...profile.links.map(
      (link) =>
        `<a href="${escape(link.url)}" target="_blank" rel="noopener">${escape(link.label)}</a>`,
    ),
  ].filter(Boolean);
  const bio = profile.bio
    .split("\n")
    .filter(Boolean)
    .map((line) => `      <p>${escape(line)}</p>`)
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(profile.name)}</title>
  <style>
    :root { --blueprint: #4a7fbf; --yellow: #ffb100; --paper: #f7f7f2; --ink: #22252b; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--paper); color: var(--ink);
      font: 16px/1.7 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; }
    header { padding: 96px 8vw 104px; color: white; background-color: var(--blueprint);
      background-image: linear-gradient(to right, #ffffff40 1px, transparent 1px),
        linear-gradient(to bottom, #ffffff40 1px, transparent 1px);
      background-size: 80px 80px; }
    .label { font: 700 11px/1.6 "Courier New", monospace; letter-spacing: .12em; text-transform: uppercase; }
    h1 { font: normal clamp(44px, 7vw, 80px)/1.1 Georgia, serif; letter-spacing: -2px; margin: 20px 0 16px; }
    h1 span { color: var(--yellow); }
    .role { font-size: 21px; max-width: 520px; margin: 0; }
    main { max-width: 760px; padding: 56px 8vw 80px; }
    h2 { font: normal 32px/1.25 Georgia, serif; margin: 16px 0 20px; }
    main p { color: #5a6372; }
    .contacts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
    .contacts a { padding: 11px 16px; border-radius: 4px; background: var(--yellow); color: var(--ink);
      text-decoration: none; box-shadow: inset 0 -2px 0 #bd8100; }
    footer { padding: 24px 8vw; background: #273f5b; color: #dde6f0; font: italic 16px Georgia, serif; }
  </style>
</head>
<body>
  <header>
    <div class="label">+ The Patch community${profile.cohort ? ` / ${escape(profile.cohort)}` : ""}</div>
    <h1>${escape(profile.name)}<span>.</span></h1>
    <p class="role">${escape(profile.role || "Builder, curious mind & work in progress.")}</p>
  </header>
  <main>
    <div class="label">01 / A little about me</div>
    <h2>Good things start with a little curiosity.</h2>
${bio || "      <p>Tell your story here.</p>"}
    <div class="contacts">
      ${contacts.join("\n      ") || '<a href="mailto:you@example.com">Say hello</a>'}
    </div>
  </main>
  <footer>Good people. Great possibilities. &middot; <span id="year"></span></footer>
  <script>
    // Your JavaScript runs here, isolated from Patch sign-in sessions.
    document.getElementById("year").textContent = new Date().getFullYear();
  </script>
</body>
</html>
`;
}
