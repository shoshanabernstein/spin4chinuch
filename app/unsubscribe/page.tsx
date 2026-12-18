"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, MailX } from "lucide-react";

// A button (not an automatic unsubscribe) so link scanners in mail apps can't unsubscribe people.
function UnsubscribeForm() {
  const params = useSearchParams();
  const e = params.get("e");
  const t = params.get("t");
  const [state, setState] = useState<"ready" | "working" | "done" | "error">("ready");
  const [message, setMessage] = useState("");

  let email = "";
  try { if (e) email = atob(e.replace(/-/g, "+").replace(/_/g, "/")); } catch { email = ""; }

  async function unsubscribe() {
    setState("working");
    try {
      const response = await fetch("/api/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ e, t }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "We couldn't unsubscribe you just now. Please try again.");
      setState("done");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't unsubscribe you just now. Please try again.");
      setState("error");
    }
  }

  if (!e || !t || !email.includes("@")) {
    return <p className="mt-4 text-slate-600">This unsubscribe link isn&apos;t complete. Please use the link from the email, or reply to the email with &ldquo;unsubscribe&rdquo;.</p>;
  }

  if (state === "done") {
    return (
      <div className="mt-6 flex flex-col items-center gap-3">
        <CheckCircle2 size={44} className="text-[#467EB3]" aria-hidden="true" />
        <p className="text-lg font-bold text-[#142A52]">You&apos;re unsubscribed.</p>
        <p className="text-slate-600">We won&apos;t send any more invitations to {email}.</p>
        <Link href="/" className="mt-2 font-semibold text-[#2F6ED8] hover:underline">Go to the home page</Link>
      </div>
    );
  }

  return (
    <>
      <p className="mt-4 text-slate-600">Stop invitation emails to <b className="text-[#142A52]">{email}</b>?</p>
      <button
        type="button"
        onClick={unsubscribe}
        disabled={state === "working"}
        className="mt-6 rounded-full bg-[#142A52] px-8 py-3 font-bold text-white transition hover:bg-[#1c3a6e] disabled:opacity-60"
      >
        {state === "working" ? "Unsubscribing…" : "Unsubscribe"}
      </button>
      {state === "error" && <p role="alert" className="mt-4 text-sm text-red-600">{message}</p>}
    </>
  );
}

export default function UnsubscribePage() {
  return (
    <div className="app-page">
      <div className="app-container">
        <section className="mx-auto mt-6 w-full max-w-lg rounded-[28px] border border-slate-200 bg-white p-8 text-center shadow-[0_20px_50px_rgba(16,39,74,.08)]">
          <MailX size={40} className="mx-auto text-[#C9A44D]" aria-hidden="true" />
          <h1 className="mt-3 text-3xl font-black tracking-[-.03em] text-[#142A52]">Unsubscribe</h1>
          <Suspense fallback={<p className="mt-4 text-slate-500">Loading…</p>}>
            <UnsubscribeForm />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
