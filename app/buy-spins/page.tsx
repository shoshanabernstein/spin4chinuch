"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useRouter } from "next/navigation";
import { useDiscountBalance } from "@/components/useDiscountBalance";
import { X } from "lucide-react";
import { SOLD_OUT_MESSAGE } from "@/lib/spin-sales";
import toast from "react-hot-toast";
import fun from "@/components/buy-spins/BuySpinsFun.module.css";

import { useSpinAvailability } from "@/components/useSpinAvailability";
import { supabase } from "@/lib/supabase";
import BuySpinsHero from "@/components/buy-spins/BuySpinsHero";
import SpinSelectorPanel from "@/components/buy-spins/SpinSelectorPanel";
import OrderSummary, { formatDollars } from "@/components/buy-spins/OrderSummary";
import type { AppliedPromo } from "@/components/buy-spins/PromoCodeBox";
import PrizeCarousel from "@/components/buy-spins/PrizeCarousel";
import ReferralCard from "@/components/buy-spins/ReferralCard";
import StripeCheckout from "@/components/buy-spins/StripeCheckout";
import StripeProvider from "@/components/StripeProvider";
import { getSpinOrderAmount, type SpinPackageId } from "@/lib/spin-pricing";

interface Prize {
  id: number;
  name: string;
  image_url: string | null;
  retail_value: number | null;
  quantity: number;
  original_quantity?: number | null;
  sponsor_name: string | null;
}

