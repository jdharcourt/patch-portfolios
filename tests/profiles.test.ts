import assert from "node:assert/strict";
import test from "node:test";
import {
  buildNfcCsv,
  buildVCard,
  EXAMPLE_PROFILE_SLUG,
  getProfile,
  getProfileByCardId,
  getProfiles,
  profileUrl,
  sampleProfile,
  validateProfile,
} from "../src/lib/profiles";

test("fixtures validate and lookups preserve zero-padded stable IDs", () => {
  assert.equal(getProfiles().length, 2);
  assert.equal(sampleProfile.name, "Alex Morgan");
  assert.equal(getProfile(EXAMPLE_PROFILE_SLUG)?.name, "Alex Morgan");
  assert.equal(getProfile("alex-morgan")?.id, "000001");
  assert.equal(getProfileByCardId("000002")?.slug, "sam-taylor");
  assert.equal(getProfileByCardId("2"), undefined);
  assert.equal(getProfile("missing"), undefined);
  assert.equal(sampleProfile.headshot, "");
  assert.equal(new Set(getProfiles().map((p) => p.id)).size, 2);
  assert.equal(new Set(getProfiles().map((p) => p.slug)).size, 2);
});

test("IDs are immutable and each read returns independent data", () => {
  const profile = validateProfile(sampleProfile);
  assert.equal(Reflect.set(profile, "id", "000099"), false);
  profile.interests.push("Changed");
  assert.ok(!getProfiles()[0].interests.includes("Changed"));
});

test("validation rejects malformed records and unsafe URLs", () => {
  for (const input of [null, [], "profile"])
    assert.throws(() => validateProfile(input), /object/);
  for (const [field, value, message] of [
    ["id", 1, /string/],
    ["id", "123", /six digits/],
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
  assert.equal(
    profileUrl(sampleProfile, "https://joinpatch.org/"),
    "https://joinpatch.org/profile/alex-morgan",
  );
  for (const origin of [
    "javascript:alert(1)",
    "https://example.com/path",
    "https://example.com?query=1",
    "https://example.com/#hash",
  ]) {
    assert.throws(() => profileUrl(sampleProfile, origin));
  }
});

test("NFC CSV sorts existing IDs without renumbering, escapes CSV, and rejects duplicates", () => {
  const profiles = getProfiles().reverse();
  profiles[1].name = 'Alex, "A"\nMorgan';
  const csv = buildNfcCsv(profiles, "https://joinpatch.org");
  assert.ok(
    csv.startsWith(
      'card_id,name,url\r\n"000001","Alex, ""A""\nMorgan","https://joinpatch.org/nfc/000001"',
    ),
  );
  assert.ok(
    csv.includes('"000002","Sam Taylor","https://joinpatch.org/nfc/000002"'),
  );
  assert.equal(profiles[0].id, "000002");
  assert.throws(
    () => buildNfcCsv([sampleProfile, sampleProfile], "https://joinpatch.org"),
    /Duplicate profile id/,
  );
  assert.throws(
    () =>
      buildNfcCsv(
        [sampleProfile, { ...sampleProfile, id: "000009" }],
        "https://joinpatch.org",
      ),
    /Duplicate profile slug/,
  );
  assert.ok(
    buildNfcCsv(
      [{ ...sampleProfile, name: "=1+1" }],
      "https://joinpatch.org",
    ).includes('"\'=1+1"'),
  );
  assert.equal(
    buildNfcCsv([], "https://joinpatch.org"),
    "card_id,name,url\r\n",
  );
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
