import { createHash } from "node:crypto";
import type Stripe from "stripe";
import { supabaseAdmin } from "@/lib/server/supabase";
import { isValidSpinPayment } from "@/lib/spin-pricing";

const API = "https://api.bloomerang.co/v2";
type Remote = {
  Id: number;
  Type?: string;
  FirstName?: string;
  LastName?: string;
  PrimaryEmail?: { Value: string };
  SecondaryEmails?: { Value: string }[];
  IntegrationUrl?: string;
  IsRefunded?: string;
};
type Profile = {
  email: string; first_name: string; last_name: string; phone?: string;
  address1?: string; address2?: string; city?: string; state?: string; zip?: string; country?: string;
};

export function bloomerangStatus() {
  return {
    enabled: process.env.BLOOMERANG_ENABLED === "true",
    configured: !!(process.env.BLOOMERANG_API_KEY && positiveId(process.env.BLOOMERANG_FUND_ID) &&
      positiveId(process.env.BLOOMERANG_CAMPAIGN_ID) &&
      (!process.env.BLOOMERANG_APPEAL_ID || positiveId(process.env.BLOOMERANG_APPEAL_ID))),
  };
}

function positiveId(value: string | undefined) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "X-API-KEY": process.env.BLOOMERANG_API_KEY!, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  // Never log API response bodies: they can contain donor information.
  if (!response.ok) throw new Error(`Bloomerang request failed (${response.status})`);
  return response.json() as Promise<T>;
}

async function list(path: string) {
  const results: Remote[] = [];
  for (let skip = 0; ; skip += 50) {
    const page = await api<{ Results: Remote[]; TotalFiltered: number }>(`${path}&take=50&skip=${skip}`);
    if (!Array.isArray(page.Results)) throw new Error("Invalid Bloomerang list response");
    results.push(...page.Results);
    if (page.Results.length < 50 || results.length >= page.TotalFiltered) return results;
    if (skip >= 9950) throw new Error("Bloomerang search requires manual review");
  }
}

function remoteId(record: Remote) {
  if (!Number.isSafeInteger(record.Id) || record.Id <= 0) throw new Error("Invalid Bloomerang record ID");
  return record.Id;
}

// Claim each remote creation once in Postgres. A timeout never releases the claim:
// a later attempt recovers the remote record or stops for operator review.
async function once(key: string, find: () => Promise<Remote | undefined>, create: () => Promise<Remote>) {
  const { error: insertError } = await supabaseAdmin.from("bloomerang_sync_receipts")
    .upsert({ key }, { onConflict: "key", ignoreDuplicates: true });
  if (insertError) throw new Error("Unable to initialize Bloomerang receipt");
  const { data: receipt, error } = await supabaseAdmin.from("bloomerang_sync_receipts")
    .select("remote_id,write_started_at").eq("key", key).single();
  if (error || !receipt) throw new Error("Unable to read Bloomerang receipt");
  if (receipt.remote_id) return Number(receipt.remote_id);

  let record = await find();
  if (!record) {
    const { data: claimed, error: claimError } = await supabaseAdmin.from("bloomerang_sync_receipts")
      .update({ write_started_at: new Date().toISOString() }).eq("key", key)
      .is("write_started_at", null).is("remote_id", null).select("key");
    if (claimError) throw new Error("Unable to claim Bloomerang write");
    if (!claimed?.length) throw new Error("Bloomerang write in progress or requires manual review; retry to reconcile");
    record = await create();
  }
  const id = remoteId(record);
  const { error: saveError } = await supabaseAdmin.from("bloomerang_sync_receipts")
    .update({ remote_id: id }).eq("key", key);
  if (saveError) throw new Error("Unable to save Bloomerang receipt; retry to reconcile");
  return id;
}

export function donorPayload(profile: Profile) {
  const country = profile.country?.trim() || "United States";
  const normalized = country.toLowerCase();
  const usOrCanada = ["us", "usa", "united states", "united states of america", "ca", "can", "canada"].includes(normalized);
  const bermuda = ["bm", "bmu", "bermuda"].includes(normalized);
  const street = [profile.address1, profile.address2];
  if (!usOrCanada && !bermuda) street.push(profile.city, profile.state, profile.zip);
  return {
    Type: "Individual", FirstName: profile.first_name, LastName: profile.last_name,
    PrimaryEmail: { Type: "Home", Value: profile.email.trim().toLowerCase(), IsPrimary: true },
    ...(profile.phone ? { PrimaryPhone: { Type: "Home", Number: profile.phone, IsPrimary: true } } : {}),
    ...(profile.address1 ? { PrimaryAddress: {
      Type: "Home", Street: street.filter(Boolean).join("\n"), Country: country, IsPrimary: true,
      ...(usOrCanada || bermuda ? { City: profile.city, PostalCode: profile.zip } : {}),
      ...(usOrCanada ? { State: profile.state } : {}),
    } } : {}),
    // A purchase does not opt someone into marketing email.
    EmailInterestType: "OptedOut",
  };
}

