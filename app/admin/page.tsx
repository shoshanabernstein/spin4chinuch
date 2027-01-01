"use client";

import { useEffect, useState } from "react";
import { CircleDashed, DollarSign, FileText, Gift, Percent, Shield, Ticket, Trophy, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import ActionCard from "@/components/ui/ActionCard";
import StatCard from "@/components/ui/StatCard";

type AdminStats = {
  users: number;
  purchasedSpins: number | null;
  totalSpentCents: number | null;
  activePrizes: number;
  remainingPrizes: number | null;
  winners: number;
};

async function loadPaymentTotals() {
  const pageSize = 1000;
  let total = 0;
  let totalSpentCents = 0;
  // Read every payment, including purchases beyond Supabase's row limit.
  for (let offset = 0; ;) {
    const { data, error, count } = await supabase
      .from("payment_logs")
      .select("spins,amount", { count: "exact" })
      .order("payment_intent_id")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    total += (data ?? []).reduce((sum, payment) => sum + payment.spins, 0);
    totalSpentCents += (data ?? []).reduce((sum, payment) => sum + payment.amount, 0);
    offset += data?.length ?? 0;
    if (!data?.length || (count !== null && offset >= count)) return { purchasedSpins: total, totalSpentCents };
  }
}

export default function AdminPage() {
  const [stats, setStats] = useState<AdminStats>({ users: 0, purchasedSpins: 0, totalSpentCents: 0, activePrizes: 0, remainingPrizes: null, winners: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      const [users, paymentTotals, activePrizes, winners, remainingPrizes] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        loadPaymentTotals().catch(() => null),
        supabase.from("prizes").select("id", { count: "exact", head: true }).eq("active", true),
        supabase.from("wins").select("id", { count: "exact", head: true }),
        fetch("/api/prizes", { cache: "no-store" }).then(async (response) => {
          if (!response.ok) throw new Error("Unable to load remaining prizes");
          const data: { prizes: { quantity: number }[] } = await response.json();
          return data.prizes.reduce((sum, prize) => sum + Math.max(0, prize.quantity), 0);
        }).catch(() => null),
      ]);
      setStats({
        users: users.count ?? 0,
        purchasedSpins: paymentTotals?.purchasedSpins ?? null,
        totalSpentCents: paymentTotals?.totalSpentCents ?? null,
        activePrizes: activePrizes.count ?? 0,
        remainingPrizes,
        winners: winners.count ?? 0,
      });
      setLoading(false);
    }
    void loadStats();
  }, []);

  return (
    <main className="app-page">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-blue-200/30 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-yellow-200/20 blur-3xl" />
      </div>
      <div className="app-container">
        <section className="page-hero">
          <div className="absolute right-0 top-0 h-full w-72 bg-[url('/wheel-watermark.png')] bg-contain bg-right bg-no-repeat opacity-[0.06]" />
          <div className="relative">
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#4267A8]">Administration</p>
            <h1 className="mt-1 text-4xl font-black text-[#142A52]">Admin Dashboard</h1>
            <p className="mt-2 max-w-2xl text-slate-500">Manage users, prizes, wheel outcomes, and winners from one place.</p>
          </div>
        </section>

        <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy={loading}>
          <StatCard label="Registered Users" value={loading ? "—" : stats.users} icon={<Users />} />
          <StatCard label="Spins Purchased" value={loading ? "—" : stats.purchasedSpins ?? "Unavailable"} icon={<Ticket />} />
          <StatCard label="Total Spent" value={loading ? "—" : stats.totalSpentCents === null ? "Unavailable" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(stats.totalSpentCents / 100)} icon={<DollarSign />} />
          <StatCard label="Active Prizes" value={loading ? "—" : stats.activePrizes} icon={<Trophy />} />
          <StatCard label="Prizes Left" value={loading ? "—" : stats.remainingPrizes ?? "Unavailable"} icon={<Gift />} />
          <StatCard label="Recorded Wins" value={loading ? "—" : stats.winners} icon={<Ticket />} />
        </section>

        <section className="grid gap-5 lg:grid-cols-2">
          <ActionCard title="Users" description="Manage roles, spin balances, and account access." buttonText="Manage Users" href="/admin/users" icon={<Shield size={28} />} />
          <ActionCard title="Prizes" description="Create, edit, archive, and restore fundraiser prizes." buttonText="Manage Prizes" href="/admin/prizes" icon={<Gift size={28} />} />
          <ActionCard title="Wheel Outcomes" description="Control wheel labels, prize links, weights, and availability." buttonText="Manage Outcomes" href="/admin/outcomes" icon={<CircleDashed size={28} />} />
          <ActionCard title="Winners" description="Review winner history and fulfillment information." buttonText="View Winners" href="/admin/winners" icon={<Trophy size={28} />} />
          <ActionCard title="Tax Receipts" description="Send donation receipts to prize vendors and supporters." buttonText="Tax Receipts" href="/admin/tax-receipts" icon={<FileText size={28} />} />
          <ActionCard title="Promo Codes" description="Make one-time percent-off codes and email them to supporters." buttonText="Promo Codes" href="/admin/promo-codes" icon={<Percent size={28} />} />
          <ActionCard title="Bloomerang" description="Import donor purchases and review CRM sync results." buttonText="Manage Sync" href="/admin/bloomerang" icon={<Users size={28} />} />
        </section>
      </div>
    </main>
  );
}
