import exampleData from "../../data/example-profile.json";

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
  "about",
  "account",
  "accounts",
  "content",
  "example",
  "help",
  "home",
  "official",
  "password",
  "patch",
  "reset",
  "security",
  "staff",
  "team",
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
  const id = string(data.id, "id", 9, true);
  if (!/^\d{6,9}$/.test(id))
    throw new Error(
      "id must be a card number of six to nine digits, stored as a string.",
    );
  const slug = string(data.slug, "slug", 64, true);
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
    /^\d+$/.test(slug) ||
    reservedSlugs.has(slug)
  ) {
    throw new Error(
      "slug must use lowercase letters, numbers and single hyphens, cannot be only numbers, and cannot be a reserved name.",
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

/** The fictional profile shown at /example. It is never stored in the database. */
export const sampleProfile: Profile = validateProfile(exampleData);

/** A new, mostly empty profile created when someone sets up their card. */
export function blankProfile(id: string, slug: string, name: string): Profile {
  return validateProfile({
    id,
    slug: typeof slug === "string" ? slug.trim().toLowerCase() : slug,
    name,
    role: "",
    location: "",
    cohort: "",
    bio: "",
    email: "",
    phone: "",
    website: "",
    headshot: "",
    availability: "",
    currently: "",
    interests: [],
    links: [],
    projects: [],
    accent: "blue",
  });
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
