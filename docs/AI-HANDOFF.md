# Spin for Chinuch — AI handoff

Prepared November 11, 2026 from the local repository, including uncommitted changes. This is a code/documentation handoff, not a fresh audit of production. No live payments, database changes, emails, or deployment were performed while preparing it.

## Start here

The project is Spin for Chinuch (repository/package name: `spin4chinuch`), a fundraising website for Chinuch Yehudi USA. Donors buy spins, reveal server-selected wheel results, and may win sponsor prizes or earn checkout discounts. Chinuch Yehudi helps Israeli families across the United States access Jewish day school education through scholarships, tuition assistance, and personal guidance.

- Canonical campaign address recorded in project docs: https://www.spinforchinuchyehudi.com
- Organization: https://chinuchyehudiusa.org/
- Campaign support / email reply-to: spinforchinuchyehudi@gmail.com
- Working directory: `C:\Users\shosh\spin4chinuch`
- Branch at handoff: `reset`; latest commit: `90acaf9` (Show remaining prize inventory on admin dashboard).
- IDE active file: `docs/receipt-email/preview.html`.

Read `AGENTS.md` first. It requires reading the relevant installed guides in `node_modules/next/dist/docs/` before writing Next.js code because this Next version has changed APIs and conventions. `CLAUDE.md` references `AGENTS.md`.

Use actual implementation and targeted tests to resolve conflicts with prose docs. The README and email design READMEs contain historical descriptions that no longer describe all current behavior. Do not interpret a file's existence as proof its SQL has run or its code is deployed.

## Current business rules in the code

| Topic | Current local implementation |
| --- | --- |
| Individual spin | $18 USD |
| Three-spin package | $45 |
| Six-spin package | $80 |
| Ten-spin package | No longer offered; historical payments still validated |
| Sales limit | 500 purchased spins (`lib/spin-sales.ts`) |
| Price source | `lib/spin-pricing.ts`, amounts stored as integer cents |
| Result selection | Database transaction; browser animation reveals the server result |
| Sold out | Stop new purchases; already purchased spins remain usable |

Prices and packages are validated on the server, including quantity/package pairing. Payment metadata versions preserve older prices: unversioned individual purchases, historical `packages-v1`, current `packages-v2`, and `discounts-v1` quotes. Do not remove compatibility for existing Stripe intents. README prices of 3/$50, 6/$95 and 10/$150 are historical, not the current offers.

The fixed pool originally installs 1,100 total results using active prize inventory and fills the remainder with Try Again. `supabase/campaign-500-spin-limit.sql` is the later adjustment to 500: it preserves prizes, purchases, balances, and consumed results and removes only unused losses, or aborts if unsafe. The app's constant is not evidence this SQL was applied in production. The older discount setup doc's 1,100 cap is outdated.

Once the fixed pool is installed, a spin draws one random remaining result atomically. Prize inventory and eligibility/weights are locked against drift; display and fulfillment details can still be edited. The old `prizes.probability` is not the application odds source. All allocated prizes are awarded if the whole configured pool is consumed.

The `?` discount slice converts a non-prize draw with an independent three-quarters chance. Awards are $1 (40%), $2 (30%), $3 (20%), or $4 (10%). It adds no extra pool entries and is not a prize win. No winner/sponsor/PDF email is sent for discounts. Credits stack, apply automatically to packages or individuals, can cover an entire order, and carry forward when unused.

Checkout uses private server-created quotes. Discounts are spent only on completion. Abandoned payments consume no discount. Concurrent checkouts cannot spend the same credit twice. Fully discounted orders use an idempotent free-order path without Stripe, still count toward campaign sales, and receive $0 receipts.

## Stack and local commands

Next.js 16.2.7 App Router, React 19.2.4, TypeScript 5, Tailwind CSS 4, Supabase Auth/Postgres/Storage, Stripe Elements/PaymentIntents, Resend transactional email, Vercel hosting/analytics. Framer Motion, Lucide, confetti, and toast libraries support the UI. Confirm exact installed dependencies in `package.json` and lockfile.

```powershell
npm ci
npm run dev
npm run lint
npm run build
node --test tests/*.test.cjs
```

Use `.env.example` as the configuration inventory and supply real values securely. Some routes require server environment variables even at initialization/build. Database tests require an external `@electric-sql/pglite` install resolvable through `PGLITE_TEST_MODULE` and/or `NODE_PATH`, depending on the test; inspect their setup. See `docs/gift-card-setup.md` and `docs/discount-slice-setup.md`. No new tests were run for this documentation handoff. Local mocks/PGlite do not establish actual Stripe, inbox, deployment, or concurrent Supabase behavior.

