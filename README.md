# PlayNaija — Android Game Store

PlayNaija is a mobile-first storefront built with React, TypeScript, Tailwind, and Vite. Its API uses Express and tRPC, and its data layer uses Drizzle ORM with MySQL. The project remains on this architecture; it has not been migrated to Next.js, Supabase, or another database.

## Current milestone and honest status

The customer storefront includes Home, Games, Categories, category-filtered listings, product details, Shopping Cart, My Library, and Profile routes. The catalogue is database-backed and intentionally contains no games until an authorized product is entered. Admin access and category/draft-product management exist on the Manus-hosted deployment, but the admin sign-in and storage integrations depend on Manus services and have not been ported to Vercel.

Telegram bot and Mini App flows were tested against the existing Manus-hosted site. They have not been moved to a Vercel URL. Do not configure the BotFather webhook or Mini App URL for Vercel until the final Vercel domain is confirmed and the integration is intentionally migrated.

Paystack checkout, payment verification, orders, APK uploads, digital delivery, malware scanning, and customer support are not implemented. Keep purchases, real payments, and downloads disabled. Publish no game or APK without documented distribution authorization.

## Local development

Use Node.js and pnpm 10.18.0 (the version is pinned in `package.json`). Run `pnpm install --frozen-lockfile`, then `pnpm dev` for the application. `pnpm check`, `pnpm test`, and `pnpm build` run the type check, test suite, and existing container-compatible build. Database changes are stored as additive Drizzle migrations under `drizzle/`; `pnpm db:migrate` applies checked-in migrations, while `pnpm db:push` generates and applies schema changes.

Do not commit `.env` files or credentials. `.env.example` contains variable names only.

## Vercel preparation

Vercel serves the Vite output in `dist/public`. `vercel.json` selects the Vite framework, runs `pnpm install --frozen-lockfile` and `pnpm run build:static`, maps `/api/*` to one Express Node.js Function, and rewrites other client-side routes to `index.html`. The serverless handler imports the Express application without binding a persistent port; the existing local/container listener remains intact. No Next.js migration is required.

A production database is not configured by this repository. Before database-backed pages can be verified on Vercel, add `DATABASE_URL` as a sensitive server-side environment variable in the Vercel project. It must point to a MySQL-compatible service reachable from Vercel. Do not assume the Manus-managed database is externally reachable. After selecting and authorizing that database, run `pnpm db:migrate` once against it from a controlled environment, then verify a database-backed catalogue query. Migrations are not run automatically during every Vercel build.

The preferred hostname is `https://playnaija.vercel.app`, but it is not secured until Vercel confirms and assigns it to the project. The project must be tested after the Git-linked Vercel deployment before it is described as live or production-ready.

## Environment variables

Configure variables in Vercel under **Project → Settings → Environment Variables**. Never prefix secrets with `VITE_`; Vite-prefixed variables are exposed to browser code.

| Variable | Purpose and stage | Vercel handling |
| --- | --- | --- |
| `DATABASE_URL` | Required for database-backed catalogue and admin queries | Sensitive/server-side MySQL DSN; not configured yet |
| `TELEGRAM_BOT_TOKEN` | Telegram identity verification and Bot API operations | Secret; later stage only, after Vercel URL migration |
| `TELEGRAM_WEB_APP_URL` | HTTPS URL opened by the bot | Later stage only, after Vercel confirms the production domain |
| `TELEGRAM_SUPPORT_USERNAME` | Optional customer-support handle | Later stage; no support contact is currently configured |
| `PAYSTACK_SECRET_KEY` | Reserved for a future Paystack integration | Test-mode key only after checkout is implemented; no payments are active |
| `APK_SCANNER_API_KEY` | Reserved for a future approved APK scanner | Do not set until the scanner is selected and authorized |
| `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_OAUTH_API_URL`, `MANUS_OAUTH_PORTAL_URL`, `OWNER_OPEN_ID` | Existing Manus authentication and owner-role conventions | Manus-platform-specific; not verified as compatible with Vercel |
| `MANUS_API_URL`, `MANUS_API_KEY`, `MANUS_API_BROWSER_KEY` | Existing Manus storage/platform helpers | Manus-platform-specific; not configured for Vercel |

Do not copy existing Manus production secrets to Vercel. Use a Vercel-compatible authentication and object-storage design before enabling those features there.

## GitHub and deployment

Source repository: <https://github.com/michealwayne531-pixel/Playnaija>. Deployments should use the repository's `main` branch after the production database, authentication, and domain dependencies are resolved. Preview deployment success alone does not prove that database queries, login, Telegram, payments, or delivery work.
