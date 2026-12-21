# Deploying and running Patch profiles

This is a Next.js App Router app backed by Postgres (Supabase in production). It has four parts:

- **Public profiles** at `/profile/<name>`, either in the Patch layout or as the owner's own HTML and JS. `/example` shows a fictional example profile.
- **Card links** at `/nfc/<card number>/<setup key>`, written to each NFC card.
- **Profile studio** at `/studio`, where owners sign in and edit their profile.
- **Card admin** at `/admin`, where Patch staff generate blank cards and reissue links. The **Patch Cards** iPhone app ([`ios/`](../ios/README.md)) uses `/admin/api/device/*` to write cards one after another.

## 1. Connect Supabase

**Recommended: Vercel Marketplace.** In the Vercel project, open **Storage → Create Database → Supabase** (or **Integrations → Supabase**). Create a project in a region close to your users, such as `eu-west-1` (Ireland), and connect it to this Vercel project for Production and Preview. The integration sets `POSTGRES_URL` (Supabase's transaction pooler), which the app uses automatically.

**Existing Supabase project.** In Supabase, open **Connect → Transaction pooler** and copy the connection string (port `6543`, host `*.pooler.supabase.com`), with your database password filled in. Set it in Vercel as `DATABASE_URL`. `DATABASE_URL` wins if both variables are set.

If the integration was connected with a custom prefix (for example `SUPABASE_POSTGRES_URL`), the app finds the prefixed `…_POSTGRES_URL` automatically. It never uses the `…_NON_POOLING` or `…_PRISMA_URL` variants.

**Redeploy after connecting.** Vercel only gives environment variables to deployments created after they were added. Connecting Supabase doesn't update the deployment that is already live, so redeploy (**Deployments → ⋯ → Redeploy**) or push a commit.

You don't need to run any SQL. On its first request, the app creates its tables (`cards`, `profiles`, `sessions`, `login_failures`, `patch_schema`) and the `card_number_seq` sequence in the `public` schema. It also enables Row Level Security and revokes access for Supabase's `anon` and `authenticated` roles, so the Supabase Data API (and anyone holding the anon key) can't read or change them. The app connects as the table owner, which RLS doesn't restrict. Leave RLS on and don't add policies to these tables.

Security details of the connection:

- **TLS is always verified.** Supabase signs its certificates with its own root CA, which Node.js doesn't trust by default. The app bundles that public root certificate (`src/lib/supabase-ca.ts`, valid until April 2031) and checks the server certificate and hostname against it. Any `sslmode` in the connection string is ignored, so verification can't be switched off. If Supabase rotates its CA, paste the new certificate (from **Database settings → SSL configuration**) into `DATABASE_CA_CERT`. For non-Supabase Postgres, the system CA store is used unless `DATABASE_CA_CERT` is set.
- **Transaction pooler.** Queries never use named prepared statements, which Supabase's transaction pooler doesn't support.
- **Latency.** For the lowest latency, set the Vercel Functions region (**Settings → Functions**) to match the Supabase region, for example `dub1` for `eu-west-1`.

## 2. Environment variables

| Variable                         | Required        | Purpose                                                                                                                                                                   |
| -------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_URL` or `DATABASE_URL` | Yes             | Supabase transaction pooler connection string. `POSTGRES_URL` (or a prefixed `…_POSTGRES_URL`) is set by the Supabase integration.                                        |
| `ADMIN_PASSWORD`                 | To use `/admin` | At least 16 characters; use a long random value. Admin sign-in is disabled without it. Mark it **Sensitive** in Vercel.                                                   |
| `PUBLIC_ORIGIN`                  | No              | Origin written into card links. Defaults to `https://www.joinpatch.org`; must be `https` (or `http://localhost` for development). Never use a preview URL for real cards. |
| `USER_CONTENT_ORIGIN`            | No              | Optional separate domain for owners' custom pages (see "Owner-written HTML and JS" below).                                                                                |
| `DATABASE_CA_CERT`               | No              | PEM certificate overriding the bundled Supabase CA; `\n` escapes are accepted.                                                                                            |

## 3. Deploy on Vercel

1. Import `jdharcourt/patch-portfolios` into Vercel and keep the detected **Next.js** preset. `package.json` pins Node `24.x`.
2. Connect Supabase and set `ADMIN_PASSWORD` (steps 1 and 2), then redeploy.
3. Open `/admin/api/health` on the production URL. A correctly configured deployment returns `"ok": true` with:
   - `schemaVersion: 2`;
   - `rowLevelSecurity: true`;
   - `publicApiAccess: false`.

   On failure it returns `503` with a `problem`:
   - `not_configured`: no database variable, or the deployment predates it; redeploy.
   - `tls`: certificate check failed; see `DATABASE_CA_CERT`.
   - `authentication`: wrong password or project.
   - `unreachable`: network or region.

   It also shows `databaseRegion` and `functionRegion`, which should match (see Latency above). The check reveals no secrets.

4. Check that `/example` loads and that you can sign in at `/admin`. Generate one card, open its link, set it up, and confirm that `/profile/<name>` and `/studio` work. Card numbers are permanent, so test cards use up the first numbers.

Without a database variable, deployed pages that need data return an error rather than silently storing data where it would be lost.

## 4. Serve it on joinpatch.org

The app's own files live under `/profile-assets` (`assetPrefix` in `next.config.ts`), so it only owns `/profile/*`, `/nfc/*`, `/example`, `/studio/*` and `/profile-assets/*`. On its own domain, `/` redirects to `/example`.

joinpatch.org runs on Astro on Vercel, and Vercel doesn't support `vercel.json` path rewrites for Astro, so add Routing Middleware to the **main site's** repository. Create a `middleware.ts` next to its `package.json` and run `npm install @vercel/functions`. Use this project's production domain, not a preview URL:

```ts
import { rewrite } from "@vercel/functions";

const PROFILES_ORIGIN = "https://patch-portfolios.vercel.app";

export const config = {
  matcher: [
    "/profile/:path*",
    "/nfc/:path*",
    "/example",
    "/studio/:path*",
    "/profile-assets/:path*",
  ],
};

export default function middleware(request: Request) {
  const { pathname, search } = new URL(request.url);
  return rewrite(new URL(pathname + search, PROFILES_ORIGIN));
}
```

**Don't forward `/admin`.** Run the admin page only on this project's own Vercel domain, so the admin session cookie never exists on www.joinpatch.org, where owners' pages are shown.

`joinpatch.org` already redirects to `www.joinpatch.org`. Cards point at `www`, so every session cookie lives on that one host. If the joinpatch.org middleware can't be added, use **profiles.joinpatch.org** instead. Add it under **Settings → Domains** in this project, create the DNS record Vercel shows, and set `PUBLIC_ORIGIN=https://profiles.joinpatch.org` before generating cards.

## 5. Cards: generate, write, set up

1. In `/admin`, generate a batch.
   - Each card gets the next number from a Postgres sequence (`000001`, `000002`, …). Numbers are never reused or renumbered.
   - Each card also gets a random 128-bit setup key. Only its SHA-256 hash is stored.
   - The CSV (`card_id,url`) downloads immediately. **Setup links are shown only at generation time**, so keep the CSV until every card is written.
2. Write each `url` to its card as an **NDEF URI record**, in card-number order, using a separate NFC writer. Import `card_id` as text so leading zeros survive. Scan a few written cards on a phone before writing the whole batch, and lock tags only after checking them. Or skip the CSV and use the iPhone app (below).
3. The first tap shows **Make this card yours**: name, profile address and a password of at least 10 characters. Setting up the card consumes its setup key and signs the owner in to the studio. From then on, every tap of that card redirects to the owner's current profile, even after they change their profile address.

### Programming cards with the iPhone app

The **Patch Cards** app in [`ios/`](../ios/README.md) writes cards without a CSV. Sign in with the admin site's address (such as `patch-portfolios.vercel.app`, not joinpatch.org) and `ADMIN_PASSWORD`, tap **Start tapping**, then hold blank cards to the top of the iPhone one after another. Each card gets the next card number and its own setup link; nothing needs to be touched between cards.

- The app fetches a few links at a time. Each link is leased to that one phone for 30 minutes, so two phones never write the same card.
- After writing a card, the app confirms it, and the card shows **Written** in `/admin`. Links the app fetched but didn't write are returned when you stop, or after the lease ends. They are then reused with a new key, which is safe because no card carries them.
- Cards that already hold a Patch card link are never overwritten, so leaving a card on the phone is harmless.
- The app's session is a 12-hour bearer token that can only fetch, confirm and return card links. It shares the admin password's sign-in limits.
- Cards from the CSV or **New setup link** are never touched by the app.

Admin tools for cards:

- **New setup link** on a card that hasn't been set up replaces its key. The old link stops working, so rewrite the card.
- **Reset link** on a card that's been set up creates a one-time password reset link, valid for 72 hours. Send it only to the owner; it is never written to the card. Using it signs out every existing session for that profile.
- **Card number** lookup issues either kind of link for any card, including cards beyond the 1,000 most recent shown in the table.

## Security model

- **Host-pinned sessions.**
  - Sessions are random 256-bit tokens. Only their SHA-256 hash is stored.
  - In production the cookies are `__Host-patch_owner` (SameSite=Lax, 30 days) and `__Host-patch_admin` (SameSite=Strict, 12 hours).
  - The `__Host-` prefix makes the browser require `Secure`, `Path=/` and no `Domain`, so each cookie is pinned to the exact host that set it. Subdomains can't read or overwrite it.
  - Both cookies are HttpOnly, so page scripts can't read them.
- **iPhone app tokens.**
  - `/admin/api/device/*` accepts only an `Authorization: Bearer` device token (random 256-bit, hash stored, 12 hours) and never reads cookies. Browsers can't add that header cross-site, so other pages can't use a signed-in admin's session against it.
  - A device token can only fetch, confirm and return card links. It can't open `/admin`, list cards or owners, or issue reset links.
- **Writes only from Patch pages.**
  - Every state-changing endpoint except the iPhone app's (above) requires `Sec-Fetch-Site: same-origin`, or, on browsers without that header, an `Origin` matching the site or `PUBLIC_ORIGIN`.
  - Every such endpoint also requires a JSON body.
  - Cross-site forms, other sites, subdomains and owners' sandboxed pages are all refused.
- **Owner-written HTML and JS.**
  - Custom pages are served from `/profile/<name>/content` with a `Content-Security-Policy: sandbox …` header that never includes `allow-same-origin`. The same sandbox is applied on the embedding iframe.
  - The owner's code therefore runs with an opaque origin. It can use any scripts, styles and libraries, but it can't read Patch cookies or storage, and it can't make credentialed requests to Patch on a visitor's behalf.
  - Opening `/content` directly in a browser redirects to the profile page.
  - For extra isolation (and so one abusive page can't harm joinpatch.org's reputation with browser safe-browsing lists), point a separate domain you own at this Vercel project and set `USER_CONTENT_ORIGIN` to it. Patch's `__Host-` cookies never reach that domain.
  - Custom pages can still imitate a Patch sign-in screen, so remind owners that Patch only asks for passwords at `/studio`.
- **Passwords and limits.**
  - Passwords are hashed with scrypt (N=32768, r=8, p=1) and a per-password salt.
  - Each sign-in attempt is counted before the password is checked, so parallel guesses can't get around the limits.
  - The limits are 10 attempts per account per network address, and 50 per account overall, in a 15-minute window.
  - Setup and reset keys are checked before any password hashing.
  - Changing a password signs out other devices and cancels any outstanding reset link.
- **Response headers.** Profile, studio, card and admin pages send `X-Frame-Options: DENY` and `frame-ancestors 'none'`. Pages with private data are `no-store`.

## Local development

`npm run dev` uses an embedded Postgres (PGlite) in `.data/db`, so no setup is needed. Put local settings in `.env.local`, for example:

```sh
ADMIN_PASSWORD=a-long-local-only-password
PUBLIC_ORIGIN=http://localhost:3000
```

To develop against Supabase instead, add its connection string as `DATABASE_URL` in `.env.local`. `npm test` runs the account, card and security tests against an in-memory database. Never point production cards at a local or preview URL.
