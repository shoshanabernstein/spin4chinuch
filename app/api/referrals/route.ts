import { NextResponse } from "next/server";
import { getRequestUser, supabaseAdmin } from "@/lib/server/supabase";
import { sendReferralEmail } from "@/lib/server/referral-email";

// Lists the signed-in user's referrals.
export async function GET(req: Request) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { data, error } = await supabaseAdmin
    .from("referrals")
    .select("id,email,created_at,claimed_at")
    .eq("referrer_id", user.id)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "Referrals are temporarily unavailable." }, { status: 503 });
  return NextResponse.json({ referrals: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

// Invites someone who has no account yet. The database rejects existing members,
// people already invited, and the user's own address.
export async function POST(req: Request) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Please sign in to refer a friend." }, { status: 401 });
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 200) : "";
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  // People who unsubscribed from invite emails can't be invited again.
  const { data: unsubscribed, error: unsubscribeError } = await supabaseAdmin.rpc("is_unsubscribed", { p_email: email });
  if (unsubscribeError) console.error("Unsubscribe check failed", unsubscribeError);
  if (unsubscribed === true) {
    return NextResponse.json({ error: "This person asked not to receive our emails, so we can't send them an invitation." }, { status: 409 });
  }

  const { data: referral, error } = await supabaseAdmin.rpc("create_referral", { p_referrer: user.id, p_email: email });
  if (error) {
    const known = error.code === "P0001";
    if (!known) console.error("Referral could not be created", error);
    return NextResponse.json({ error: known ? `${error.message}.` : "Referrals are temporarily unavailable." }, { status: known ? 409 : 503 });
  }

  try {
    const id = await sendReferralEmail(email, referral.referrer_name);
    // Records the email and gives the inviter their $2 (once per invite).
    const { error: creditError } = await supabaseAdmin.rpc("confirm_referral_sent", { p_id: referral.id, p_email_id: id });
    if (creditError) console.error("Referral $2 credit failed", referral.id, creditError);
  } catch (sendError) {
    console.error("Referral email failed", sendError);
    // Free the address so it can be invited again, unless they already signed up.
    await supabaseAdmin.from("referrals").delete().eq("id", referral.id).is("claimed_by", null);
    return NextResponse.json({ error: "The invitation email couldn't be sent. Please try again." }, { status: 502 });
  }
  return NextResponse.json({ sent: true });
}
