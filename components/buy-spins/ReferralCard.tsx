"use client";

import { FormEvent, useState } from "react";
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

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (practice) {
      // Practice mode: pretend it worked; no email, no $2.
      setSending(true);
      await new Promise((resolve) => setTimeout(resolve, 700));
      toast.success(`Practice only: an invitation would go to ${email.trim()}, and $2 would come off your order. Nothing was sent.`);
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
      toast.success(`Invitation sent to ${email.trim()}! $2 was added to your account, and you'll get a free spin when they buy.`);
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
    </section>
  );
}
