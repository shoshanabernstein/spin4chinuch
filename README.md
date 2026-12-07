# Spin4Chinuch

Spin4Chinuch is a Next.js fundraising campaign for Chinuch Yehudi USA. Donors purchase $18 spins through Stripe, and a server-selected wheel result reveals whether they won a limited-inventory prize.

## Local setup

1. Copy `.env.example` to `.env.local` and fill in the Supabase and Stripe values.
2. Install dependencies with `npm ci`.
3. Apply the SQL files in `supabase/migrations` to the connected Supabase project.
4. Start the app with `npm run dev`.

## Stripe webhook

Optional donor and payment sync: [Bloomerang setup](docs/bloomerang-setup.md).

Configure Stripe to send `payment_intent.succeeded` events to:

```text
https://YOUR_DOMAIN/api/webhook
```

Store the endpoint signing secret in `STRIPE_WEBHOOK_SECRET`. Purchased spins are credited only by the verified webhook.

Configure `RESEND_API_KEY` and `WIN_EMAIL_FROM` with a verified sending domain to email winners automatically. Email delivery failures never roll back a valid spin.

## Required checks

```bash
npm run lint
npm run build
```

## Data model

Manage Prizes supports dragging cards or using move arrows, followed by Save Order. The public prize page and carousel use this order. It is stored in the private Supabase Storage bucket `site-settings`, in `prize-order.json`; only the admin API can write it. For a new Supabase project, create that private bucket with JSON uploads enabled before using ordering. Newly added prizes appear after previously ordered prizes.

- `prizes` stores inventory, sponsor, value, image, and fulfillment details.
- `prizes.quantity` tracks remaining stock; `original_quantity` stores the starting quantity displayed on prize cards. Until `20261007_original_prize_quantity.sql` is applied, `/api/prizes` reconstructs totals from remaining stock plus recorded wins in a single database query. Only public card fields are returned. Review reconstructed totals if inventory was manually adjusted or win records were deleted. The prizes page keeps active, fully awarded prizes visible with their original totals.
- `wheel_outcomes` stores the visible wheel labels and relative probability weights.
- `perform_spin` atomically deducts a spin, reserves inventory, and records the result.
- `credit_completed_payment` idempotently records a Stripe payment and credits spins.

Wheel odds are managed from `/admin/outcomes`; the old `prizes.probability` field is intentionally not used by the application.

## Fixed prize pool

Run `supabase/fixed-prize-pool.sql` once as `postgres` in Supabase SQL Editor,
before any campaign spins are used. It reads the current active prize quantities
at execution time, creates that many prize results, and fills the rest of the
1,100-result pool with Try Again. It does not reset purchases or user balances.
The script aborts if results already exist, inventory exceeds 1,100, or any
stocked prize has missing/duplicate wheel outcomes. It cannot be rerun to refill
the pool. Do not run the older soft-launch or reset scripts after installation.

Each successful spin consumes one random remaining result atomically. The
existing request-ID replay protection, gift-card reservations and rollback
behavior still apply. All allocated prizes are awarded if all 1,100 spins are
used. The private pool cannot be read or changed by browser clients. Inventory,
outcome eligibility and manual weights are locked to prevent the pool drifting
from stock; prize names, images and delivery details remain editable. Changing
campaign stock afterward requires a reviewed pool adjustment.

Admin → Wheel outcomes shows results remaining and their current shares after
installation; use Refresh counts to update the view. Before installation it
continues to show the legacy weights. Deployment alone does not activate the
pool: the SQL installation must complete. Verify the installation summary and
confirm `fixed_pool_status()` returns the expected remaining counts as postgres.

## Checkout sales-cap recovery

The campaign sales cap is 500 spins. Apply `supabase/campaign-500-spin-limit.sql`
after deploying the app to update both payment paths and shrink an installed fixed pool to 500 results. This preserves prizes, purchases, balances, and used results; it removes only unconsumed Try Again results. It aborts if sales already exceed 500 or the pool cannot safely shrink. For a fresh setup, install the fixed pool and discount scripts first, then apply the 500-spin script last. The spin page
and checkout refresh availability and block new purchases when sold out; already
purchased spins remain usable. Overlapping checkouts can finish
payment after the cap is reached. Both the Stripe webhook and payment return
page use `settlePayment`: the specific database sales-cap rejection requests a
full Stripe refund with a stable idempotency key. Existing campaign-cap refunds
are checked before crediting so later retries do not grant spins to that purchase.
Pending refunds are shown as pending; failed refunds require operator review.
Other database failures retry settlement rather than refunding an uncertain credit.
Monitor webhook failures in Stripe and application logs, including refund failures.

