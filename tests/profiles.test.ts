import assert from "node:assert/strict";
import test from "node:test";
import {
  blankProfile,
  buildVCard,
  sampleProfile,
  validateProfile,
} from "../src/lib/profiles";
import { buildStarterHtml } from "../src/lib/starter-template";

test("the example profile is valid placeholder content", () => {
  assert.equal(sampleProfile.name, "Alex Morgan");
  assert.equal(sampleProfile.slug, "alex-morgan");
  assert.equal(sampleProfile.id, "000001");
  assert.equal(sampleProfile.headshot, "");
});

test("a new card profile starts blank with the chosen name and address", () => {
  const profile = blankProfile("000042", " Ada-Lovelace ", "Ada Lovelace");
  assert.equal(profile.slug, "ada-lovelace");
  assert.equal(profile.name, "Ada Lovelace");
  assert.deepEqual(profile.links, []);
  assert.throws(() => blankProfile("000042", "studio", "Ada"), /reserved/);
  assert.throws(() => blankProfile("000042", "ada", ""), /required/);
});

test("IDs are immutable and each read returns independent data", () => {
  const profile = validateProfile(sampleProfile);
  assert.equal(Reflect.set(profile, "id", "000099"), false);
  profile.interests.push("Changed");
  assert.ok(!sampleProfile.interests.includes("Changed"));
});

test("validation rejects malformed records and unsafe URLs", () => {
  for (const input of [null, [], "profile"])
    assert.throws(() => validateProfile(input), /object/);
  for (const [field, value, message] of [
    ["id", 1, /string/],
    ["id", "123", /six to nine digits/],
    ["slug", "Hello World", /slug/],
    ["slug", "studio", /reserved/],
    ["slug", "a--b", /slug/],
    ["name", "", /required/],
    ["bio", "x".repeat(2001), /2000/],
    ["email", "invalid", /email/],
    ["website", "javascript:alert(1)", /http/],
    ["website", "//example.com", /http/],
    ["headshot", "data:image/png;base64,abc", /http/],
    ["website", "https://user:password@example.com", /credentials/],
    ["accent", "red", /accent/],
    ["interests", Array(21).fill("x"), /20/],
    ["links", [{ label: "Unsafe", url: "file:///tmp/test" }], /http/],
    [
      "projects",
      [
        {
          title: "Example",
          description: "",
          category: "",
          url: "ftp://example.com",
        },
      ],
      /http/,
    ],
  ] as const)
    assert.throws(
      () => validateProfile({ ...sampleProfile, [field]: value }),
      message,
    );
});

test("optional URLs may be blank; valid http(s) URLs and email accepted", () => {
  assert.equal(
    validateProfile({ ...sampleProfile, website: "", email: "" }).website,
    "",
  );
  assert.equal(
    validateProfile({ ...sampleProfile, website: "http://example.com" })
      .website,
    "http://example.com",
  );
});

test("the custom page starter escapes profile text", () => {
  const html = buildStarterHtml({
    ...sampleProfile,
    name: '<script>alert("x")</script>',
    links: [{ label: "Site", url: 'https://example.com/"><img src=x>' }],
  });
  assert.ok(html.startsWith("<!doctype html>"));
  assert.ok(!html.includes('<script>alert("x")'));
  assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)"));
  assert.ok(!html.includes('"><img src=x>'));
});

test("vCard escapes text, prevents line injection, and folds Unicode at 75 bytes", () => {
  const card = buildVCard({
    ...sampleProfile,
    name: "Alex; Morgan, Jr.",
    phone: "+353 123456",
    bio: "Hello\\world\nNOTE:injected " + "🌱".repeat(100),
  });
  assert.ok(
    card.startsWith(
      "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Alex\\; Morgan\\, Jr.\r\n",
    ),
  );
  assert.ok(card.includes("EMAIL;TYPE=INTERNET:alex@example.com\r\n"));
  assert.ok(card.includes("TEL:+353 123456\r\n"));
  assert.ok(card.includes("Hello\\\\world\\nNOTE:injected"));
  assert.ok(card.endsWith("END:VCARD\r\n"));
  for (const line of card.split("\r\n"))
    assert.ok(Buffer.byteLength(line) <= 75);
  assert.ok(!card.includes("�"));
  const empty = buildVCard({
    ...sampleProfile,
    email: "",
    phone: "",
    website: "",
  });
  assert.ok(
    !empty.includes("EMAIL:") &&
      !empty.includes("TEL:") &&
      !empty.includes("URL:"),
  );
});

test("link destinations are required while website and project URLs remain optional", () => {
  for (const url of ["", "   "]) {
    assert.throws(
      () =>
        validateProfile({
          ...sampleProfile,
          links: [{ label: "GitHub", url }],
        }),
      /links\[0\]\.url is required/,
    );
  }
  const profile = validateProfile({
    ...sampleProfile,
    website: "",
    projects: [{ title: "Draft", description: "", category: "", url: "" }],
  });
  assert.equal(profile.website, "");
  assert.equal(profile.projects[0].url, "");
});
