import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/admin";
import { supabaseAdmin } from "@/lib/server/supabase";
import { newPromoCode, normalizeEmail, sendPromoEmails, type PromoRow } from "@/lib/server/promo-codes";

const MAX_PER_BATCH = 200;
const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const COLUMNS = "id,code,email,percent,expires_at,batch_name,note,active,created_at,emailed_at,used_at,saved_cents";

/** End of the chosen day in New York time, as an ISO timestamp. */
function endOfDayNewYork(date: string) {
  // Try both possible offsets (EST -05:00 / EDT -04:00) and keep the one that is still that date in New York.
  for (const offset of ["-05:00", "-04:00"]) {
    const t = new Date(`${date}T23:59:59${offset}`);
    const ny = t.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    if (ny === date) return t.toISOString();
  }
  return new Date(`${date}T23:59:59-05:00`).toISOString();
}

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { data, error } = await supabaseAdmin.from("promo_codes").select(COLUMNS).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(2000);
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return NextResponse.json({ codes: [], notSetUp: true });
    return NextResponse.json({ error: "Unable to load promo codes." }, { status: 500 });
  }
  return NextResponse.json({ codes: data });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await req.json().catch(() => ({}))) as { percent?: unknown; expiresOn?: unknown; batchName?: unknown; note?: unknown; emails?: unknown; send?: unknown };

  const percent = Number(body.percent);
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) return NextResponse.json({ error: "Percent off must be a whole number from 1 to 100." }, { status: 400 });
  const expiresOn = typeof body.expiresOn === "string" ? body.expiresOn : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) return NextResponse.json({ error: "Choose the last day the codes work." }, { status: 400 });
  const expiresAt = endOfDayNewYork(expiresOn);
  if (new Date(expiresAt) < new Date()) return NextResponse.json({ error: "The last day can't be in the past." }, { status: 400 });
  const batchName = typeof body.batchName === "string" ? body.batchName.trim().slice(0, 100) || null : null;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 1500) || null : null;
  const send = body.send !== false;

  const raw = typeof body.emails === "string" ? body.emails : "";
  const seen = new Set<string>();
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const email = part.trim().replace(/^<|>$/g, "");
    if (!email) continue;
    if (!EMAIL_PATTERN.test(email)) { invalid.push(email); continue; }
    const key = normalizeEmail(email);
    if (seen.has(key)) continue;
    seen.add(key);
    emails.push(email);
  }
  if (invalid.length) return NextResponse.json({ error: `These don't look like email addresses: ${invalid.slice(0, 5).join(", ")}` }, { status: 400 });
  if (!emails.length) return NextResponse.json({ error: "Add at least one email address." }, { status: 400 });
  if (emails.length > MAX_PER_BATCH) return NextResponse.json({ error: `Please send at most ${MAX_PER_BATCH} codes at a time.` }, { status: 400 });

  // People who unsubscribed don't get a code or an email.
  const skipped: string[] = [];
  const keep: string[] = [];
  for (const email of emails) {
    const { data: unsubscribed, error } = await supabaseAdmin.rpc("is_unsubscribed", { p_email: email });
    if (error) return NextResponse.json({ error: "Unable to check the unsubscribe list." }, { status: 500 });
    if (unsubscribed) skipped.push(email); else keep.push(email);
  }
  if (!keep.length) return NextResponse.json({ error: "Everyone on this list has unsubscribed from our emails.", skipped }, { status: 400 });

  // Insert, retrying the rare code that is already taken.
  let rows: PromoRow[] = [];
  for (let attempt = 0; attempt < 5 && !rows.length; attempt++) {
    const { data, error } = await supabaseAdmin.from("promo_codes").insert(keep.map(email => ({
      code: newPromoCode(), email, email_key: normalizeEmail(email), percent, expires_at: expiresAt, batch_name: batchName, note,
    }))).select("id,code,email,percent,expires_at,note");
    if (!error) rows = data as PromoRow[];
    else if (error.code !== "23505") {
      console.error("Promo code insert failed", error);
      return NextResponse.json({ error: error.code === "42P01" || error.code === "PGRST205" ? "Promo codes aren't set up in the database yet." : "Unable to create the codes." }, { status: 500 });
    }
  }
  if (!rows.length) return NextResponse.json({ error: "Unable to create the codes. Please try again." }, { status: 500 });

  let emailed = 0;
  let emailError = "";
  if (send) {
    try {
      const sent = await sendPromoEmails(rows);
      const now = new Date().toISOString();
      for (const [id, emailId] of sent) {
        await supabaseAdmin.from("promo_codes").update({ emailed_at: now, email_id: emailId }).eq("id", id);
      }
      emailed = sent.size;
    } catch (error) {
      console.error("Promo email send failed", error);
      emailError = "The codes were made, but the emails didn't go out. Use Resend in the list below to try again.";
    }
  }
  return NextResponse.json({ created: rows.length, emailed, skipped, emailError });
}

export async function PATCH(req: Request) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
  const id = Number(body.id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Missing code." }, { status: 400 });
  const { data: row, error } = await supabaseAdmin.from("promo_codes").select("id,code,email,percent,expires_at,note,active,used_at").eq("id", id).maybeSingle();
  if (error || !row) return NextResponse.json({ error: "Code not found." }, { status: 404 });

  if (body.action === "disable" || body.action === "enable") {
    const { error: updateError } = await supabaseAdmin.from("promo_codes").update({ active: body.action === "enable" }).eq("id", id);
    if (updateError) return NextResponse.json({ error: "Unable to update the code." }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "resend") {
    if (!row.active) return NextResponse.json({ error: "Turn this code back on before resending it." }, { status: 400 });
    if (row.used_at) return NextResponse.json({ error: "This code was already used." }, { status: 400 });
    const { data: unsubscribed } = await supabaseAdmin.rpc("is_unsubscribed", { p_email: row.email });
    if (unsubscribed) return NextResponse.json({ error: "This person unsubscribed from our emails." }, { status: 400 });
    try {
      const sent = await sendPromoEmails([row as PromoRow]);
      const emailId = sent.get(id);
      if (!emailId) throw new Error("not sent");
      await supabaseAdmin.from("promo_codes").update({ emailed_at: new Date().toISOString(), email_id: emailId }).eq("id", id);
    } catch (sendError) {
      console.error("Promo resend failed", sendError);
      return NextResponse.json({ error: "The email didn't go out. Please try again." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
