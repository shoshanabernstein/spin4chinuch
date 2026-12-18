import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/server/supabase";
import { verifyUnsubscribe } from "@/lib/server/unsubscribe";

// POST: the unsubscribe page's button, and mail apps' built-in one-click "Unsubscribe".
export async function POST(req: Request) {
  const url = new URL(req.url);
  let e = url.searchParams.get("e");
  let t = url.searchParams.get("t");
  if (!e || !t) {
    const body = await req.json().catch(() => null);
    e = typeof body?.e === "string" ? body.e : null;
    t = typeof body?.t === "string" ? body.t : null;
  }
  const email = verifyUnsubscribe(e, t);
  if (!email) return NextResponse.json({ error: "This unsubscribe link isn't valid." }, { status: 400 });
  const { error } = await supabaseAdmin.rpc("unsubscribe_email", { p_email: email });
  if (error) {
    console.error("Unsubscribe failed", error);
    return NextResponse.json({ error: "We couldn't unsubscribe you just now. Please try again." }, { status: 503 });
  }
  return NextResponse.json({ unsubscribed: true });
}

// GET: someone opened the one-click address in a browser; show the normal page.
export async function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/unsubscribe${url.search}`, url.origin));
}
