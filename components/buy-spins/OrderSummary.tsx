"use client";

import Panel from "@/components/ui/Panel";
import Button from "@/components/ui/Button";
import fun from "./BuySpinsFun.module.css";
import PromoCodeBox, { type AppliedPromo } from "./PromoCodeBox";

/** $14.40 rather than $14.4; whole dollars stay as they were ($18). */
export function formatDollars(amount: number) {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

interface OrderSummaryProps {
  quantity: number;
  total: number;
  subtotal?: number;
  discount?: number;
  discountBalance?: number;
  loading: boolean;
  purchaseBlockedLabel?: string;
  onStartCheckout: () => void;
  promo?: AppliedPromo | null;
  promoDiscount?: number;
  onApplyPromo?: (code: string) => Promise<string | null>;
  onRemovePromo?: () => void;
}

export default function OrderSummary({
  quantity,
  total,
  subtotal = total,
  discount = 0,
  discountBalance = discount,
  loading,
  purchaseBlockedLabel,
  onStartCheckout,
  promo = null,
  promoDiscount = 0,
  onApplyPromo,
  onRemovePromo,
}: OrderSummaryProps) {
  const balanceDiscount = Math.max(0, Math.round((discount - promoDiscount) * 100) / 100);
  const pricePerSpin = (subtotal / quantity).toFixed(2);
  const savings = quantity * 18 - subtotal;

  return (
    <Panel
      title="Order Summary"
      subtitle=""
    >
      <div className="space-y-6">

        {/* Summary */}
        <div className="rounded-3xl border border-slate-200 bg-[#FAF7F0] p-6">

          <div className="flex items-center justify-between">

             <span className="text-slate-500">
              Spins
            </span>

            <span className="font-semibold">
              {quantity}
            </span>

          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-slate-500">Price per Spin</span>
            <span className="font-semibold">${pricePerSpin}</span>
          </div>

          {savings > 0 && <div className="mt-4 flex items-center justify-between font-semibold text-[#467EB3]"><span>Package savings</span><span>${savings}</span></div>}

          {promo && promoDiscount > 0 && <div className="mt-4 flex items-center justify-between font-semibold text-emerald-700"><span>Promo code ({promo.percent}% off)</span><span>-${promoDiscount.toFixed(2)}</span></div>}
          {balanceDiscount > 0 && <div className="mt-4 flex items-center justify-between font-semibold text-[#467EB3]"><span>Your discount</span><span>-${balanceDiscount.toFixed(2)}</span></div>}
          {discountBalance > balanceDiscount + 0.001 && <p className="mt-3 text-sm text-slate-500">${(discountBalance - balanceDiscount).toFixed(2)} remains for a future purchase.</p>}
          <div className="my-5 border-t border-slate-200" />

          <div className="flex items-center justify-between">

            <span className="text-lg font-bold text-[#142A52]">
              Donation Amount
            </span>

            <span className="text-4xl font-black text-[#C9A44D]">
              ${formatDollars(total)}
            </span>

          </div>

        </div>
        
        {onApplyPromo && onRemovePromo && <PromoCodeBox promo={promo} onApply={onApplyPromo} onRemove={onRemovePromo} disabled={loading} />}

        {/* Checkout */}

        <Button
          onClick={onStartCheckout}
          disabled={loading || Boolean(purchaseBlockedLabel) || quantity < 1}
          variant="gold"
          className={`w-full py-4 text-lg ${purchaseBlockedLabel || loading ? "" : `${fun.glow} ${fun.shine}`}`}
        >

          {purchaseBlockedLabel || (loading
            ? "Preparing Checkout..."
            : total === 0 ? "Complete free purchase" : "Continue to Checkout")}
        </Button>

        <p className="text-center text-sm text-slate-500">
          Payments are securely processed by Stripe.
        </p>

      </div>
    </Panel>
  );
}
