# Publishing Patch profiles

This is a data-driven Next.js App Router application, not a hosted account system. The studio is a local editing/export workflow: there is no authentication, user database, server-side saving, or backend publishing API. An export does not update the live site. Do not treat an unprotected studio route as an admin security boundary, or place secrets in profile fields. All published JSON fields are public, including email and phone; obtain consent before publishing contact details.

## Publish an edit

1. Edit profiles in the studio and export the complete JSON array. Keep a backup of the current data.
2. Review the whole exported array and replace `data/profiles.json` with it. Confirm the export contains every profile you intend to publish before replacing the directory. Keep existing IDs unchanged; use a unique lowercase hyphen-separated slug. Website, project URL, and headshot fields may be blank; every links entry requires a nonblank HTTP(S) URL. A blank headshot displays the UI silhouette.
3. Run `npx tsx --test tests/profiles.test.ts`, the project's type check and production build. The imported directory validates every record and rejects duplicate IDs and slugs. Review all links, text, and consent before publishing.
4. Commit the reviewed data change and deploy through the normal hosting workflow. Redeploy for each published data update. Check the profile URL, stable NFC redirect, contact download and external links on the production origin.

The included Alex Morgan (`000001`) and Sam Taylor (`000002`) records are fictional examples with reserved example.com contact details. Alex Morgan is the example portfolio at `/example` (set by `EXAMPLE_PROFILE_SLUG` in `src/lib/profiles.ts`); `/example` returns 404 if that record is removed. Replace the examples before launching a real directory. Remote headshots should use an HTTPS image host you control or trust; do not use tracking URLs or upload personal images without permission.

## Deploy on Vercel

The app deploys to Vercel with no extra configuration and no environment variables.

1. In Vercel, choose **Add New → Project** and import `jdharcourt/patch-portfolios`.
2. Keep the detected **Next.js** preset and the defaults (`npm install`, `next build`, output handled by Vercel). `package.json` pins Node `24.x`.
3. Deploy. Every push to the production branch redeploys; pull requests get preview deployments.
4. Check `/example`, `/profile/alex-morgan`, `/nfc/000001` (redirects to the profile), `/studio`, and an unknown profile (404) on the production URL.

All of this app's own files live under `/profile-assets` (`assetPrefix` in `next.config.ts` moves Next.js's `/_next` files there, and images live in `public/profile-assets`). The app therefore only owns `/profile/*`, `/nfc/*`, `/example`, `/studio` and `/profile-assets/*`, which lets it share a domain with the main Patch site. On its own domain, `/` redirects to `/example`.

## Hostnames and routing

The canonical production origin is **https://joinpatch.org**: profile URLs are `https://joinpatch.org/profile/<slug>` and permanent NFC URLs are `https://joinpatch.org/nfc/<six-digit-id>`. Use HTTPS in production; `http://localhost:3000` is only for local development. URL helpers accept a bare origin, not a URL with a path, credentials, query or fragment. Do not derive exported URLs from an untrusted incoming Host header.

### Option A: joinpatch.org/profile (recommended)

joinpatch.org is an Astro site on Vercel. Vercel does not support `vercel.json` path rewrites for Astro projects, so add Routing Middleware to the **main site's** repository: a `middleware.ts` next to its `package.json`, plus `npm install @vercel/functions`. Replace the origin with this project's production domain from Vercel (not a preview URL):

```ts
import { rewrite } from "@vercel/functions";

const PROFILES_ORIGIN = "https://patch-portfolios.vercel.app";

export const config = {
  matcher: [
    "/profile/:path*",
    "/nfc/:path*",
    "/example",
    "/studio",
    "/profile-assets/:path*",
  ],
};

export default function middleware(request: Request) {
  const { pathname, search } = new URL(request.url);
  return rewrite(new URL(pathname + search, PROFILES_ORIGIN));
}
```

Drop `/studio` from the matcher if the editor should only be reachable on the Vercel domain; this does not add authentication either way. None of these paths are used by joinpatch.org today. Test direct navigation, refreshes, images, contact downloads and NFC redirects on joinpatch.org itself, not just on the Vercel domain. The NFC route sends `Cache-Control: no-store`, so a changed slug never leaves a stale destination.

### Option B: profiles.joinpatch.org

Add `profiles.joinpatch.org` under **Settings → Domains** in this Vercel project and create the DNS record Vercel shows. No changes to the main site are needed; URLs become `https://profiles.joinpatch.org/profile/<slug>`, `/nfc/<id>` and `/example`. Set the studio's NFC origin to this hostname before exporting card URLs.

Do not program production cards with preview deployments, localhost, HTTP endpoints or domains you do not control. Keep the chosen NFC hostname available permanently, including across hosting migrations.

## NFC identity and programming

IDs are permanent six-digit strings, including leading zeros, not row numbers. Allocate new IDs sequentially from an append-only allocation register; never change an existing person's ID, renumber after sorting, or reuse an ID after removal. The validator makes an ID immutable on each returned object, but cannot detect historical reassignment in a manually edited JSON file: enforce that policy in review and the allocation register. Retain removed IDs as retired in that register and arrange an appropriate unavailable page rather than assigning someone else to an old card. Slugs can change while the stable `/nfc/<id>` destination resolves the current profile. Update old slug redirects separately if previously shared profile URLs must keep working.

`buildNfcCsv` returns CRLF CSV with columns `card_id,name,url`, sorted numerically by the existing ID. It never allocates or renumbers IDs. Values are quoted and escaped; formula-leading display names are prefixed with an apostrophe to prevent spreadsheet execution. Import the `card_id` column as **text** in spreadsheet and programming software to preserve leading zeros. Verify each URL and test a sample batch before programming all tags.

The CSV is an input for a separate NFC writer or vendor batch-programming workflow. Write the URL column as an **NDEF URI record**, not as plain text containing the CSV row. Read back every programmed tag, scan it on a phone, and confirm its person and destination before optionally locking a tag. This app does not implement NFC hardware programming or Web NFC. Browser support and hardware compatibility are not implied by generating a CSV; use a compatible external writer and its documented procedure.
