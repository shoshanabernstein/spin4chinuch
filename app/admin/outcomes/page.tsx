"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { supabase } from "@/lib/supabase";
import { discountSlice } from "@/lib/discount-slices";

type Prize = { id: number; name: string; active: boolean; quantity: number };
type Outcome = {
  id: number;
  label: string;
  type: "prize" | "loss";
  prize_id: number | null;
  probability: number;
  active: boolean;
};

type Pool = { remaining: number; limit: number; entries: { outcomeId: number; initial: number; remaining: number }[] };

export default function OutcomesAdminPage() {
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [label, setLabel] = useState("");
  const [type, setType] = useState<"prize" | "loss">("loss");
  const [prizeId, setPrizeId] = useState("");
  const [probability, setProbability] = useState(1);
  const [pool, setPool] = useState<Pool | null>(null);
  const [poolChecked, setPoolChecked] = useState(false);
  const [totalDraft, setTotalDraft] = useState<string | null>(null);
  const [savingAdjust, setSavingAdjust] = useState(false);

  async function load() {
    setPoolChecked(false);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch("/api/admin/spin-pool", { cache: "no-store", headers: { Authorization: `Bearer ${session?.access_token}` } });
      if (!response.ok) throw new Error("Unable to check drawing mode");
      setPool((await response.json()).pool);
      setPoolChecked(true);
    } catch {
      toast.error("Drawing mode could not be checked. Editing is temporarily disabled.");
    }
    const [outcomeResult, prizeResult] = await Promise.all([
      supabase.from("wheel_outcomes").select("*").order("id"),
      supabase.from("prizes").select("id,name,active,quantity").order("name"),
    ]);

    if (outcomeResult.error) toast.error(outcomeResult.error.message);
    if (prizeResult.error) toast.error(prizeResult.error.message);
    setOutcomes(((outcomeResult.data as Outcome[] | null) ?? []).filter(
      (outcome) => !(outcome.type === "loss" && outcome.prize_id === null && outcome.label.trim().toLowerCase() === "spin again")
    ));
    setPrizes((prizeResult.data as Prize[] | null) ?? []);
  }

  useEffect(() => { void load(); }, []);

  async function saveTotal() {
    if (totalDraft === null || !pool) return;
    const total = Number(totalDraft);
    if (totalDraft.trim() === "" || !Number.isInteger(total) || total < 0) {
      toast.error("Enter a whole number of 0 or more.");
      return;
    }
    const delta = total - pool.limit;
    if (delta === 0) { setTotalDraft(null); return; }
    const effect = delta > 0
      ? `This adds ${delta} "Try Again" results, so prizes come up a little less often per spin.`
      : `This removes ${-delta} "Try Again" results, so prizes come up a little more often per spin.`;
    if (!window.confirm(`Change the total spins for the campaign from ${pool.limit} to ${total}?\n\n${effect} The number of prizes stays the same.`)) return;
    setSavingAdjust(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch("/api/admin/spin-pool", {
        method: "POST",
        headers: { Authorization: `Bearer ${session?.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ total }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to change the total.");
      toast.success(`Total spins for the campaign: ${data.pool.limit}`);
      setTotalDraft(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to change the total.");
    } finally {
      setSavingAdjust(false);
    }
  }

  async function createOutcome() {
    if (!poolChecked || pool) return;
    const outcomeLabel = type === "prize"
      ? prizes.find((prize) => prize.id === Number(prizeId))?.name ?? ""
      : label.trim();
    if (type === "loss" && outcomeLabel.toLowerCase() === "spin again") {
      toast.error("Spin Again has been removed from the wheel.");
      return;
    }
    if (!outcomeLabel || !Number.isInteger(probability) || probability < 1) {
      toast.error("Enter a label and a positive whole-number weight.");
      return;
    }
    if (type === "prize" && !prizeId) {
      toast.error("Choose a prize for a prize outcome.");
      return;
    }

    const { error } = await supabase.from("wheel_outcomes").insert({
      label: outcomeLabel,
      type,
      prize_id: type === "prize" ? Number(prizeId) : null,
      probability,
      active: true,
    });
    if (error) return toast.error(error.message);

    setLabel("");
    setPrizeId("");
    setProbability(1);
    toast.success("Wheel outcome added.");
    await load();
  }

  async function updateOutcome(id: number, patch: Partial<Outcome>) {
    if (!poolChecked || pool) return;
    if (
      patch.probability !== undefined &&
      (!Number.isInteger(patch.probability) || patch.probability < 1)
    ) {
      toast.error("Weight must be a positive whole number.");
      await load();
      return;
    }
    const { error } = await supabase.from("wheel_outcomes").update(patch).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Wheel outcome updated.");
    await load();
  }

  const totalWeight = outcomes
    .filter((item) => item.active)
    .reduce((sum, item) => sum + item.probability, 0);
  // Discount slices ("$2 off" to "$5 off", or the older "?") have no results of their own:
  // 3 of every 4 non-prize draws land on one of them, split by each amount's share.
  const discountShare = (item: (typeof outcomes)[number]) => {
    if (!item.active || item.type !== "loss" || !pool?.entries.some(entry => entry.outcomeId === item.id && entry.initial === 0)) return null;
    return item.label === "?" ? 1 : discountSlice(item.label)?.share ?? null;
  };
  const hasDiscountSlices = outcomes.some(item => discountShare(item) !== null);
  const lossResults = pool?.entries.reduce((sum, entry) => sum +
    (outcomes.some(item => item.id === entry.outcomeId && item.type === "loss") ? entry.remaining : 0), 0) ?? 0;

  return (
    <div className="app-page">
      <div className="app-container max-w-6xl">
        <header className="page-hero flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.24em] text-[#4267A8]">Administration</p>
            <h1 className="mt-2 text-4xl font-black">Wheel outcomes</h1>
            <p className="mt-2 text-slate-500">{pool ? `${pool.remaining} of ${pool.limit} spins left in the campaign. Each spin uses one result.` : "Weights are relative. A weight of 2 is twice as likely as 1."}</p>
            {pool && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-blue-100 bg-white px-4 py-3">
                <span className="font-bold text-[#142A52]">Total spins for sale:</span>
                {totalDraft === null ? (
                  <>
                    <span className="text-lg font-black text-[#2F6ED8]">{pool.limit}</span>
                    <button type="button" onClick={() => setTotalDraft(String(pool.limit))} className="rounded-full border border-[#2F6ED8] px-4 py-1 text-sm font-bold text-[#2F6ED8] hover:bg-blue-50">Adjust</button>
                  </>
                ) : (
                  <>
                    <input autoFocus type="number" min={0} step={1} value={totalDraft} onChange={(event) => setTotalDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveTotal(); if (event.key === "Escape") setTotalDraft(null); }} className="w-28 rounded-lg border border-slate-300 px-3 py-1.5" aria-label="Total spins for sale" />
                    <button type="button" disabled={savingAdjust} onClick={() => void saveTotal()} className="rounded-full bg-[#2F6ED8] px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50">{savingAdjust ? "Saving…" : "Save"}</button>
                    <button type="button" disabled={savingAdjust} onClick={() => setTotalDraft(null)} className="text-sm font-bold text-slate-500 underline">Cancel</button>
                  </>
                )}
                <span className="w-full text-xs text-slate-500">Changing this adds or removes &quot;Try Again&quot; results. Prize amounts stay the same.</span>
              </div>
            )}
          </div>
          <Link href="/admin" className="rounded-full border border-slate-200 bg-white px-5 py-3 font-bold">Back to admin</Link>
          <button type="button" onClick={() => void load()} className="rounded-full border border-slate-200 bg-white px-5 py-3 font-bold">Refresh counts</button>
        </header>

        <fieldset disabled={!poolChecked || Boolean(pool)} className="grid gap-4 rounded-3xl border border-blue-100 bg-white p-6 shadow-lg disabled:opacity-50 md:grid-cols-5">
          <input value={type === "prize" ? prizes.find((prize) => prize.id === Number(prizeId))?.name ?? "" : label} disabled={type === "prize"} onChange={(event) => setLabel(event.target.value)} placeholder={type === "prize" ? "Uses the selected prize name" : "Wheel label"} className="rounded-xl border border-slate-300 px-4 py-3 disabled:bg-slate-100" />
          <select value={type} onChange={(event) => setType(event.target.value as "prize" | "loss")} className="rounded-xl border border-slate-300 px-4 py-3">
            <option value="loss">Non-winning</option>
            <option value="prize">Prize</option>
          </select>
          <select value={prizeId} disabled={type === "loss"} onChange={(event) => setPrizeId(event.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 disabled:bg-slate-100">
            <option value="">Select prize</option>
            {prizes.filter((prize) => prize.active && prize.quantity > 0).map((prize) => <option key={prize.id} value={prize.id}>{prize.name}</option>)}
          </select>
          <input type="number" min={1} step={1} value={probability} onChange={(event) => setProbability(Number(event.target.value))} className="rounded-xl border border-slate-300 px-4 py-3" />
          <button onClick={createOutcome} className="rounded-xl bg-[#2F6ED8] px-5 py-3 font-bold text-white">Add outcome</button>
        </fieldset>

        <section className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-lg">
          {outcomes.map((outcome) => {
            const entry = pool?.entries.find((entry) => entry.outcomeId === outcome.id);
            const share = discountShare(outcome);
            const visibleResults = hasDiscountSlices
              ? share !== null ? lossResults * 3 / 4 * share : outcome.type === "loss" ? (entry?.remaining ?? 0) / 4 : entry?.remaining ?? 0
              : entry?.remaining ?? 0;
            const chance = pool
              ? (pool.remaining > 0 ? (visibleResults / pool.remaining * 100).toFixed(2) : "0.00")
              : totalWeight > 0 && outcome.active
              ? ((outcome.probability / totalWeight) * 100).toFixed(1)
              : "0.0";
            return (
              <div key={outcome.id} className="grid gap-4 border-b border-slate-100 p-5 last:border-0 md:grid-cols-[1fr_120px_140px_110px] md:items-center">
                <div>
                  <p className="font-bold">{prizes.find((prize) => prize.id === outcome.prize_id)?.name ?? outcome.label}</p>
                  <p className="text-sm text-slate-500">{outcome.type === "prize" ? "Prize outcome" : "Non-winning outcome"} · {chance}% current share</p>
                </div>
                {pool ? <span className="text-sm font-semibold">{share !== null ? `${Math.round(share * 75)}% of non-prize draws` : `${entry?.remaining ?? 0} ${hasDiscountSlices && outcome.type === "loss" ? "base loss slots" : "results left"}`}</span> : <input disabled={!poolChecked} type="number" min={1} step={1} value={outcome.probability} onChange={(event) => setOutcomes((current) => current.map((item) => item.id === outcome.id ? { ...item, probability: Number(event.target.value) } : item))} onBlur={() => void updateOutcome(outcome.id, { probability: outcome.probability })} className="rounded-xl border border-slate-300 px-3 py-2" />}
                <button disabled={!poolChecked || Boolean(pool)} onClick={() => void updateOutcome(outcome.id, { active: !outcome.active })} className={`rounded-full px-4 py-2 text-sm font-bold ${outcome.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{outcome.active ? "Active" : "Inactive"}</button>
                <span className="text-right text-sm text-slate-400">ID {outcome.id}</span>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
