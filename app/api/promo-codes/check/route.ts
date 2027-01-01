import { NextResponse } from "next/server";
import { getRequestUser, supabaseAdmin } from "@/lib/server/supabase";

/** The "Apply" button on Buy Spins: is this code usable by the signed-in person, and for what percent? */
export async function POST(req: Request) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Please sign in to use a promo code." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { code?: unknown };
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!/^SPIN-[A-Z0-9]{5}$/.test(code)) {
    return NextResponse.json({ error: "Promo codes look like SPIN-AB2CD. Check the code and try again." }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin.rpc("check_promo_code", { p_code: code, p_user_id: user.id });
  if (error) {
    if (error.message.startsWith("Promo: ")) return NextResponse.json({ error: error.message.slice(7) }, { status: 400 });
    console.error("Promo check failed", error);
    return NextResponse.json({ error: "Unable to check that code right now. Please try again." }, { status: 500 });
  }
  return NextResponse.json(data);
}