export default function BuySpinsPage() {
  const sales = useSpinAvailability();
  const discounts = useDiscountBalance();
  const router = useRouter();

  const [quantity, setQuantity] = useState(1);
  const [packageId, setPackageId] = useState<SpinPackageId>("individual");
  const [loading, setLoading] = useState(false);

  const [prizes, setPrizes] = useState<Prize[]>([]);

  const [clientSecret, setClientSecret] = useState("");
  const [showPayment, setShowPayment] = useState(false);
  // "Refer a friend" pop-up shown once per visit when a signed-in buyer first clicks checkout.
  const { user: signedInUser } = useAuth();
  const [showReferralPrompt, setShowReferralPrompt] = useState(false);
  const [refreshingDiscount, setRefreshingDiscount] = useState(false);
  const referralPromptShown = useRef(false);
  // Practice mode (local computer only, add ?practice to the address): shows the pop-up without
  // signing in; invites and checkout are pretend, so nothing is sent, charged or credited.
  const [practice, setPractice] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const timer = setTimeout(() => setPractice(new URLSearchParams(window.location.search).has("practice")), 0);
    return () => clearTimeout(timer);
  }, []);

  const [promo, setPromo] = useState<AppliedPromo | null>(null);

  // Same math as the server (create_discount_quote): the promo percent comes off first, then the discount balance.
  const subtotalCents = getSpinOrderAmount(quantity, packageId);
  const promoCents = promo ? Math.floor((subtotalCents * promo.percent) / 100) : 0;
  const balanceCents = Math.min(discounts.balanceCents, subtotalCents - promoCents);
  const subtotal = subtotalCents / 100;
  const promoDiscount = promoCents / 100;
  const discount = (promoCents + balanceCents) / 100;
  const total = (subtotalCents - promoCents - balanceCents) / 100;

  async function applyPromo(code: string) {
    if (practice) {
      if (!/^SPIN-[A-Z0-9]{5}$/.test(code)) return "Promo codes look like SPIN-AB2CD. Check the code and try again.";
      setPromo({ code, percent: 20 });
      return null;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return "Please sign in first, with the email address the code was sent to.";
    try {
      const res = await fetch("/api/promo-codes/check", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) return data.error || "That promo code didn't work.";
      setPromo({ code: data.code, percent: data.percent });
      return null;
    } catch {
      return "Unable to check that code right now. Please try again.";
    }
  }

  useEffect(() => {
    async function fetchPrizes() {
      try {
        const response = await fetch("/api/prizes", { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load prizes");
        const data = await response.json();
        setPrizes(data.prizes.filter((prize: Prize) => prize.quantity > 0));
      } catch {
        toast.error("Prizes are temporarily unavailable. Please try again shortly.");
      }
    }

    fetchPrizes();
  }, []);

  useEffect(() => {
    if (!showReferralPrompt) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setShowReferralPrompt(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showReferralPrompt]);

  function requestCheckout() {
    if ((signedInUser || practice) && !referralPromptShown.current) {
      referralPromptShown.current = true;
      setShowReferralPrompt(true);
      return;
    }
    if (practice) { toast("Practice only: this is where the payment form would open."); return; }
    void startCheckout();
  }

  function continueFromReferralPrompt() {
    setShowReferralPrompt(false);
    if (practice) { toast("Practice only: this is where the payment form would open."); return; }
    void startCheckout();
  }

  async function refreshAfterInvite() {
    setRefreshingDiscount(true);
    try { await discounts.refresh(); } finally { setRefreshingDiscount(false); }
  }

  useEffect(() => {
    if (!showPayment) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setShowPayment(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showPayment]);

  async function startCheckout() {
    setLoading(true);

    try {
      const available = await sales.check();
      if (available === null) throw new Error("Unable to check availability. Please try again.");
      if (available === 0) throw new Error(SOLD_OUT_MESSAGE);
      if (quantity > available) throw new Error(`Only ${available} spins remain.`);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!user || !session) {
        router.push("/login?redirect=%2Fbuy-spins");
        return;
      }

      const draftKey = `checkout-request/${user.id}/${packageId}/${quantity}${promo ? `/${promo.code}` : ""}`;
      let checkoutRequestId = localStorage.getItem(draftKey);
      if (!checkoutRequestId) { checkoutRequestId = crypto.randomUUID(); localStorage.setItem(draftKey, checkoutRequestId); }
      const res = await fetch("/api/create-payment-intent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          quantity,
          packageId,
          checkoutRequestId,
          ...(promo ? { promoCode: promo.code } : {}),
        }),
      });

      const data = await res.json();

      if (res.ok && (data.free || data.alreadyCompleted)) {
        localStorage.removeItem(draftKey); router.replace("/spin"); return;
      }
      if (!res.ok || !data.clientSecret) {
        if (res.status === 409 || data.promoError) localStorage.removeItem(draftKey);
        if (data.promoError) setPromo(null);
        throw new Error(data.error || "Unable to start checkout.");
      }
      if (data.amount !== Math.round(total * 100) || data.quantity !== quantity || data.packageId !== packageId) {
        localStorage.removeItem(draftKey);
        void discounts.refresh();
        throw new Error("The checkout price has changed. Please refresh and choose your spins again.");
      }

      localStorage.removeItem(draftKey);
      setClientSecret(data.clientSecret);
      setShowPayment(true);
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : "Unable to start checkout.";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
      <div className="app-page">

        {/* Background (matches Dashboard) */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-blue-200/30 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-yellow-200/20 blur-3xl" />
        </div>

        <div className="app-container">
          {practice && <p role="status" className="rounded-2xl border-2 border-dashed border-[#C9A44D] bg-[#FFF8E1] p-3 text-center text-sm font-bold text-[#6B5414]">Practice mode: nothing here is real. Invites aren&apos;t sent and checkout doesn&apos;t open. Refresh to see the pop-up again.</p>}

          {/* Hero */}
          <BuySpinsHero />
          {sales.remaining === 0 && <p role="status" className="rounded-2xl bg-[#142A52] p-5 text-center font-bold text-white">{SOLD_OUT_MESSAGE}</p>}
          {sales.unavailable && <p role="status" className="p-4 text-center">Spin sales are temporarily unavailable. Please try again shortly.</p>}

          {/* Purchase Section */}
          <section
            id="purchase"
            className={`grid gap-6 lg:grid-cols-2 ${fun.rise} ${fun.delay2}`}
          >
            <SpinSelectorPanel
              quantity={quantity}
              setQuantity={setQuantity}
              packageId={packageId}
              setPackageId={setPackageId}
              remaining={sales.remaining}
              busy={loading}
            />

            <OrderSummary
              quantity={quantity}
              total={total}
              subtotal={subtotal}
              discount={discount}
              discountBalance={discounts.balanceCents / 100}
              promo={promo}
              promoDiscount={promoDiscount}
              onApplyPromo={applyPromo}
              onRemovePromo={() => setPromo(null)}
              loading={loading}
              purchaseBlockedLabel={discounts.loading ? "Checking discount..." : discounts.error ? "Discount unavailable; refresh to retry" : sales.remaining === 0 ? "Sold out" : sales.remaining === null ? (sales.unavailable ? "Sales unavailable" : "Checking availability…") : quantity > sales.remaining ? `Only ${sales.remaining} spins remain` : undefined}
              onStartCheckout={requestCheckout}
            />
          </section>

          {/* Refer a friend */}
          <div className={`${fun.rise} ${fun.delay3}`}><ReferralCard /></div>

          {/* Prize Carousel */}
          <section id="prizes" className={`${fun.rise} ${fun.delay4}`}>
            <PrizeCarousel prizes={prizes} />
          </section>

        </div>

        {/* Refer-a-friend pop-up before checkout */}
        {showReferralPrompt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="refer-popup-title">
            <div onClick={() => setShowReferralPrompt(false)} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <div className={`relative w-full max-w-2xl ${fun.pop}`}>
              <button
                type="button"
                onClick={() => setShowReferralPrompt(false)}
                aria-label="Close"
                className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
              <ReferralCard titleId="refer-popup-title" onInvited={refreshAfterInvite} practice={practice} />
              <div className="mt-3 flex flex-col items-center gap-2 rounded-[22px] bg-white p-4 shadow-xl sm:flex-row sm:justify-between">
                <p className="text-sm text-slate-600">Invite before you check out and your $2 comes off this order.</p>
                <button
                  type="button"
                  disabled={refreshingDiscount || loading}
                  onClick={continueFromReferralPrompt}
                  className="w-full shrink-0 rounded-full bg-[#142A52] px-6 py-3 font-bold text-white transition hover:bg-[#1c3a6e] disabled:opacity-60 sm:w-auto"
                >
                  {refreshingDiscount ? "Updating your discount…" : "Continue to Checkout"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Stripe Drawer */}
        {showPayment && clientSecret && (
          <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-labelledby="checkout-title">

            {/* Overlay */}
            <div
              onClick={() => setShowPayment(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />

            {/* Drawer */}
            <div className="relative ml-auto flex h-full w-full max-w-xl flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-300">

              <div className="border-b p-6">

                <button
                  type="button"
                  onClick={() => setShowPayment(false)}
                  aria-label="Close checkout"
                  className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>

                <h2 id="checkout-title" className="pr-12 text-3xl font-black text-[#142A52]">
                  Secure Checkout
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Complete your purchase securely with Stripe.
                </p>

              </div>

              <div className="flex-1 overflow-y-auto p-6">

                <div className="mb-6 rounded-2xl border border-slate-200 bg-[#FAF7F0] p-5">

                  <div className="flex justify-between">

                    <span className="text-slate-500">
                      Spins
                    </span>

                    <span className="font-bold">
                      {quantity}
                    </span>

                  </div>

                  {discount > 0 && <div className="mt-3 flex justify-between text-[#467EB3]"><span>Discount applied</span><span>-${discount.toFixed(2)}</span></div>}
                  <div className="mt-3 flex justify-between">

                    <span className="text-slate-500">
                      Total
                    </span>

                    <span className="text-2xl font-black text-[#C9A44D]">
                      ${formatDollars(total)}
                    </span>

                  </div>

                </div>

                <StripeProvider
                  key={clientSecret}
                  clientSecret={clientSecret}
                >
                  <StripeCheckout />
                </StripeProvider>

              </div>

            </div>

          </div>
        )}

      </div>
  );
}
