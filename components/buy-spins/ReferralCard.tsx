"use client";

import { FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import fun from "./BuySpinsFun.module.css";

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Please sign in to refer a friend.");
  return { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };
}

/** "Refer a friend": the user gets $2 per invite sent, the friend $10 at sign-up, and the user a free spin when the friend first buys. */
export default function ReferralCard({ onInvited, titleId = "refer-title", practice = false }: { onInvited?: () => void | Promise<void>; titleId?: string; practice?: boolean } = {}) {
  const { user } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  // After an invite goes out, a pop-up tells them their $2 is in (who it went to, and whether it was practice).
  const [reward, setReward] = useState<{ to: string; practice: boolean } | null>(null);

  useEffect(() => {
    if (!reward) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setReward(null);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [reward]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (practice) {
      // Practice mode: pretend it worked; no email, no $2.
      setSending(true);
      await new Promise((resolve) => setTimeout(resolve, 700));
      setReward({ to: email.trim(), practice: true });
      setEmail("");
      setSending(false);
      return;
    }
    if (!user) {
      toast("Please sign in first, then send your invite.");
      router.push("/login?redirect=/buy-spins");
      return;
    }
    setSending(true);
    try {
      const response = await fetch("/api/referrals", { method: "POST", headers: await authHeaders(), body: JSON.stringify({ email }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The invitation couldn't be sent.");
      setReward({ to: email.trim(), practice: false });
      setEmail("");
      if (onInvited) await onInvited(); else window.dispatchEvent(new Event("discount-balance-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The invitation couldn't be sent.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-labelledby={titleId} className="relative overflow-hidden rounded-[28px] border border-[#E7C96D]/40 bg-gradient-to-br from-[#10274a] via-[#17355f] to-[#1f4478] p-6 shadow-[0_20px_50px_rgba(16,39,74,.2)] sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border-[28px] border-[#E7C96D]/10" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-[#E7C96D]/10 blur-3xl" />
      <div className="relative flex items-start gap-4">
        <div>
          <h2 id={titleId} className="text-2xl font-extrabold tracking-[-.03em] text-white">Refer a <span className="text-[#F0D47F]">friend</span></h2>
          <p className="mt-2 max-w-3xl text-[#DBE7F5] [&_b]:text-[#F0D47F]">Share the fun! Invite a friend to Spin for Chinuch Yehudi. They&apos;ll get <b>$10 off</b> when they sign up, and you&apos;ll get <b>$2 off</b> your next spins for every friend you invite. Plus, when they purchase a spin, you get a <b>free spin</b>. Thank you for spreading the word!</p>
        </div>
      </div>

      <>
          <form onSubmit={send} className="relative mt-5 flex flex-col gap-3 sm:flex-row">
            <label htmlFor={`${titleId}-email`} className="sr-only">Friend&apos;s email</label>
            <input id={`${titleId}-email`} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Friend's email address" className="min-w-0 flex-1 rounded-full border border-white/20 bg-white px-5 py-3 text-[#142A52] outline-none focus:border-[#E7C96D] focus:ring-4 focus:ring-[#E7C96D]/30" />
            <button type="submit" disabled={sending || !email.trim()} className={`${fun.shine} flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#C9A44D] to-[#E7C96D] px-6 py-3 font-bold text-[#142A52] shadow transition hover:brightness-110 disabled:opacity-60`}>
              <Send size={18} aria-hidden="true" /> {sending ? "Sending…" : "Send invite"}
            </button>
          </form>
          <p className="relative mt-2 text-xs text-[#9DBFDF]">Only for people who don&apos;t have an account yet. We&apos;ll email them from Spin for Chinuch Yehudi.</p>
      </>
      {reward && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="referral-reward-title">
          <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-[#071628]/70 backdrop-blur-sm" onClick={() => setReward(null)} />
          <div className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-[#E7C96D]/50 bg-gradient-to-br from-[#10274a] via-[#17355f] to-[#1f4478] p-7 text-center shadow-[0_30px_80px_rgba(0,0,0,.5)]">
            <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full border-[22px] border-[#E7C96D]/10" />
            <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-[#F5DE98] via-[#E7C96D] to-[#B8892E] text-3xl font-black text-[#142A52] shadow-[0_10px_30px_rgba(231,201,109,.35),inset_0_2px_4px_rgba(255,255,255,.6)]">$2</div>
            {reward.practice && <p className="relative mt-4 text-xs font-bold uppercase tracking-[.12em] text-[#9DBFDF]">Practice only, nothing was sent</p>}
            <h2 id="referral-reward-title" className="relative mt-4 text-2xl font-extrabold tracking-[-.02em] text-white">You got <span className="text-[#F0D47F]">$2 off!</span></h2>
            <p className="relative mt-3 text-[#DBE7F5]">Your invitation to <b className="break-all text-white">{reward.to}</b> {reward.practice ? "would be sent" : "was sent"}. {reward.practice ? "$2 would be" : "$2 was"} added to your account and {reward.practice ? "would come" : "comes"} off your next order.</p>
            <p className="relative mt-2 text-sm text-[#9DBFDF]">When they buy their first spins, you also get a free spin.</p>
            <button type="button" autoFocus onClick={() => setReward(null)} className={`${fun.shine} relative mt-6 w-full rounded-full bg-gradient-to-r from-[#C9A44D] to-[#E7C96D] px-6 py-3 font-bold text-[#142A52] shadow transition hover:brightness-110`}>Great!</button>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
