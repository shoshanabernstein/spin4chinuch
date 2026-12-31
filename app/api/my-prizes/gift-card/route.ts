import { NextResponse } from "next/server";
import { getRequestUser, supabaseAdmin } from "@/lib/server/supabase";
import { GIFT_CARD_BUCKET } from "@/lib/server/gift-cards";

/** Download the gift-card PDF for one of the signed-in player's own wins. */
export async function GET(req: Request) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const winId = Number(new URL(req.url).searchParams.get("win"));
  if (!Number.isSafeInteger(winId) || winId <= 0) return NextResponse.json({ error: "Invalid prize" }, { status: 400 });

  // Only the person who won it can download it.
  const win = await supabaseAdmin.from("wins").select("id,prize").eq("id", winId).eq("user_id", user.id).maybeSingle();
  if (win.error) return NextResponse.json({ error: "Your prize could not be loaded." }, { status: 503 });
  if (!win.data) return NextResponse.json({ error: "Prize not found" }, { status: 404 });

  const card = await supabaseAdmin.from("prize_gift_cards").select("storage_path").eq("win_id", winId).maybeSingle();
  if (card.error) return NextResponse.json({ error: "Your gift card could not be loaded." }, { status: 503 });
  if (!card.data) return NextResponse.json({ error: "This prize has no gift card PDF." }, { status: 404 });

  const file = await supabaseAdmin.storage.from(GIFT_CARD_BUCKET).download(card.data.storage_path);
  if (file.error || !file.data) return NextResponse.json({ error: "The PDF could not be downloaded. Please try again." }, { status: 503 });

  const name = `${win.data.prize}`.replace(/[^A-Za-z0-9 &'-]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "gift-card";
  return new Response(file.data, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