Before deploying, use Stripe test mode to finish two checkouts with only enough
capacity for one. Verify one purchase receives spins and the other receives a full
refund; replay both webhooks and reload both confirmation pages. Confirm balances
and refunds do not duplicate. Repeat with a refund API failure and verify webhook
retry recovery. No live payments or refunds are needed for local tests:

```bash
node --test tests/payment-settlement.test.cjs
```

## Spin packages

Question-mark discount slice setup and activation:
[`docs/discount-slice-setup.md`](docs/discount-slice-setup.md).

Checkout offers 3 spins for $50 (save $4), 6 for $95 (save $13), and 10 for $150
(save $30). Individual spins remain $18 each. Choose a package to receive its
discount; quantities and package IDs are validated together on the server.
`lib/spin-pricing.ts` owns the package prices and validation. New Stripe intents
store `pricingVersion: packages-v2` and the selected `packageId`. Existing intents
without this metadata retain their original $18-per-spin pricing. Webhooks,
return-page verification, refunds and purchase emails use the recorded total.
Previously created packages-v1 payments retain their original prices, including
the discontinued 10-spin offer. The campaign's remaining-spin limits apply to packages as well as individual
spins. No database migration is required.

## Purchase confirmation emails

Successful purchases send the selected bold navy email with the subject
**Your Purchase is Confirmed**, the actual purchased spin count and total, and a
direct link to the wheel. The signed Stripe webhook sends it after settlement
and verifies the matching `payment_logs` record. Failed payments and campaign-cap
refunds do not send a purchase confirmation. The return page does not send email
or wait for email delivery before opening the wheel.

This uses the existing `RESEND_API_KEY` and `WIN_EMAIL_FROM` campaign sender;
no new environment variable or database migration is required. HTML and six
inline PNGs are bundled from
`lib/server/email-templates/purchase-confirmation-v1/`. The finalized preview is
`docs/email-campaign/purchase-confirmation-preview.html`.

Stripe metadata stores the initial recipient, first attempt time, template
version and accepted Resend receipt. A stable per-payment Resend idempotency key
protects concurrent requests and retries after an uncertain response. Webhook
failures return 500 for Stripe to retry while credited spins remain usable.
Resend retains keys for 24 hours, so uncertain sends stop automatic delivery
after 23 hours from the first attempt. If logs report **Purchase email requires
manual review**, check Resend for the matching purchase email before any manual
send. Do not clear the Stripe metadata or change idempotency keys to force a
retry without checking whether the email was already accepted. No past payments
are deliberately replayed or backfilled by deployment.

Run `node --test tests/purchase-email.test.cjs` for mocked delivery, duplicate
webhook, refund, missing-credit, and retry-failure coverage without live purchases
or emails.

## Safe spin retries

Apply `supabase/idempotent-spins.sql` in the Supabase SQL Editor **before deploying**
the new spin API and browser code. It requires the existing gift-card migration.
The new `perform_spin_once` function is callable only by the service role. It locks
the user's profile and records the request ID and result in the same transaction
as the spin. An identical request returns that saved result, including when the
balance is now zero. The original spin routines remain unchanged.

The browser saves unfinished request IDs per user in local storage until the
result is revealed. Reloading and clicking again recovers that result. Browsers
without writable local storage do not submit spins. Clearing browser storage or
switching devices loses this browser recovery ID. Old tabs must be refreshed;
requests without a valid ID are rejected rather than executing an unsafe spin.

Replays skip email notifications to avoid duplicate winner/sponsor emails. If a
request stops after the spin commits but before email delivery, use the existing
admin gift-card retry controls; standard/sponsor email recovery is still a
separate launch task. Do not delete spin request records while retries may occur.

Test the SQL in isolation with `PGLITE_TEST_MODULE` configured as described in
`docs/gift-card-setup.md`:

```bash
node --test tests/spin-idempotency.test.cjs tests/gift-card-database.test.cjs
```

Before public launch, also test simultaneous requests using separate Supabase
connections, and interrupt/reload the browser after the last-credit spin commits.
Verify only one balance deduction, prize allocation, history row and saved result.
