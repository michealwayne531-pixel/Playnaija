# PlayNaija — Free Android Game Catalogue

PlayNaija is a mobile-first React, TypeScript, Tailwind, and Vite storefront with an Express/tRPC API and Drizzle ORM/MySQL data layer. This project keeps its existing architecture; it has not been rebuilt or migrated to Next.js.

## Business model and current status

PlayNaija is intended to be completely free to customers. There are no payments, Paystack, subscriptions, premium memberships, purchase requirements, or paid downloads. Do not add payment credentials or show prices/charges. Every game that is eventually approved and published must be downloadable without payment.

The storefront currently includes Home, Games, Categories, category-filtered listings, product details, a legacy quote-only cart view, My Library, and Profile. Catalogue records are database-backed. The catalogue is intentionally empty until real games and distribution rights are verified; no sample products or unauthorized APKs are included. Legacy cart and price-related UI/schema still require the approved free-only cleanup before public launch.

Independent customer registration/login APIs and an account page now exist, using scrypt hashes and opaque, hashed web sessions. The owner-login API accepts fresh Telegram-signed Mini App data or Login Widget proof plus the private password hash; the `/admin` gate has been switched to that owner session. These flows are **not end-to-end production-ready** until the additive `0004` migration is applied to the selected database and the required server-side variables are configured. No browser/database integration test has yet exercised registration or owner login.

Free downloads are **not yet implemented**. There is no live APK upload/delivery workflow or Vercel-compatible private object-storage configuration, and no approved game file is available for testing. The dashboard still contains draft/category management only; it does not yet provide APK uploads, file scanning, safe publishing/deletion, or customer download management. Customer download history remains unimplemented.

Telegram customer identity and bot/Mini App foundations exist, but the Telegram integration has not been migrated to a Vercel domain. The bot and Mini App URL must not be changed until that domain is actually assigned and tested.

## Local development

Use Node.js and pnpm 10.18.0 (pinned in `package.json`). Run `pnpm install --frozen-lockfile`, then `pnpm dev`. `pnpm check`, `pnpm test`, and `pnpm build` run the type check, unit tests, and container-compatible build. Drizzle migrations are in `drizzle/`; `pnpm db:migrate` applies checked-in migrations. Avoid `pnpm db:push` for production because it generates schema changes.

Do not commit `.env` files or credentials. `.env.example` contains variable names only.

## Vercel preparation

`vercel.json` configures a Vite static build to `dist/public`, routes `/api/*` through the shared Express Node.js Function, and rewrites client-side paths to `index.html`. The function imports the Express application without starting a persistent listener; local/container startup remains separate.

The configured Vercel production database and storage could not be inspected in this session. Before database-backed auth can be enabled, set a sensitive server-side `DATABASE_URL` pointing to a MySQL-compatible service reachable from Vercel and apply the reviewed additive `0004` migration from a controlled environment after confirming the target database and a backup. Do not assume Manus-managed database credentials or connectivity are portable. Vercel Deployment Protection currently returns HTTP 401 on the supplied live URL, preventing direct production route checks; Vercel OAuth authorization is still pending.

The desired hostname is `https://playnaija.vercel.app`, but it is not secured until Vercel confirms and assigns it. Do not claim the site is deployed or production-ready until a real Vercel deployment succeeds and the live routes have been tested.

## Environment variables

Configure only required values in Vercel under **Project → Settings → Environment Variables**. Never prefix secrets with `VITE_`, since Vite-prefixed values can be exposed to browser code. The current template documents:

- `DATABASE_URL` — required server-side MySQL DSN for catalogue and admin data.
- `TELEGRAM_BOT_TOKEN` — server-side Bot API and Telegram identity verification; never expose it in frontend code.
- `TELEGRAM_BOT_USERNAME` — public bot username without `@`, used by Telegram's official web Login Widget. Configure the Vercel domain with BotFather before using the widget.
- `OWNER_TELEGRAM_ID` — authorized owner allowlist; use `8584486823`.
- `OWNER_ADMIN_PASSWORD_HASH` — server-only scrypt hash. Generate locally with `pnpm auth:hash-owner-password` (masked input) and store the output as a sensitive Vercel environment variable. Never set the raw password in source, shell history, client config, or GitHub.
- `TELEGRAM_WEB_APP_URL` — final HTTPS Mini App URL, only after Vercel confirms the domain.
- `TELEGRAM_SUPPORT_USERNAME` — optional support contact, not yet configured.
- `APK_SCANNER_API_KEY` — reserved for a future approved scanning service; no scanner workflow is implemented.
- `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_OAUTH_API_URL`, `MANUS_OAUTH_PORTAL_URL`, `OWNER_OPEN_ID`, `MANUS_API_URL`, `MANUS_API_KEY`, and `MANUS_API_BROWSER_KEY` — existing Manus-specific integration settings; not verified as compatible with Vercel.

Do not copy Manus production secrets into Vercel. Private object storage, APK validation/scanning, free-download history, actual customer UI workflows, and safe administration are still required before uploads or downloads can be enabled. No live deployment or Vercel configuration has been changed by this continuation.

## GitHub

Source repository: <https://github.com/michealwayne531-pixel/Playnaija>. Use its `main` branch for Git-linked deployments after database, owner authentication, storage, and domain dependencies have been resolved.