## Code map

- `app/page.tsx`, `components/landing/`, `app/landing.module.css`: public landing page, mission, video, hero wheel and calls to action.
- `app/buy-spins/page.tsx`, `components/buy-spins/`: purchase selector, carousel, order summary and Stripe checkout.
- `app/spin/page.tsx`, `components/PrizeWheel/`, `lib/wheel-feedback.ts`: wheel UI, result reveal, retry recovery and sound.
- `app/dashboard/page.tsx`: account balance, discounts, purchase spending and results.
- `app/prizes/page.tsx`: public prize view. (The public winners page was removed 2026-12-18; `/winners` redirects home.)
- `app/login`, `signup`, `forgot-password`, `reset-password`: account flows.
- `components/AuthProvider.tsx`, `ProtectedRoute.tsx`, `lib/auth-fetch.ts`: client authentication support.
- `app/admin/`: dashboard, prizes, users, winners, outcomes and Bloomerang controls.
- `app/api/create-payment-intent/route.ts`: authenticated quote/payment/free-order creation.
- `app/api/payment-status/route.ts`, `lib/server/settle-payment.ts`: return-page verification, payment credit and refund recovery.
- `app/api/webhook/route.ts`: signed Stripe events, settlement, purchase emails and CRM follow-up.
- `app/api/spin/route.ts`: authenticated UUID-v4 request, `perform_spin_once`, notification dispatch, public-safe result.
- `app/api/spin-availability`, `discount-balance`, `wheel-outcomes`, `prizes`: browser-facing data APIs.
- `app/api/admin/`, `lib/server/admin.ts`: protected admin APIs; database profile role must equal `admin`.
- `lib/server/supabase.ts`: server/admin database access; `lib/supabase.ts`: browser client.
- `supabase/migrations/` and standalone SQL files: database evolution; not a single safely replayable initialization chain.

Important data includes `profiles` (role/balances), `prizes` (inventory/display), `wheel_outcomes`, `wins`, `spin_history`, `payment_logs`, `spin_requests`, private prize contacts and gift cards, private discount quotes/awards, and CRM receipts. Read SQL for exact definitions.

`prizes.quantity` is remaining inventory; `original_quantity` is the initial public total. The public API has a compatibility fallback if the latter column is absent. Admin counts and public initial quantities serve different purposes. Public cards retain fully awarded active prizes.

Prize ordering lives in private Supabase Storage bucket `site-settings`, object `prize-order.json`. Admin drag/arrows plus Save Order persists it; newly created prizes follow ordered prizes. Gift-card storage is private; prize logo storage is public. Do not expose private storage paths or redemption details.

## Payment and spin guarantees to preserve

Both verified webhook and payment return-page recovery call shared settlement. The old README statement that only the webhook credits purchases is incomplete. Purchase emails for paid orders are sent by the webhook after verifying the payment ledger; the return page does not send them.

`credit_completed_payment` and discount completion are idempotent. Checkout availability alone cannot prevent overlapping paid purchases. Specific cap/discount conflicts trigger full Stripe refunds with stable idempotency keys; uncertain database failures must retry settlement rather than assume no credit occurred. Pending/failed refunds need their correct user/operator states. Existing campaign-cap refunds are checked before granting credit on retries.

`perform_spin_once` records a request ID and result in the same transaction as balance deduction, inventory allocation, and history. A replay returns the saved result even after the balance reaches zero. The browser saves unfinished request IDs per user in local storage; reload should recover the same result. Without writable storage, the browser does not submit. Do not clear recovery IDs or delete database request records to force progress. Replayed spins skip notification sends.

Never re-credit spins because an email failed, re-run checkout to repair delivery, or consume the production pool as a routine test.

## Receipts, winner emails and fulfillment

Current purchase sender implementation: `lib/server/purchase-email.ts`.

- Subject: **Your Spin for Chinuch receipt**.
- Active templates: `lib/server/email-templates/purchase-confirmation-v2/email.html` and `email.txt`.
- Compact white receipt with spins, actual amount paid, and Use your spins link.
- Local preview: `docs/receipt-email/preview.html`; sample 3 spins/$42 is illustrative, not a package price or real payment.
- Reply-to: campaign Gmail above; sender address derives from `WIN_EMAIL_FROM` with display name Spin for Chinuch.
- Current v2 send has no inline image attachments. Older navy v1 previews/templates remain historical assets.

