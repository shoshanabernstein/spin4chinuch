import { NextResponse } from "next/server";
import { getRequestUser, supabaseAdmin } from "@/lib/server/supabase";

/** The signed-in player's prizes, newest first, marking the ones that have a gift-card PDF. */
export async function GET(req: Request) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const wins = await supabaseAdmin
    .from("wins")
    .select("id,prize,sponsor_name,status,created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (wins.error) return NextResponse.json({ error: "Your prizes could not be loaded." }, { status: 503 });

  const ids = (wins.data ?? []).map((win) => win.id);
  const cards = ids.length
    ? await supabaseAdmin.from("prize_gift_cards").select("win_id").in("win_id", ids)
    : { data: [], error: null };
  if (cards.error) return NextResponse.json({ error: "Your prizes could not be loaded." }, { status: 503 });
  const withPdf = new Set((cards.data ?? []).map((card) => card.win_id));

  const prizes = (wins.data ?? []).map((win) => ({
    id: win.id,
    prize: win.prize,
    sponsor: win.sponsor_name,
    wonAt: win.created_at,
    // Staff mark prizes Pending, Fulfilled or Cancelled; players see Fulfilled as "Delivered".
    status: win.status === "Fulfilled" ? "Delivered" : win.status === "Cancelled" ? "Cancelled" : "Pending",
    hasPdf: withPdf.has(win.id),
  }));
  return NextResponse.json({ prizes }, { headers: { "Cache-Control": "private, no-store" } });
}