async function constituent(profile: Profile) {
  const email = profile.email.trim().toLowerCase();
  if (!email || !profile.first_name?.trim() || !profile.last_name?.trim()) {
    throw new Error("Donor contact details require review before syncing");
  }
  const key = `donor:${createHash("sha256").update(email).digest("hex")}`;
  return once(key, async () => {
    const candidates = await list(`/constituents/search?search=${encodeURIComponent(email)}&type=Individual`);
    const matches = candidates.filter(c => [c.PrimaryEmail, ...(c.SecondaryEmails ?? [])]
      .some(e => e?.Value?.trim().toLowerCase() === email));
    if (matches.length > 1) throw new Error("Multiple Bloomerang donors share this email; manual review required");
    const match = matches[0];
    if (match && (match.FirstName?.trim().toLowerCase() !== profile.first_name.trim().toLowerCase() ||
      match.LastName?.trim().toLowerCase() !== profile.last_name.trim().toLowerCase())) {
      throw new Error("Bloomerang donor name differs for this email; manual review required");
    }
    return match;
  }, () => api<Remote>("/constituent", donorPayload(profile)));
}

export async function syncBloomerangPayment(stripe: Stripe, paymentId: string) {
  const status = bloomerangStatus();
  if (!status.enabled) return { status: "disabled" as const };
  if (!status.configured) throw new Error("Bloomerang API key, fund and campaign must be configured");
  const payment = await stripe.paymentIntents.retrieve(paymentId);
  if (!payment.livemode && process.env.BLOOMERANG_ALLOW_TEST_MODE !== "true") return { status: "test_skipped" as const };
  const spins = Number(payment.metadata.spins);
  const { data: recorded, error: ledgerError } = await supabaseAdmin.from("payment_logs")
    .select("user_id,spins,amount").eq("payment_intent_id", payment.id).maybeSingle();
  if (ledgerError) throw new Error("Unable to verify credited payment for Bloomerang");
  // Includes cap refunds and archived payments; never import uncredited payments.
  if (!recorded) return { status: "not_credited" as const };
  if (payment.status !== "succeeded" || payment.currency !== "usd" || !payment.metadata.userId ||
    !Number.isInteger(spins) || spins < 1 || spins > 100 || !isValidSpinPayment(payment.metadata, payment.amount_received)) {
    throw new Error("Invalid completed payment for Bloomerang");
  }
  if (recorded.user_id !== payment.metadata.userId || recorded.spins !== spins || recorded.amount !== payment.amount_received) {
    throw new Error("Bloomerang payment does not match purchase ledger");
  }
  const { data: profile, error } = await supabaseAdmin.from("profiles")
    .select("email,first_name,last_name,phone,address1,address2,city,state,zip,country")
    .eq("id", recorded.user_id).single();
  if (error || !profile) throw new Error("Unable to load Bloomerang donor");

  // Read the latest charge, rather than trusting an old webhook event.
  const chargeId = typeof payment.latest_charge === "string" ? payment.latest_charge : payment.latest_charge?.id;
  if (!chargeId) throw new Error("Completed payment has no Stripe charge");
  const charge = await stripe.charges.retrieve(chargeId);
  if (charge.amount_refunded > 0 && charge.amount_refunded !== charge.amount) {
    throw new Error("Partial Stripe refund requires manual adjustment in Bloomerang");
  }
  const accountId = await constituent(profile as Profile);
  const integrationUrl = `https://dashboard.stripe.com/${payment.livemode ? "" : "test/"}payments/${payment.id}`;
  const transactionId = await once(`payment:${payment.id}`, async () => {
    const matches = (await list(`/transactions?accountId=${accountId}`)).filter(t => t.IntegrationUrl === integrationUrl);
    if (matches.length > 1) throw new Error("Duplicate Bloomerang transactions require manual review");
    return matches[0];
  }, () => api<Remote>("/transaction", {
    AccountId: accountId, Date: new Date(payment.created * 1000).toISOString().slice(0, 10),
    Amount: payment.amount_received / 100, Method: "None", IntegrationUrl: integrationUrl,
    Designations: [{
      Type: "Donation", Amount: payment.amount_received / 100,
      // Do not assume that spin purchases are tax deductible.
      NonDeductibleAmount: payment.amount_received / 100,
      FundId: positiveId(process.env.BLOOMERANG_FUND_ID), CampaignId: positiveId(process.env.BLOOMERANG_CAMPAIGN_ID),
      ...(positiveId(process.env.BLOOMERANG_APPEAL_ID) ? { AppealId: positiveId(process.env.BLOOMERANG_APPEAL_ID) } : {}),
      Note: `Spin4Chinuch: ${spins} spins. Stripe payment ${payment.id}. Processed externally by Stripe.`,
      AcknowledgementStatus: "DoNotAcknowledge",
    }],
    // No WalletItemId: this records the payment without charging the donor again.
  }));
  if (charge.refunded) {
    await once(`refund:${payment.id}`, async () => {
      const refunds = await list(`/refunds?transactionId=${transactionId}`);
      if (refunds.length > 1) throw new Error("Multiple Bloomerang refunds require review");
      return refunds[0];
    }, () => api<Remote>("/refund", {
      TransactionId: transactionId, RunProcessorRefund: false,
      Note: `Full refund already processed by Stripe for ${payment.id}.`,
    }));
  }
  return { status: charge.refunded ? "refunded" as const : "synced" as const, constituentId: accountId, transactionId };
}
