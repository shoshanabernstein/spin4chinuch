/**
 * The "$X off" slices on the wheel. When a spin doesn't win a prize, 3 out of 4 times it
 * lands on one of these instead and that amount goes onto the person's discount balance.
 * `share` is how often each amount comes up among those discount spins (must match perform_spin).
 */
export const DISCOUNT_SLICES = [
  { label: "$2 off", cents: 200, share: 0.4 },
  { label: "$3 off", cents: 300, share: 0.3 },
  { label: "$4 off", cents: 400, share: 0.2 },
  { label: "$5 off", cents: 500, share: 0.1 },
] as const;

/** The discount slice with this wheel label, if it is one. */
export function discountSlice(label: string) {
  const normalized = label.trim().toLowerCase();
  return DISCOUNT_SLICES.find((slice) => slice.label === normalized) ?? null;
}
