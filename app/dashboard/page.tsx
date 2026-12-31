"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { Fragment, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useDiscountBalance } from "@/components/useDiscountBalance";
import ProtectedRoute from "@/components/ProtectedRoute";

import StatCard from "@/components/ui/StatCard";
import ActionCard from "@/components/ui/ActionCard";
import Panel from "@/components/ui/Panel";
import Button from "@/components/ui/Button";

import Image from "next/image";

import {
  DollarSign,
  Gift,
  ArrowRight,
  Ticket,
  CircleDashed,
  Trophy,
  Tag,
  Download,
} from "lucide-react";

type Win = {
  id: number;
  prize: string;
  sponsor: string | null;
  wonAt: string;
  status: "Delivered" | "Pending" | "Cancelled";
  hasPdf: boolean;
};

const STATUS_STYLES: Record<Win["status"], string> = {
  Delivered: "bg-green-100 text-green-700",
  Pending: "bg-amber-100 text-amber-800",
  Cancelled: "bg-slate-100 text-slate-500",
};

/** How many prizes show before "View all". */
const PRIZES_SHOWN = 5;

/** Sample prizes for practice mode (local computer only, add ?practice to the address). */
const PRACTICE_PRIZES: Win[] = [
  { id: -1, prize: "$100 Gemberry Gift Card", sponsor: "Gemberry", wonAt: "2026-12-28T15:00:00Z", status: "Delivered", hasPdf: true },
  { id: -2, prize: "Full Face by Mimi Mizrachi", sponsor: "Mimi Mizrachi", wonAt: "2026-12-24T19:30:00Z", status: "Pending", hasPdf: false },
  { id: -3, prize: "$5 Target Gift Card", sponsor: "Target", wonAt: "2026-12-20T17:10:00Z", status: "Delivered", hasPdf: true },
  { id: -4, prize: "Massage by Devorah", sponsor: "Devorah", wonAt: "2026-12-15T21:45:00Z", status: "Delivered", hasPdf: false },
  { id: -5, prize: "$36 Rita's Gift Card", sponsor: "Rita's", wonAt: "2026-12-10T14:20:00Z", status: "Delivered", hasPdf: true },
  { id: -6, prize: "$5 CVS Gift Card", sponsor: "CVS", wonAt: "2026-12-06T16:05:00Z", status: "Delivered", hasPdf: true },
];

