import { Resend } from "resend";
import { supabaseAdmin } from "@/lib/server/supabase";
import { referralRewardEmailContent } from "@/lib/server/referral-reward-content";

const FROM = "Spin for Chinuch Yehudi <info@spinforchinuchyehudi.com>";
const REPLY_TO = "info@spinforchinuchyehudi.com"; // Forwarded to the campaign Gmail by /api/inbound-email.
// Resend keeps idempotency keys for 24 hours; only email rewards granted within that window.
const SEND_WINDOW_MS = 23 * 60 * 60 * 1000;

/**
 * After a purchase settles, emails the person who invited the buyer if the
 * database just gave them their free referral spin. Safe to call more than once
 * (the webhook and the return page both settle): the Resend idempotency key
 * makes repeat calls return the same email instead of sending another.
 */
export async function sendReferralRewardEmail(buyerId: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  const { data: referral, error } = await supabaseAdmin.from("referrals")
    .select("id,referrer_id,purchase_rewarded_at")
    .eq("claimed_by", buyerId)
    .not("purchase_rewarded_at", "is", null)
    .maybeSingle();
  if (error) throw new Error(`Referral reward lookup failed: ${error.message}`);
  if (!referral?.purchase_rewarded_at) return null;
  if (Date.now() - new Date(referral.purchase_rewarded_at).getTime() > SEND_WINDOW_MS) return null;

  const { data: people, error: peopleError } = await supabaseAdmin.from("profiles")
    .select("id,email,first_name,last_name")
    .in("id", [referral.referrer_id, buyerId]);
  if (peopleError) throw new Error(`Referral reward people lookup failed: ${peopleError.message}`);
  const referrer = people?.find((person) => person.id === referral.referrer_id);
  const buyer = people?.find((person) => person.id === buyerId);
  if (!referrer?.email) return null;

  const friendName = [buyer?.first_name, buyer?.last_name].filter((part) => part?.trim()).join(" ");
  const { subject, text, html } = referralRewardEmailContent(referrer.first_name ?? "", friendName);
  const { data, error: sendError } = await new Resend(apiKey).emails.send(
    { from: FROM, to: referrer.email, replyTo: REPLY_TO, subject, text, html },
    { idempotencyKey: `referral-reward/${referral.id}` },
  );
  if (sendError || !data?.id) throw new Error(sendError?.message || "The free spin email was not confirmed");
  return data.id;
}
