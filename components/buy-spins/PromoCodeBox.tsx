"use client";

import { useState } from "react";

export type AppliedPromo = { code: string; percent: number };

interface PromoCodeBoxProps {
  promo: AppliedPromo | null;
  onApply: (code: string) => Promise<string | null>; // returns an error message, or null when applied
  onRemove: () => void;
  disabled?: boolean;
}

/** "Have a promo code?" on Buy Spins: a link that opens a small code box. */
export default function PromoCodeBox({ promo, onApply, onRemove, disabled }: PromoCodeBoxProps) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  if (promo) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <p className="text-sm font-semibold text-emerald-800">
          Promo code <span className="font-mono tracking-wider">{promo.code}</span> applied: {promo.percent}% off
        </p>
        <button type="button" onClick={onRemove} disabled={disabled} className="text-sm font-bold text-emerald-800 underline underline-offset-4 disabled:opacity-50">Remove</button>
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-bold text-[#2F6ED8] underline-offset-4 hover:underline">
        Have a promo code?
      </button>
    );
  }

  async function apply(event: React.FormEvent) {
    event.preventDefault();
    if (!code.trim()) { setError("Enter your promo code."); return; }
    setChecking(true);
    setError("");
    try {
      const message = await onApply(code.trim().toUpperCase());
      if (message) setError(message); else setCode("");
    } finally {
      setChecking(false);
    }
  }

  return (
    <form onSubmit={apply} className="space-y-2">
      <label htmlFor="promo-code" className="block text-sm font-bold text-[#142A52]">Promo code</label>
      <div className="flex gap-2">
        <input
          id="promo-code"
          value={code}
          onChange={e => { setCode(e.target.value.toUpperCase()); setError(""); }}
          placeholder="SPIN-AB2CD"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "promo-code-error" : undefined}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-mono tracking-wider text-[#142A52] focus:border-[#2F6ED8] focus:outline-none focus:ring-2 focus:ring-[#2F6ED8]/20"
        />
        <button type="submit" disabled={checking || disabled} className="rounded-xl bg-[#142A52] px-5 py-2.5 font-bold text-white disabled:opacity-50">
          {checking ? "Checking..." : "Apply"}
        </button>
      </div>
      {error && <p id="promo-code-error" role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
    </form>
  );
}
