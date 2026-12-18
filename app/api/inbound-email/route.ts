import { NextResponse } from "next/server";
import { Resend } from "resend";
import { supabaseAdmin } from "@/lib/server/supabase";

// Email sent to any address @spinforchinuchyehudi.com (such as replies to info@) reaches Resend,
// which calls this address. We forward the message, attachments included, to the campaign Gmail.
const FORWARD_TO = "spinforchinuchyehudi@gmail.com";
const FORWARD_FROM = "Spin for Chinuch Yehudi <info@spinforchinuchyehudi.com>";

export async function POST(req: Request) {
  const apiKey = process.env.RESEND_API_KEY;
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  if (!apiKey || !webhookSecret) {
    console.error("Inbound email is not configured");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const resend = new Resend(apiKey);
  const payload = await req.text();
  let event;
  try {
    // Rejects anything that wasn't signed by Resend.
    event = resend.webhooks.verify({
      payload,
      headers: {
        id: req.headers.get("svix-id") ?? req.headers.get("webhook-id") ?? "",
        timestamp: req.headers.get("svix-timestamp") ?? req.headers.get("webhook-timestamp") ?? "",
        signature: req.headers.get("svix-signature") ?? req.headers.get("webhook-signature") ?? "",
      },
      webhookSecret,
    });
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  if (event.type === "email.bounced") {
    // An invite to an address that doesn't exist: take back the inviter's $2.
    const { data: matched, error: reverseError } = await supabaseAdmin.rpc("reverse_bounced_referral", { p_email_id: event.data.email_id });
    if (reverseError) {
      console.error("Bounced referral reversal failed", event.data.email_id, reverseError);
      return NextResponse.json({ error: "Reversal failed" }, { status: 503 });
    }
    // A bounce can arrive before the invite is recorded; an error status makes Resend try again later.
    if (!matched && event.data.tags?.kind === "referral") return NextResponse.json({ error: "Invite not recorded yet" }, { status: 409 });
    return NextResponse.json({ reversed: matched === true });
  }

  if (event.type !== "email.received") return NextResponse.json({ ignored: event.type });

  const { error } = await resend.emails.receiving.forward(
    { emailId: event.data.email_id, to: FORWARD_TO, from: FORWARD_FROM },
    // Resend may call more than once for the same email; this keeps it to one forward.
    { idempotencyKey: `inbound-forward/${event.data.email_id}` },
  );
  if (error) {
    console.error("Inbound email forward failed", event.data.email_id, error);
    // An error status makes Resend try again later.
    return NextResponse.json({ error: "Forward failed" }, { status: 502 });
  }
  return NextResponse.json({ forwarded: true });
}
