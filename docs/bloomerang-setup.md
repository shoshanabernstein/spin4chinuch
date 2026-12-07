# Bloomerang connection

The app sends purchasing donors and credited Stripe payments to Bloomerang CRM.
It uses the [current REST API](https://bloomerang.com/api/rest-api), with a private
API key kept on the server. Stripe continues to collect payments. No payment
credentials or wallet items are sent to Bloomerang.

## Activate

1. Run `supabase/bloomerang-sync.sql` in Supabase SQL Editor. It creates a private,
   service-role-only table for write claims and remote record IDs. Retain this
   table across campaign resets, restores and deployments to prevent duplicates.
2. In Bloomerang, an administrator can generate a private API key under their
   user settings. Store it as `BLOOMERANG_API_KEY` in the hosting environment;
   do not put it in chat or a `NEXT_PUBLIC_` variable.
3. Set `BLOOMERANG_FUND_ID` and `BLOOMERANG_CAMPAIGN_ID` to the numeric IDs from
   the intended fund and campaign URLs. Optionally set `BLOOMERANG_APPEAL_ID`.
4. Subscribe the existing Stripe `/api/webhook` endpoint to both
   `payment_intent.succeeded` and `charge.refunded`.
5. Test against a separate Bloomerang test database with Stripe test mode and
   `BLOOMERANG_ALLOW_TEST_MODE=true`. Check donor details, amount, campaign,
   duplicate webhook delivery, full refunds and backfill. Production skips
   test-mode payments unless this flag is explicitly enabled.
6. Set `BLOOMERANG_ENABLED=true` and redeploy. Leave test-mode access false in
   production. Missing configuration fails explicitly once enabled. Disabling
   the integration preserves the app's existing checkout and email behavior.

## Data mapping

New donor records receive first/last name, email, phone and postal address.
Matching uses an exact email and name; ambiguous or mismatched donors stop for
review. Existing Bloomerang contact details and communication preferences are
preserved. New records are opted out of marketing email. Non-purchasing accounts
and zero-dollar spin redemptions are not imported as donations.

Payments use the amount actually received after discounts, in dollars, the
Stripe creation date, configured fund/campaign/appeal, spin count and Stripe
payment ID. Each transaction links back to Stripe. Payment method is recorded
as `None` (external processing) with Stripe specified in the designation note.
No wallet item is provided, so creating the record cannot charge the donor.
The full spin purchase is initially marked non-deductible; review this mapping
with the organization's fundraising staff before activation. Bloomerang
acknowledgements are disabled for these records; the app sends its own receipt.

Full Stripe refunds are recorded with `RunProcessorRefund=false`. Partial refunds
stop for manual adjustment in Bloomerang because its refund endpoint represents
a full transaction refund. Review partial refunds promptly to keep reports current.
Sales-cap refunds with no credited purchase are skipped. Disputes, chargebacks,
account updates after a completed sync, and edits made directly in Bloomerang
are not automatically synchronized.

## Backfill and retries

An authenticated administrator can use `/admin/bloomerang` to sync existing
purchases in batches, or retry a specific Stripe payment ID. Backfill reads the
current `payment_logs` ledger; archived/reset purchases are excluded. It never
reprocesses payments or credits spins. Refund state is checked live in Stripe.

The signed webhook attempts email delivery and CRM sync independently. Failures
return HTTP 500 for Stripe to retry while purchased spins remain usable. Monitor
Stripe webhook delivery failures and server logs. Full refunds require the
`charge.refunded` subscription even when the purchase was already imported.

Durable claims allow one remote creation per donor email, payment, and full
refund. A retry first searches for an existing remote record and saves its ID.
If a request's outcome is unknown and no record is found, it stops for review
instead of issuing another POST. There is deliberately no automatic claim expiry.
Check Bloomerang and server logs before clearing a claim. After verifying a write
was never accepted, an operator can clear that receipt's `write_started_at` in
SQL Editor and retry. Never delete receipts to force an import. Check all matching
transactions using their Stripe integration link, and resolve shared-email/name
conflicts before retrying. Do not rotate to a different Bloomerang database while
reusing existing receipts; remote IDs belong to the original database.
