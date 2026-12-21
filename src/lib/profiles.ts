import profileData from "../../data/profiles.json";

export type Profile = {
  readonly id: string;
  slug: string;
  name: string;
  role: string;
  location: string;
  cohort: string;
  bio: string;
  email: string;
  phone: string;
  website: string;
  headshot: string;
  availability: string;
  currently: string;
  interests: string[];
  links: { label: string; url: string }[];
  projects: {
    title: string;
    description: string;
    category: string;
    url: string;
  }[];
  accent: "blue" | "green" | "ink";
};

const reservedSlugs = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "dashboard",
  "edit",
  "export",
  "favicon",
  "join",
  "login",
  "logout",
  "new",
  "nfc",
  "profile",
  "profiles",
  "settings",
  "signup",
  "studio",
  "support",
  "www",
  "_next",
  "robots",
  "sitemap",
]);

function record(input: unknown, field: string): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error(`${field} must be an object.`);
  }
  return input as Record<string, unknown>;
}

function string(
  input: unknown,
  field: string,
  max: number,
  required = false,
): string {
  if (typeof input !== "string") throw new Error(`${field} must be a string.`);
  const value = input.trim();
  if (required && !value) throw new Error(`${field} is required.`);
  if (value.length > max)
    throw new Error(`${field} must be at most ${max} characters.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new Error(`${field} contains unsupported control characters.`);
  }
  return value;
}

function url(input: unknown, field: string, required = false): string {
  const value = string(input, field, 2048, required);
  if (!value) return "";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${field} must be a valid http(s) URL or blank.`);
  }
  if (
    !/^https?:$/.test(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    /\s/.test(value)
  ) {
    throw new Error(
      `${field} must be a safe http(s) URL without credentials or whitespace.`,
    );
  }
  return value;
}

function list(input: unknown, field: string, max: number): unknown[] {
  if (!Array.isArray(input)) throw new Error(`${field} must be an array.`);
  if (input.length > max)
    throw new Error(`${field} must have at most ${max} entries.`);
  return input;
}

export function validateProfile(input: unknown): Profile {
  const data = record(input, "Profile");
  const id = string(data.id, "id", 6, true);
  if (!/^\d{6}$/.test(id))
    throw new Error("id must be exactly six digits, stored as a string.");
  const slug = string(data.slug, "slug", 64, true);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || reservedSlugs.has(slug)) {
    throw new Error(
      "slug must use lowercase letters, numbers and single hyphens, and cannot be a reserved name.",
    );
  }
  const email = string(data.email, "email", 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error("email must be a valid email address or blank.");
  const accent = data.accent;
  if (accent !== "blue" && accent !== "green" && accent !== "ink")
    throw new Error("accent must be blue, green or ink.");
  const profile: Profile = {
    id,
    slug,
    name: string(data.name, "name", 100, true),
    role: string(data.role, "role", 160),
    location: string(data.location, "location", 120),
    cohort: string(data.cohort, "cohort", 80),
    bio: string(data.bio, "bio", 2000),
    email,
    phone: string(data.phone, "phone", 50),
    website: url(data.website, "website"),
    headshot: url(data.headshot, "headshot"),
    availability: string(data.availability, "availability", 160),
    currently: string(data.currently, "currently", 500),
    interests: list(data.interests, "interests", 20).map((item, i) =>
      string(item, `interests[${i}]`, 60, true),
    ),
    links: list(data.links, "links", 12).map((item, i) => {
      const link = record(item, `links[${i}]`);
      return {
        label: string(link.label, `links[${i}].label`, 80, true),
        url: url(link.url, `links[${i}].url`, true),
      };
    }),
    projects: list(data.projects, "projects", 12).map((item, i) => {
      const project = record(item, `projects[${i}]`);
      return {
        title: string(project.title, `projects[${i}].title`, 120, true),
        description: string(
          project.description,
          `projects[${i}].description`,
          1000,
        ),
        category: string(project.category, `projects[${i}].category`, 80),
        url: url(project.url, `projects[${i}].url`),
      };
    }),
    accent,
  };
  Object.defineProperty(profile, "id", {
    writable: false,
    configurable: false,
  });
  return profile;
}

function validateProfiles(input: unknown[]): Profile[] {
  const ids = new Set<string>();
  const slugs = new Set<string>();
  return input.map((item) => {
    const profile = validateProfile(item);
    if (ids.has(profile.id))
      throw new Error(`Duplicate profile id: ${profile.id}`);
    if (slugs.has(profile.slug))
      throw new Error(`Duplicate profile slug: ${profile.slug}`);
    ids.add(profile.id);
    slugs.add(profile.slug);
    return profile;
  });
}

export const sampleProfile: Profile = validateProfile(profileData[0]);

// Shown at /example. Looked up by slug so a real profile is never labelled as the example.
export const EXAMPLE_PROFILE_SLUG = "alex-morgan";

export function getProfiles(): Profile[] {
  return validateProfiles(profileData);
}

export function getProfile(slug: string): Profile | undefined {
  return getProfiles().find((profile) => profile.slug === slug);
}

export function getProfileByCardId(id: string): Profile | undefined {
  return getProfiles().find((profile) => profile.id === id);
}

function safeOrigin(origin: string): string {
  const parsed = new URL(url(origin, "origin"));
  if (parsed.pathname !== "/" || parsed.search || parsed.hash)
    throw new Error(
      "origin must contain only a scheme and host, without a path, query or fragment.",
    );
  return parsed.origin;
}

export function profileUrl(profile: Profile, origin: string): string {
  return `${safeOrigin(origin)}/profile/${validateProfile(profile).slug}`;
}

function csvCell(value: string): string {
  // Keep spreadsheet formulas inert; card IDs remain literal six-digit text in the CSV.
  const safe = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildNfcCsv(profiles: Profile[], origin: string): string {
  const base = safeOrigin(origin);
  const rows = validateProfiles(profiles).sort(
    (a, b) => Number(a.id) - Number(b.id),
  );
  return (
    [
      "card_id,name,url",
      ...rows.map((profile) =>
        [profile.id, profile.name, `${base}/nfc/${profile.id}`]
          .map(csvCell)
          .join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}

function vcardText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldVcard(line: string): string {
  const lines: string[] = [];
  let part = "";
  let bytes = 0;
  for (const char of line) {
    const size = new TextEncoder().encode(char).length;
    if (bytes + size > 75) {
      lines.push(part);
      part = " ";
      bytes = 1;
    }
    part += char;
    bytes += size;
  }
  lines.push(part);
  return lines.join("\r\n");
}

export function buildVCard(input: Profile): string {
  const profile = validateProfile(input);
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${vcardText(profile.name)}`,
    `N:;${vcardText(profile.name)};;;`,
  ];
  if (profile.role) lines.push(`TITLE:${vcardText(profile.role)}`);
  if (profile.email)
    lines.push(`EMAIL;TYPE=INTERNET:${vcardText(profile.email)}`);
  if (profile.phone) lines.push(`TEL:${vcardText(profile.phone)}`);
  if (profile.website) lines.push(`URL:${vcardText(profile.website)}`);
  if (profile.bio) lines.push(`NOTE:${vcardText(profile.bio)}`);
  lines.push("END:VCARD");
  return lines.map(foldVcard).join("\r\n") + "\r\n";
}
