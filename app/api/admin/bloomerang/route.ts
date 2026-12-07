import { NextResponse } from "next/server";
import Stripe from "stripe";
import { requireAdmin } from "@/lib/server/admin";
import { supabaseAdmin } from "@/lib/server/supabase";
import { bloomerangStatus, syncBloomerangPayment } from "@/lib/server/bloomerang";

export const maxDuration = 300;

export async function GET(req: Request) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return NextResponse.json({ error: admin.error }, { status: admin.status });
  return NextResponse.json(bloomerangStatus());
}

// Explicit, bounded backfill. The browser submits the next cursor after each batch.
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return NextResponse.json({ error: admin.error }, { status: admin.status });
  const status = bloomerangStatus();
  if (!status.enabled || !status.configured) return NextResponse.json({ error: "Configure and enable Bloomerang first." }, { status: 409 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const paymentId = body?.paymentId;
  const cursor = body?.cursor;
  if ((paymentId !== undefined && (typeof paymentId !== "string" || !/^pi_[A-Za-z0-9_]+$/.test(paymentId))) ||
      (cursor !== undefined && (typeof cursor !== "string" || !/^(pi_|free_)[A-Za-z0-9_-]+$/.test(cursor)))) {
    return NextResponse.json({ error: "Invalid payment ID or cursor" }, { status: 400 });
  }
  if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 });
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  let ids: string[];
  if (paymentId) ids = [paymentId];
  else {
    let query = supabaseAdmin.from("payment_logs").select("payment_intent_id")
      .like("payment_intent_id", "pi_%").order("payment_intent_id").limit(5);
    if (cursor) query = query.gt("payment_intent_id", cursor);
    const { data, error } = await query;
    if (error) return NextResponse.json({ error: "Unable to load purchases" }, { status: 500 });
    ids = (data ?? []).map(row => row.payment_intent_id);
  }
  const results = [];
  for (const id of ids) {
    try { results.push({ paymentId: id, ...await syncBloomerangPayment(stripe, id) }); }
    catch (error) {
      // Details stay in server logs; never return upstream donor payloads.
      console.error("Bloomerang import requires retry or review", id, error);
      results.push({ paymentId: id, status: "review_required" });
    }
  }
  return NextResponse.json({ results, nextCursor: !paymentId && ids.length === 5 ? ids.at(-1) : null });
}
