"use client";

import { useEffect, useState } from "react";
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
import OrderSummary from "@/components/buy-spins/OrderSummary";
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

  const subtotal = getSpinOrderAmount(quantity, packageId) / 100;
  const discount = Math.min(subtotal, discounts.balanceCents / 100);
  const total = subtotal - discount;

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

      const draftKey = `checkout-request/${user.id}/${packageId}/${quantity}`;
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
        }),
      });

      const data = await res.json();

      if (res.ok && (data.free || data.alreadyCompleted)) {
        localStorage.removeItem(draftKey); router.replace("/spin"); return;
      }
      if (!res.ok || !data.clientSecret) {
        if (res.status === 409) localStorage.removeItem(draftKey);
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
              loading={loading}
              purchaseBlockedLabel={discounts.loading ? "Checking discount..." : discounts.error ? "Discount unavailable; refresh to retry" : sales.remaining === 0 ? "Sold out" : sales.remaining === null ? (sales.unavailable ? "Sales unavailable" : "Checking availability…") : quantity > sales.remaining ? `Only ${sales.remaining} spins remain` : undefined}
              onStartCheckout={startCheckout}
            />
          </section>

          {/* Refer a friend */}
          <div className={`${fun.rise} ${fun.delay3}`}><ReferralCard /></div>

          {/* Prize Carousel */}
          <section id="prizes" className={`${fun.rise} ${fun.delay4}`}>
            <PrizeCarousel prizes={prizes} />
          </section>

        </div>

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
                      ${total}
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
