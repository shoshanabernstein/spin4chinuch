"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { supabase } from "@/lib/supabase";
import { promoEmailContent, promoEndLabel } from "@/lib/promo-email";

type PromoCode = {
  id: number; code: string; email: string; percent: number; expires_at: string; batch_name: string | null; note: string | null;
  active: boolean; created_at: string; emailed_at: string | null; used_at: string | null; saved_cents: number | null;
};

const IS_DEV = process.env.NODE_ENV === "development";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString();
const PRACTICE_CODES: PromoCode[] = [
  { id: 4, code: "SPIN-H7QK2", email: "rivka.levine@example.com", percent: 20, expires_at: day(14), batch_name: "Chanukah thank-you", note: null, active: true, created_at: day(-1), emailed_at: day(-1), used_at: day(0), saved_cents: 900 },
  { id: 3, code: "SPIN-M3XTP", email: "dovid.k@example.com", percent: 20, expires_at: day(14), batch_name: "Chanukah thank-you", note: null, active: true, created_at: day(-1), emailed_at: day(-1), used_at: null, saved_cents: null },
  { id: 2, code: "SPIN-B9RWE", email: "sarah.gold@example.com", percent: 20, expires_at: day(14), batch_name: "Chanukah thank-you", note: null, active: true, created_at: day(-1), emailed_at: null, used_at: null, saved_cents: null },
  { id: 1, code: "SPIN-Z4NCA", email: "yosef.adler@example.com", percent: 10, expires_at: day(-2), batch_name: "Board members", note: null, active: false, created_at: day(-20), emailed_at: day(-20), used_at: null, saved_cents: null },
];

