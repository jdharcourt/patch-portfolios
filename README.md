# Patch community profiles

Community portfolios for [joinpatch.org](https://www.joinpatch.org/), each tied to its own NFC card. The editable Paper design is at https://app.paper.design/file/01MABWKR35YXE9TDQX2D835YB6.

## How it works

1. **Admin** (`/admin`): Patch generates blank cards. Each gets the next card number and a secret one-time setup link, exported as a CSV to write to NFC tags in order. Or use the **Patch Cards** iPhone app in [`ios/`](ios/README.md) to tap blank cards one after another; it fetches each next link itself.
2. **First tap** (`/nfc/<number>/<key>`): the person picks their name, profile address and a password.
3. **Every tap after that**: the card opens their profile at `/profile/<name>`, even if they later change the address.
4. **Profile studio** (`/studio`): owners sign in to fill in the Patch layout (headshot, bio, contact details, links and projects) or replace the whole page with their own HTML, CSS and JavaScript.
5. **Example** (`/example`): a fictional profile, shown on its own.

Owners' custom pages run in an isolated sandbox, and sign-in cookies are pinned to the Patch host with `__Host-`. Owner code can't read sessions or act on anyone's account. See the security model in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Run locally

```sh
npm ci
npm run dev
```

Local development uses an embedded Postgres in `.data/`, so no database setup is needed. Set `ADMIN_PASSWORD` (16+ characters) and `PUBLIC_ORIGIN=http://localhost:3000` in `.env.local` to try the admin and card flow.

```sh
npm test
npm run typecheck
npm run build
```

## Deploy

Vercel with Supabase. Connect Supabase through the Vercel Marketplace (it sets `POSTGRES_URL`), set `ADMIN_PASSWORD`, and deploy. Tables are created automatically with Row Level Security on. To serve profiles at `www.joinpatch.org/profile/<name>`, the main Patch site forwards `/profile`, `/nfc`, `/example`, `/studio` and `/profile-assets` to this deployment.

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers the full setup, the subdomain alternative, card operations and the security model. No DNS or live joinpatch.org configuration has been changed.
