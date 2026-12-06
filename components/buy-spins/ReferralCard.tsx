"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Gift, Send } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";

type Referral = { id: number; email: string; created_at: string; claimed_at: string | null };

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Please sign in to refer a friend.");
  return { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };
}

/** "Refer a friend": the friend gets $10 off when they sign up, and the user gets $2. */
export default function ReferralCard() {
  const { user, loading: authLoading } = useAuth();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [referrals, setReferrals] = useState<Referral[]>([]);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const response = await fetch("/api/referrals", { headers: await authHeaders(), cache: "no-store" });
      if (response.ok) setReferrals((await response.json()).referrals);
    } catch {
      // The list is optional; the form still works.
    }
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    try {
      const response = await fetch("/api/referrals", { method: "POST", headers: await authHeaders(), body: JSON.stringify({ email }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The invitation couldn't be sent.");
      toast.success(`Invitation sent to ${email.trim()}! You'll get $2 off when they sign up.`);
      setEmail("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The invitation couldn't be sent.");
    } finally {
      setSending(false);
    }
  }

  const joined = referrals.filter((referral) => referral.claimed_at).length;

  return (
    <section aria-labelledby="refer-title" className="rounded-[28px] border border-[#DFE7F2] bg-white p-6 shadow-[0_12px_40px_rgba(20,42,82,.07)] sm:p-8">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#E6D8B2] bg-[#FFF8E5] text-[#A38232]"><Gift className="h-6 w-6" strokeWidth={1.6} /></span>
        <div>
          <h2 id="refer-title" className="text-2xl font-extrabold tracking-[-.03em] text-[#142A52]">Refer a friend</h2>
          <p className="mt-1 text-slate-600">Invite someone new to Spin for Chinuch Yehudi. They get <b>$10 off</b> when they sign up, and you get <b>$2 off</b> your next spins.</p>
        </div>
      </div>

      {authLoading ? null : !user ? (
        <p className="mt-5 text-slate-600"><Link href="/login?redirect=/buy-spins" className="font-bold text-[#2F6ED8] underline">Sign in</Link> to refer a friend.</p>
      ) : (
        <>
          <form onSubmit={send} className="mt-5 flex flex-col gap-3 sm:flex-row">
            <label htmlFor="refer-email" className="sr-only">Friend&apos;s email</label>
            <input id="refer-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Friend's email address" className="min-w-0 flex-1 rounded-full border border-slate-300 px-5 py-3 outline-none focus:border-[#2F6ED8] focus:ring-4 focus:ring-blue-100" />
            <button type="submit" disabled={sending || !email.trim()} className="flex items-center justify-center gap-2 rounded-full bg-[#2F6ED8] px-6 py-3 font-bold text-white shadow transition hover:bg-[#255bb5] disabled:opacity-50">
              <Send size={18} aria-hidden="true" /> {sending ? "Sending…" : "Send invite"}
            </button>
          </form>
          <p className="mt-2 text-xs text-slate-500">Only for people who don&apos;t have an account yet. We&apos;ll email them from Spin for Chinuch Yehudi.</p>

          {referrals.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="text-sm font-bold text-[#142A52]">Your invites · {joined} joined{joined ? ` · $${joined * 2} earned` : ""}</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {referrals.map((referral) => (
                  <li key={referral.id} className="flex items-center justify-between gap-3">
                    <span className="truncate text-slate-600">{referral.email}</span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${referral.claimed_at ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-500"}`}>{referral.claimed_at ? "Joined · +$2" : "Invited"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