Purchase delivery tracks attempts/receipts in Stripe metadata and uses a stable per-payment Resend key. Free receipts have their own recovery path. Uncertain delivery stops automatic retry after 23 hours, before Resend's 24-hour idempotency retention ends. Review Resend before manually resending; do not erase metadata or rotate keys to force another message.

Potential deployment check: `next.config.ts` explicitly traces **v1** templates for webhook/free-checkout routes while the sender reads **v2**. This discrepancy was observed, not tested as a deployed failure. Confirm v2 files are included in the production artifact before changing tracing or deploying.

`E_GIFT_CARDS_ENABLED=true` enables PDF reservation/delivery after the gift-card migration. One redeemable card per PDF, maximum 3 MB. Reservation is transactional and permanent; failed or cancelled delivery does not release an assigned card. Only unused PDFs can be removed. Prizes with cards should be archived rather than deleted. Admin Winners provides download/retry controls; fulfillment means Resend accepted delivery, not confirmed inbox arrival. There is no scheduled retry worker.

When no card is assigned, standard winner email applies. Optional sponsor notification requires explicit `prize_contacts.notification_email`; a regular contact email alone does not opt in. Sponsor receives winner contact information to arrange fulfillment. Assigned PDFs, including failed PDF sends, do not trigger sponsor notification. Sponsor emails do not mark fulfillment and have no automatic retry. Interrupted ordinary winner/sponsor email recovery remains an operational limitation.

## Bloomerang work in progress

Current working tree adds optional server-only Bloomerang CRM sync. Read `docs/bloomerang-setup.md`, `lib/server/bloomerang.ts`, `supabase/bloomerang-sync.sql`, admin UI/API and `tests/bloomerang.test.cjs` together. Local presence does not prove commit, migration, activation, or deployment.

- Stripe remains the payment processor; CRM writes must never charge the donor.
- Enable only after private sync SQL and environment setup; default flag in example is false.
- Requires `payment_intent.succeeded` plus `charge.refunded` webhook subscriptions when enabled.
- Match donors by exact email/name; ambiguity stops for review. Preserve existing contact preferences; new donors opt out of marketing.
- Sync actual paid amount after discounts; do not import zero-dollar orders or non-purchasing accounts as donations.
- Mapping currently marks full purchase non-deductible and suppresses CRM acknowledgements; fundraising staff must review this mapping before activation. Do not claim tax deductibility.
- Full refunds sync without processor refunds; partial refunds require manual CRM adjustment. Disputes/chargebacks and later profile edits are not automatically synced.
- Admin backfill reads current ledger and checks Stripe refunds; never reprocesses purchase credit.
- Durable write claims prevent duplicate remote records. Unknown remote outcomes stop for review. Do not delete receipts or automatically expire claims. Retain receipts across resets and do not switch CRM databases under existing remote IDs.
- Email and CRM webhook follow-ups are independent; failures yield retry responses while credited spins stay usable.

## Configuration and access

Core variables: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `WIN_EMAIL_FROM`. Gift cards additionally use `E_GIFT_CARDS_ENABLED` (not currently listed in `.env.example`).

Optional CRM: `BLOOMERANG_ENABLED`, `BLOOMERANG_API_KEY`, `BLOOMERANG_FUND_ID`, `BLOOMERANG_CAMPAIGN_ID`, optional `BLOOMERANG_APPEAL_ID`, and `BLOOMERANG_ALLOW_TEST_MODE` (false for production).

Transfer credentials through the new tool's secure environment or hosting settings, never through this handoff/chat or source control. Service role, Stripe secret/webhook secret, Resend and CRM keys are server-only. The next AI needs separately authorized access to the repo, Vercel, Supabase, Stripe, Resend, and Bloomerang as appropriate. Connected tools and chat memory do not automatically transfer.

Preserve RLS, server role checks, service-only RPC grants, and public API field filtering. Browser users must not update role/spin/discount balances, allocate prizes, insert wins, read others' private data, or fetch gift cards/private contacts. Never trust hidden admin UI as access control.

## Database operations and historical audits

Read `docs/launch-readiness-2026-10-27.md` and `docs/launch-database-audit.md` for historical evidence, not current status. October 27 recorded a 1,100-result pool with 115 prizes/985 losses and zero purchases, verified www webhook and sender-domain setup, private buckets, and narrowed permissions. Earlier October 21 counts describe a different prior state; do not combine them into current campaign totals.

