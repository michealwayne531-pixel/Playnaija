# PlayNaija — Free Android Game Catalogue

PlayNaija is a mobile-first React, TypeScript, Tailwind, and Vite storefront with an Express/tRPC API and Drizzle ORM/MySQL data layer. This project keeps its existing architecture; it has not been rebuilt or migrated to Next.js.

## Business model and current status

PlayNaija is intended to be completely free to customers. There are no payments, Paystack, subscriptions, premium memberships, purchase requirements, or paid downloads. Do not add payment credentials or show prices/charges. Every game that is eventually approved and published must be downloadable without payment.

The storefront currently includes Home, Games, Categories, category-filtered listings, product details, a quote-only cart view, My Library, and Profile. Catalogue records are database-backed. The catalogue is intentionally empty until real games and distribution rights are verified; no sample products or unauthorized APKs are included.

Free downloads are **not yet implemented**. There is no live APK upload/delivery workflow or Vercel-compatible object-storage configuration, and no approved game file is available for testing. The existing `/admin` interface uses Manus sign-in and currently supports category management plus draft product records only. It does not yet provide the requested independent owner login, APK uploads, file scanning, product publishing, or customer download management. Customer access to library/profile data also depends on verified Telegram identity.

Telegram customer identity and bot/Mini App foundations exist, but the Telegram integration has not been migrated to a Vercel domain. The bot and Mini App URL must not be changed until that domain is actually assigned and tested.

## Local development

Use Node.js and pnpm 10.18.0 (pinned in `package.json`). Run `pnpm install --frozen-lockfile`, then `pnpm dev`. `pnpm check`, `pnpm test`, and `pnpm build` run the type check, unit tests, and container-compatible build. Drizzle migrations are in `drizzle/`; `pnpm db:migrate` applies checked-in migrations. Avoid `pnpm db:push` for production because it generates schema changes.

Do not commit `.env` files or credentials. `.env.example` contains variable names only.

## Vercel preparation

`vercel.json` configures a Vite static build to `dist/public`, routes `/api/*` through the shared Express Node.js Function, and rewrites client-side paths to `index.html`. The function imports the Express application without starting a persistent listener; local/container startup remains separate.

No Vercel production database or storage service is configured by this repository. Before database-backed behavior can be tested on Vercel, set a sensitive server-side `DATABASE_URL` pointing to a MySQL-compatible service reachable from Vercel, apply the additive Drizzle migrations from a controlled environment, then verify a real catalogue query. Do not assume Manus-managed database credentials or connectivity are portable.

The desired hostname is `https://playnaija.vercel.app`, but it is not secured until Vercel confirms and assigns it. Do not claim the site is deployed or production-ready until a real Vercel deployment succeeds and the live routes have been tested.

## Environment variables

Configure only required values in Vercel under **Project → Settings → Environment Variables**. Never prefix secrets with `VITE_`, since Vite-prefixed values can be exposed to browser code. The current template documents:

- `DATABASE_URL` — required server-side MySQL DSN for catalogue and admin data.
- `TELEGRAM_BOT_TOKEN` — server-side Bot API and Telegram identity verification; leave unset on Vercel until the URL migration is intended.
- `TELEGRAM_WEB_APP_URL` — final HTTPS Mini App URL, only after Vercel confirms the domain.
- `TELEGRAM_SUPPORT_USERNAME` — optional support contact, not yet configured.
- `APK_SCANNER_API_KEY` — reserved for a future approved scanning service; no scanner workflow is implemented.
- `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_OAUTH_API_URL`, `MANUS_OAUTH_PORTAL_URL`, `OWNER_OPEN_ID`, `MANUS_API_URL`, `MANUS_API_KEY`, and `MANUS_API_BROWSER_KEY` — existing Manus-specific integration settings; not verified as compatible with Vercel.

Do not copy Manus production secrets into Vercel. A Vercel-compatible owner-authentication and private object-storage setup is required before enabling uploads or downloads.

## GitHub

Source repository: <https://github.com/michealwayne531-pixel/Playnaija>. Use its `main` branch for Git-linked deployments after database, owner authentication, storage, and domain dependencies have been resolved.