async function promoRequest(init?: RequestInit) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Please sign in again.");
  const response = await fetch("/api/admin/promo-codes", { ...init, headers: { ...init?.headers, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Something went wrong.");
  return body;
}

function money(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
}

function defaultEndDate() {
  return new Date(Date.now() + 14 * 86400000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

function statusOf(code: PromoCode) {
  if (code.used_at) return { label: "Used", style: "bg-emerald-100 text-emerald-800" };
  if (!code.active) return { label: "Turned off", style: "bg-slate-200 text-slate-600" };
  if (new Date(code.expires_at) < new Date()) return { label: "Expired", style: "bg-amber-100 text-amber-800" };
  return { label: "Not used yet", style: "bg-blue-100 text-blue-800" };
}

function splitEmails(text: string) {
  return [...new Set(text.split(/[\s,;]+/).map(e => e.trim()).filter(Boolean).map(e => e.toLowerCase()))];
}

export default function PromoCodesPage() {
  const [practice, setPractice] = useState(false);
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notSetUp, setNotSetUp] = useState(false);
  const [percent, setPercent] = useState("20");
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [batchName, setBatchName] = useState("");
  const [emails, setEmails] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const body = await promoRequest();
    setCodes(body.codes);
    setNotSetUp(Boolean(body.notSetUp));
    setLoaded(true);
  }, []);

  useEffect(() => {
    const isPractice = IS_DEV && new URLSearchParams(window.location.search).has("practice");
    // Reading the URL has to wait until the page is in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPractice(isPractice);
    if (isPractice) {
      setCodes(PRACTICE_CODES);
      setLoaded(true);
      return;
    }
    load().catch(error => toast.error(error instanceof Error ? error.message : "Unable to load promo codes."));
  }, [load]);

  const emailList = useMemo(() => splitEmails(emails), [emails]);
  const percentNumber = Number(percent);
  const percentValid = Number.isInteger(percentNumber) && percentNumber >= 1 && percentNumber <= 100;
  const endIso = endDate ? new Date(`${endDate}T23:59:59-05:00`).toISOString() : new Date().toISOString();
  const preview = promoEmailContent({
    code: "SPIN-AB2CD", percent: percentValid ? percentNumber : 0, expiresAt: endIso, note,
    email: emailList[0] || "friend@example.com", unsubscribeUrl: "#",
  });

  const stats = useMemo(() => ({
    made: codes.length,
    emailed: codes.filter(c => c.emailed_at).length,
    used: codes.filter(c => c.used_at).length,
    saved: codes.reduce((sum, c) => sum + (c.saved_cents ?? 0), 0),
  }), [codes]);

  const shown = codes.filter(c => {
    const q = search.trim().toLowerCase();
    return !q || c.email.toLowerCase().includes(q) || c.code.toLowerCase().includes(q) || (c.batch_name ?? "").toLowerCase().includes(q);
  });

  async function create(send: boolean) {
    if (!percentValid) return toast.error("Percent off must be a whole number from 1 to 100.");
    if (!emailList.length) return toast.error("Add at least one email address.");
    if (send && !window.confirm(`Send ${emailList.length} email${emailList.length === 1 ? "" : "s"}, each with its own ${percentNumber}% off code?`)) return;
    if (practice) {
      toast.success(`Practice mode: ${emailList.length} code${emailList.length === 1 ? "" : "s"} would be ${send ? "made and emailed" : "made"}.`);
      return;
    }
    setBusy(true);
    try {
      const body = await promoRequest({ method: "POST", body: JSON.stringify({ percent: percentNumber, expiresOn: endDate, batchName, note, emails, send }) });
      const parts = [`${body.created} code${body.created === 1 ? "" : "s"} made`];
      if (send) parts.push(`${body.emailed} email${body.emailed === 1 ? "" : "s"} sent`);
      if (body.skipped?.length) parts.push(`${body.skipped.length} skipped (unsubscribed)`);
      toast.success(parts.join(", "));
      if (body.emailError) toast.error(body.emailError, { duration: 8000 });
      setEmails("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create the codes.");
    } finally {
      setBusy(false);
    }
  }

  async function act(code: PromoCode, action: "resend" | "disable" | "enable") {
    if (action === "resend" && !window.confirm(`Email ${code.code} to ${code.email} again?`)) return;
    if (action === "disable" && !window.confirm(`Turn off ${code.code}? ${code.email} won't be able to use it.`)) return;
    if (practice) return toast.success("Practice mode: nothing was changed.");
    setBusyRow(code.id);
    try {
      await promoRequest({ method: "PATCH", body: JSON.stringify({ id: code.id, action }) });
      toast.success(action === "resend" ? "Email sent." : action === "disable" ? "Code turned off." : "Code turned back on.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update the code.");
    } finally {
      setBusyRow(null);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied ${code}`);
    } catch {
      toast.error("Unable to copy. Select the code and copy it by hand.");
    }
  }

  const input = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-[#142A52] shadow-sm focus:border-[#2F6ED8] focus:outline-none focus:ring-2 focus:ring-[#2F6ED8]/20";

  return (
    <main className="app-page">
      <div className="app-container">
        <section className="page-hero">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#4267A8]">Administration</p>
              <h1 className="mt-1 text-4xl font-black">Promo Codes</h1>
              <p className="mt-2 text-slate-500">Give people their own one-time code for a percent off spins, and email it to them.</p>
            </div>
            <Link href="/admin" className="rounded-full border border-slate-200 px-5 py-3 text-center font-bold shadow-sm">Back to Admin</Link>
          </div>
        </section>

        {practice && <p className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 font-semibold text-amber-800">Practice mode: sample codes, nothing is saved or emailed.</p>}
        {notSetUp && <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3 font-semibold text-red-700">Promo codes aren&rsquo;t set up in the database yet.</p>}

        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-2xl font-black text-[#142A52]">Make new codes</h2>
          <p className="mt-1 text-slate-500">Each email address gets its own code. A code works once, only for the account with that email address.</p>

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            <label className="block font-bold text-[#142A52]">Percent off
              <div className="relative">
                <input type="number" min={1} max={100} value={percent} onChange={e => setPercent(e.target.value)} className={`${input} pr-10`} />
                <span className="pointer-events-none absolute right-4 top-1/2 mt-0.5 -translate-y-1/2 font-bold text-slate-400">%</span>
              </div>
            </label>
            <label className="block font-bold text-[#142A52]">Code works until
              <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className={input} />
            </label>
            <label className="block font-bold text-[#142A52]">Name for this group <span className="font-normal text-slate-400">(optional, just for you)</span>
              <input type="text" value={batchName} onChange={e => setBatchName(e.target.value)} placeholder="Chanukah thank-you" className={input} />
            </label>
          </div>

          <label className="mt-5 block font-bold text-[#142A52]">Email addresses <span className="font-normal text-slate-400">(one per line, or paste a list)</span>
            <textarea value={emails} onChange={e => setEmails(e.target.value)} rows={5} placeholder={"rivka@example.com\ndovid@example.com"} className={`${input} font-mono text-sm`} />
          </label>
          <p className="mt-1 text-sm text-slate-500">{emailList.length} address{emailList.length === 1 ? "" : "es"}. People who unsubscribed from our emails are skipped automatically.</p>

          <label className="mt-5 block font-bold text-[#142A52]">Personal note <span className="font-normal text-slate-400">(optional, shows at the top of the email)</span>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} placeholder="Thank you for supporting Chinuch Yehudi this year." className={input} />
          </label>

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => create(true)} className="rounded-full bg-[#2F6ED8] px-6 py-3 font-bold text-white shadow disabled:opacity-50">
              {busy ? "Working..." : `Make ${emailList.length || ""} code${emailList.length === 1 ? "" : "s"} and send emails`.replace("  ", " ")}
            </button>
            <button type="button" onClick={() => setShowPreview(v => !v)} className="rounded-full border border-slate-200 px-6 py-3 font-bold text-[#142A52] shadow-sm">
              {showPreview ? "Hide the email" : "Preview the email"}
            </button>
            <button type="button" disabled={busy} onClick={() => create(false)} className="rounded-full px-4 py-3 font-semibold text-slate-500 underline-offset-4 hover:underline disabled:opacity-50">
              Make codes without emailing
            </button>
          </div>

          {showPreview && (
            <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200">
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-sm">
                <p><span className="font-bold">Subject:</span> {preview.subject}</p>
                <p className="text-slate-500">From: Spin for Chinuch Yehudi &lt;info@spinforchinuchyehudi.com&gt; &middot; Each person sees their own code; SPIN-AB2CD is a sample.</p>
              </div>
              <div className="bg-white p-5" dangerouslySetInnerHTML={{ __html: preview.html }} />
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-black text-[#142A52]">Codes you&rsquo;ve made</h2>
              <p className="mt-1 text-slate-500">Who got a code, whether the email went out, and whether they used it.</p>
            </div>
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search email, code or group" className="w-full rounded-full border border-slate-200 px-4 py-2 sm:w-72" />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            {([["Codes made", stats.made], ["Emails sent", stats.emailed], ["Used", stats.used], ["Saved by donors", money(stats.saved)]] as const).map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-slate-50 px-4 py-3">
                <p className="text-sm font-semibold text-slate-500">{label}</p>
                <p className="text-2xl font-black text-[#142A52]">{value}</p>
              </div>
            ))}
          </div>

          {!loaded ? <p className="mt-6 text-slate-500">Loading...</p> : !shown.length ? (
            <p className="mt-6 text-slate-500">{codes.length ? "No codes match your search." : "No codes yet. Make some above."}</p>
          ) : (
            <div className="mt-6 divide-y divide-slate-100">
              {shown.map(code => {
                const status = statusOf(code);
                return (
                  <div key={code.id} className="grid gap-3 py-4 lg:grid-cols-[150px_1fr_auto_auto] lg:items-center">
                    <p className="font-mono text-lg font-bold tracking-wider text-[#142A52]">{code.code}</p>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#142A52]">{code.email}</p>
                      <p className="text-sm text-slate-500">
                        {code.percent}% off &middot; works until {promoEndLabel(code.expires_at)}
                        {code.batch_name ? <> &middot; {code.batch_name}</> : null}
                        {" "}&middot; {code.emailed_at ? `emailed ${shortDate(code.emailed_at)}` : "not emailed"}
                        {code.used_at ? <> &middot; used {shortDate(code.used_at)}, saved {money(code.saved_cents ?? 0)}</> : null}
                      </p>
                    </div>
                    <span className={`w-fit rounded-full px-3 py-1 text-sm font-bold ${status.style}`}>{status.label}</span>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => copy(code.code)} className="rounded-full border border-slate-200 px-3 py-1.5 text-sm font-bold">Copy code</button>
                      {!code.used_at && code.active && (
                        <button type="button" disabled={busyRow === code.id} onClick={() => act(code, "resend")} className="rounded-full border border-slate-200 px-3 py-1.5 text-sm font-bold disabled:opacity-50">{code.emailed_at ? "Resend" : "Send email"}</button>
                      )}
                      {!code.used_at && (
                        <button type="button" disabled={busyRow === code.id} onClick={() => act(code, code.active ? "disable" : "enable")} className="rounded-full border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-600 disabled:opacity-50">{code.active ? "Turn off" : "Turn on"}</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
