"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Result = { paymentId: string; status: string };

async function request(method: "GET" | "POST", body?: object) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Please sign in again.");
  const response = await fetch("/api/admin/bloomerang", {
    method, headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to connect to Bloomerang.");
  return data;
}

export default function BloomerangPage() {
  const [status, setStatus] = useState<{ enabled: boolean; configured: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  useEffect(() => {
    void request("GET").then(setStatus).catch(e => setError(e.message));
  }, []);

  async function sync(single: boolean) {
    setBusy(true);
    setError("");
    try {
      const data = await request("POST", single ? { paymentId: paymentId.trim() } : { ...(cursor ? { cursor } : {}) });
      setResults(current => [...data.results, ...current].slice(0, 100));
      if (!single) { setCursor(data.nextCursor); setDone(data.nextCursor === null); }
    } catch (e) { setError(e instanceof Error ? e.message : "Sync failed."); }
    finally { setBusy(false); }
  }
  const ready = status?.enabled && status.configured;
  return (
    <main className="app-page">
      <div className="app-container space-y-6">
        <Link href="/admin" className="text-blue-700 underline">Back to admin</Link>
        <section className="page-hero">
          <h1 className="text-3xl font-bold text-[#142A52]">Bloomerang</h1>
          <p className="mt-2 text-slate-600">Sync purchasing donors and payments to your fundraising campaign.</p>
        </section>
        <section className="rounded-2xl bg-white p-6 shadow-sm space-y-4">
          <p>{!status ? "Checking connection settings…" : ready ? "Automatic sync is enabled." : "Connection setup is incomplete or sync is disabled."}</p>
          {!ready && <p className="text-slate-600">Your site administrator needs to configure the Bloomerang connection before syncing purchases.</p>}
          <p className="text-slate-600">Import existing purchases in batches of five. Repeating an import checks saved records to prevent duplicates.</p>
          <button className="rounded-lg bg-[#142A52] px-4 py-2 text-white disabled:opacity-50" disabled={!ready || busy || done} onClick={() => void sync(false)}>
            {busy ? "Syncing…" : done ? "Import complete" : cursor ? "Import next five purchases" : "Import existing purchases"}
          </button>
          {done && <button className="ml-4 text-blue-700 underline" disabled={busy} onClick={() => { setDone(false); setCursor(null); }}>Check purchases again</button>}
          <form className="flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); void sync(true); }}>
            <label className="flex flex-col gap-1">Stripe payment ID
              <input className="rounded border p-2" placeholder="pi_…" value={paymentId} onChange={e => setPaymentId(e.target.value)} required pattern="pi_[A-Za-z0-9_]+" />
            </label>
            <button className="self-end rounded-lg bg-[#142A52] px-4 py-2 text-white disabled:opacity-50" disabled={!ready || busy}>Sync this purchase</button>
          </form>
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <p className="text-sm text-slate-600">Records marked “Review required” need an administrator to check Bloomerang before retrying. Partial refunds require a manual adjustment.</p>
        </section>
        {results.length > 0 && <section className="overflow-x-auto rounded-2xl bg-white p-6 shadow-sm" aria-live="polite">
          <table className="w-full text-left"><thead><tr><th className="p-2">Payment</th><th className="p-2">Result</th></tr></thead>
            <tbody>{results.map((result, index) => <tr key={`${result.paymentId}-${index}`}><td className="p-2 font-mono">{result.paymentId}</td><td className="p-2">{result.status.replaceAll("_", " ")}</td></tr>)}</tbody>
          </table>
        </section>}
      </div>
    </main>
  );
}
