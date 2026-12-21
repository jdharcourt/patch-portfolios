# Patch People

Placeholder-first community portfolios inspired by [joinpatch.org](https://www.joinpatch.org/). The editable Paper design is at https://app.paper.design/file/01MABWKR35YXE9TDQX2D835YB6.

## Run

```sh
npm ci
npm run dev
```

Open the local development server on port 3000. `/example` shows the Alex Morgan example portfolio (`/` redirects there), `/profile/alex-morgan` and `/profile/sam-taylor` are individual pages, and `/studio` provides browser-local editing, previews, JSON import/export, and ordered NFC CSV export.

```sh
npm test
npm run typecheck
npm run build
npm start
```

## What is implemented

- Responsive headshot-led portfolios, biography, contact details, interests, custom links, projects, and three accent themes.
- Downloadable vCard contacts and copyable profile links.
- Validated data-driven profile routes with unknown-profile 404s.
- Stable `/nfc/000001` redirects that follow profile slug changes and are not cached permanently.
- A local profile studio for editing, creating, saving drafts, and exporting the complete public profile directory.
- Sequential CSV output for external NFC batch writers. No browser hardware flashing is claimed.

The editor is **not authenticated live publishing**: drafts stay on the browser until their exported JSON is reviewed, copied into `data/profiles.json`, and deployed. Do not publish private contact details without consent. Everyone's published data is public. Live accounts and shared persistent editing require an authentication/database integration, intentionally not simulated here.

## Deploy

Import the repository into Vercel and keep the detected Next.js settings; no environment variables are needed. To serve profiles at `joinpatch.org/profile/<name>`, the main Patch site forwards `/profile`, `/nfc`, `/example`, `/studio` and `/profile-assets` to this deployment. See [deployment and NFC operations](docs/DEPLOYMENT.md) for the exact setup, the subdomain alternative, publication and permanent card ID rules. No DNS or live joinpatch.org configuration has been changed.