Historical outstanding checks include www password-reset redirect allowlisting, actual gift-card feature flag, fulfillment owners for non-PDF prizes, staging end-to-end checkout/replay/inbox testing, authenticated isolation/concurrency checks, and accessible campaign rules/privacy information. Their resolution is not established by this handoff.

Do not bulk-run SQL merely because README setup says apply migrations. Determine existing schema/function versions and deployment state first. Standalone scripts replace overlapping function definitions, and order matters. Relevant files include fixed pool, idempotent spins, discount slice, launch policies, campaign-500 adjustment and CRM sync. The documented fresh pool/discount sequence ends with the 500-cap adjustment. Historical reset/soft-launch/weight scripts can destroy or invalidate active campaign assumptions. Do not rerun them on an active pool.

## Design and marketing assets

Brand is navy, blue, gold, with lighter cream/white public layouts. Shared tokens are in `app/globals.css` and `lib/theme.ts`; landing components also use specific lighter colors. Navy #071628/#142A52, primary #2F6ED8, pale blue #5E9CF4, gold #C9A44D. Inspect the current screen/components for the applicable design rather than applying the dark token palette to every page.

Runtime brand assets: `public/logo.png`, `navbar_logo.png`, wheel watermark, `app/icon.svg`, favicon/apple icon. `docs/logo-concepts/` and `docs/icon-options/` are design history, not all selected assets. Prize images/logos live under `public/prizes/`, `public/logos/`, and `public/company logos/`.

`docs/email-campaign/` contains campaign HTML, previews, artwork, flyers/newspaper ad and older receipt drafts. `a-little-spin/` includes iterative animated-wheel/step experiments and a manifest; its README is chronological, with superseded directions. Inspect actual HTML/manifest and ask for a selected reference if the next task depends on which marketing variant is approved. A test send is not approval for a mailing-list send. Do not infer present authorization to send from historical notes about tests after revisions.

Recent commits also added purchase spending to dashboard/admin users, dashboard discount layout, compact receipts, remaining admin inventory, and a continuously moving prize conveyor. Preserve those behaviors unless asked to change them.

## Uncommitted state to preserve

At handoff, existing modified tracked files were:

```text
.env.example
README.md
app/admin/page.tsx
app/api/webhook/route.ts
docs/email-campaign/README.md
docs/email-campaign/preview.html
docs/email-campaign/spin-to-win.html
tests/purchase-email.test.cjs
```

Existing untracked work was:

```text
app/admin/bloomerang/
app/api/admin/bloomerang/
docs/bloomerang-setup.md
lib/server/bloomerang.ts
supabase/bloomerang-sync.sql
tests/bloomerang.test.cjs
```

This handoff adds `docs/AI-HANDOFF.md`. Re-run `git status` when starting. Do not reset, clean, stash away, or overwrite existing work. A clone or patch of tracked changes alone will omit untracked CRM files; deliberately include them in the transfer. No assumption is made about why these changes are uncommitted or what prior conversations authorized.

## How to transfer this knowledge

1. Give the next AI this entire file plus repository access. If it can read local files, point it here; otherwise upload this Markdown file and a source snapshot including the uncommitted/untracked work. Exclude `.env*` secrets, `.git` credentials, private `.local` receipts, donor exports and gift-card PDFs. Include the sanitized `.env.example` intentionally.
2. Keep `AGENTS.md`, source, lockfile, SQL, tests and `docs/` with the project. They are the detailed evidence behind this summary. If migrating only through Git, ensure the working changes and new files are intentionally saved/transferred first.
3. Connect external accounts separately and configure secrets securely. Explicitly distinguish test from production. Do not copy this AI session's permissions or assume connectors remain available.
4. Provide the exact next task and any visual reference/approval that exists outside this repository. This handoff cannot recover previous chat history, private preferences, or external decisions not recorded here.
5. Ask the new AI to read first, summarize current state/conflicts, then implement the requested task. Have it update this file as rules or integration state change.

Paste this starter message:

```text
You are taking over Spin for Chinuch, a fundraising Next.js application.
Read AGENTS.md and docs/AI-HANDOFF.md, then inspect git status and the files
relevant to my task. Preserve all uncommitted and untracked work. Read the
installed Next.js guide before writing Next.js code. Current code can supersede
historical README descriptions; distinguish local, deployed and database state.
Preserve payment/spin/discount/email idempotency, private data boundaries and
finite pool integrity. Do not run reset SQL or use live payments/spins/emails
as routine tests. Tell me what you verified and what remains unknown.
My next task is: [insert the specific task and any approved reference here].
```