export default function DashboardPage() {
  const discounts = useDiscountBalance();
  const [spinsLeft, setSpinsLeft] = useState(0);
  const [spinsPurchased, setSpinsPurchased] = useState(0);
  const [donations, setDonations] = useState(0);
  const [wins, setWins] = useState<Win[]>([]);
  const [role, setRole] = useState("");
  const [prizesError, setPrizesError] = useState(false);
  const [showAllPrizes, setShowAllPrizes] = useState(false);
  const [downloading, setDownloading] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const [practice, setPractice] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const timer = setTimeout(() => {
      if (!new URLSearchParams(window.location.search).has("practice")) return;
      setPractice(true);
      setWins(PRACTICE_PRIZES);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function loadUser() {
    if (process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).has("practice")) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    const profileReq = supabase
      .from("profiles")
      .select("remaining_spins,total_spins,role")
      .eq("id", user.id)
      .single();

    // Prizes come from the server so it can mark which ones have a gift-card PDF.
    const { data: { session } } = await supabase.auth.getSession();
    const winsReq = fetch("/api/my-prizes", { headers: { Authorization: `Bearer ${session?.access_token ?? ""}` }, cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()).prizes as Win[]) : null))
      .catch(() => null);

    const paymentLogsReq = supabase
      .from("payment_logs")
      .select("amount")
      .eq("user_id", user.id);

    const [
      { data: profile },
      winsData,
      { data: paymentLogsData },
    ] = await Promise.all([
      profileReq,
      winsReq,
      paymentLogsReq,
    ]);

    if (profile) {
      setSpinsLeft(profile.remaining_spins ?? 0);
      setSpinsPurchased(profile.total_spins ?? 0);
      setRole(profile.role ?? "");
    }

    if (winsData) {
      setWins(winsData);
      setPrizesError(false);
    } else {
      setPrizesError(true);
    }

    const totalDonations = (paymentLogsData ?? []).reduce(
      (sum, payment) => sum + Number(payment.amount ?? 0),
      0
    );

    setDonations(totalDonations / 100);
  }

  async function downloadPdf(win: Win) {
    if (practice) {
      setDownloadError(`Practice only: this would download the gift card PDF for "${win.prize}".`);
      return;
    }
    setDownloading(win.id);
    setDownloadError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch(`/api/my-prizes/gift-card?win=${win.id}`, { headers: { Authorization: `Bearer ${session?.access_token ?? ""}` } });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "The PDF could not be downloaded.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${win.prize.replace(/[^A-Za-z0-9 &'-]+/g, "").trim().replace(/\s+/g, "-") || "gift-card"}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "The PDF could not be downloaded.");
    } finally {
      setDownloading(null);
    }
  }

  useEffect(() => {
    loadUser();

    const onFocus = () => loadUser();

    window.addEventListener("focus", onFocus);

    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // Practice mode skips the sign-in check so the sample prizes can be seen.
  const Guard = practice ? Fragment : ProtectedRoute;

  return (
    <Guard>
      <div className="app-page">

        {/* Background */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-blue-200/30 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-yellow-200/20 blur-3xl" />
        </div>

        {/* ✅ UNIFIED SPACING SYSTEM */}
        <div className="app-container">
          {practice && <p role="status" className="rounded-2xl border-2 border-dashed border-[#C9A44D] bg-[#FFF8E1] p-3 text-center text-sm font-bold text-[#6B5414]">Practice mode: these are sample prizes, not real ones.</p>}
          {/* Hero */}
          <section className="page-hero">
           

<Image
  src="/wheel-watermark.png"
  alt=""
  aria-hidden
  width={1200}
  height={1200}
  className="
    pointer-events-none
    absolute
    right-[-180px]
    top-1/2
    w-[700px]
    -translate-y-1/2
    opacity-15
    select-none
  "
/>

            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">

              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#4267A8]">
                  Welcome Back
                </p>

                <h1 className="mt-1 text-3xl sm:text-4xl font-black text-[#142A52]">
                  Dashboard
                </h1>

                <p className="mt-2 max-w-xl text-sm sm:text-base text-slate-500">
                  Thanks for supporting Chinuch Yehudi!
                </p>
              </div>

              <Button href="/spin" variant="primary">
                Spin Now
              </Button>

            </div>
          </section>

          {/* Stats */}
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">

            <StatCard label="Total Donations" value={`$${donations}`} icon={<DollarSign />} />
            <StatCard label="Spins Purchased" value={spinsPurchased} icon={<Ticket />} />
            <StatCard label="Spins Left" value={spinsLeft} icon={<CircleDashed />} />
            <StatCard label="Wins" value={wins.length} icon={<Trophy />} />
          </div>

          {discounts.enabled && (
            <section aria-label="Available discount" className="flex flex-col gap-5 rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-center gap-4">
                <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                  <Tag className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-800">Discount available</p>
                  <p className="mt-1 text-3xl font-black tracking-tight text-[#142A52]">
                    {discounts.error ? "Unavailable" : `$${(discounts.balanceCents / 100).toFixed(2)}`}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {discounts.error ? "Your discount balance could not be loaded." : discounts.balanceCents > 0 ? "Use your discount toward your next spin purchase." : "Discounts you win on the wheel will appear here."}
                  </p>
                </div>
              </div>
              {!discounts.error && discounts.balanceCents > 0 && (
                <Button href="/buy-spins" variant="primary">
                  Use Discount <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" />
                </Button>
              )}
            </section>
          )}

          {/* Primary Actions */}
          <div className="grid gap-5 lg:grid-cols-2">

            <ActionCard
              title="Buy Spins"
              description="Purchase spins and increase your chances of winning amazing prizes."
              buttonText="Buy Spins"
              href="/buy-spins"
              icon={<Ticket size={28} />}
            />

            <ActionCard
              title="Spin Now"
              description="Use your available spins for a chance to win incredible prizes."
              buttonText="Spin Now"
              href="/spin"
              icon={<CircleDashed size={28} />}
            />

          </div>

          {/* MY PRIZES (FULL WIDTH) */}
          <div className="mt-8" id="my-prizes">
            <Panel
              title="My Prizes"
            >
              {prizesError && wins.length === 0 ? (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">Your prizes could not be loaded right now. Please refresh the page to try again.</p>
              ) : wins.length === 0 ? (
                <div className="relative overflow-hidden rounded-[24px] border border-[#DFE7F1] bg-gradient-to-b from-[#F6F8FC] to-white px-6 py-12 text-center sm:py-14">
                  <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 h-48 w-72 -translate-x-1/2 rounded-full bg-[#E7EEF9]/60 blur-3xl" />
                  <div className="relative mx-auto max-w-sm">
                    <div aria-hidden="true" className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-[24px] border border-[#E6D6A9] bg-gradient-to-br from-[#FFFCF3] to-[#F4E8C5] shadow-[0_6px_18px_rgba(146,113,41,.08)]">
                      <Gift strokeWidth={1.4} className="h-9 w-9 text-[#9C7A30]" />
                      <span className="absolute -bottom-2 left-1/2 h-px w-10 -translate-x-1/2 bg-[#D8B65C]/40" />
                    </div>
                    <h3 className="mt-7 text-2xl font-bold tracking-[-0.025em] text-[#142A52]">
                      No prizes yet
                    </h3>
                    <div className="mt-7">
                      <Button href="/buy-spins" variant="primary">
                        Buy Spins <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mb-4 text-sm text-slate-500">
                    {wins.length === 1 ? "You've won 1 prize." : `You've won ${wins.length} prizes.`}
                    {" "}Delivered means your prize has been sent to you; Pending means it&apos;s on its way.
                    {wins.some((win) => win.hasPdf) && " Gift cards that came as a PDF can be downloaded again here anytime."}
                  </p>
                  {downloadError && <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{downloadError}</p>}
                  <div className="w-full overflow-hidden rounded-2xl border border-slate-200">
                    <div className="hidden grid-cols-[1fr_auto_100px_170px] gap-6 border-b border-slate-200 bg-slate-50 px-4 py-4 text-sm font-semibold uppercase tracking-wide text-slate-500 sm:grid sm:px-6">
                      <div>Prize</div>
                      <div>Date won</div>
                      <div>Status</div>
                      <div className="text-right">Gift card PDF</div>
                    </div>

                    {(showAllPrizes ? wins : wins.slice(0, PRIZES_SHOWN)).map((win) => (
                      <div
                        key={win.id}
                        className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-5 last:border-b-0 hover:bg-slate-50 sm:grid-cols-[1fr_auto_100px_170px] sm:gap-6 sm:px-6"
                      >
                        <div>
                          <p className="font-semibold text-[#142A52]">{win.prize}</p>
                          {win.sponsor && <p className="text-sm text-slate-500">From {win.sponsor}</p>}
                        </div>

                        <div className="text-sm text-slate-500">
                          {new Date(win.wonAt).toLocaleDateString()}
                        </div>

                        <div>
                          <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${STATUS_STYLES[win.status]}`}>
                            {win.status}
                          </span>
                        </div>

                        <div className="sm:text-right">
                          {win.hasPdf ? (
                            <button
                              type="button"
                              onClick={() => void downloadPdf(win)}
                              disabled={downloading === win.id}
                              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#2F6ED8] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#245BB8] disabled:opacity-60"
                            >
                              <Download aria-hidden="true" className="h-4 w-4" />
                              {downloading === win.id ? "Downloading…" : "Download PDF"}
                            </button>
                          ) : (
                            <span className="hidden text-sm text-slate-400 sm:inline">None</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  {wins.length > PRIZES_SHOWN && (
                    <div className="mt-4 text-center">
                      <button type="button" onClick={() => setShowAllPrizes((open) => !open)} className="rounded-full border border-[#2F6ED8] px-5 py-2 text-sm font-bold text-[#2F6ED8] hover:bg-blue-50">
                        {showAllPrizes ? "Show fewer" : `View all ${wins.length} prizes`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </Panel>
          </div>

          {/* ADMIN */}
          {role === "admin" && (
            <ActionCard
              title="Admin Dashboard"
              description="Manage users, prizes, wheel outcomes, and winners."
              buttonText="Open Admin Dashboard"
              href="/admin"
              icon={<DollarSign size={28} />}
            />
          )}
        </div>
      </div>
    </Guard>
  );
}
