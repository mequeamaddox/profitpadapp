// Paid plan prices in USD. The server charges these amounts; the client
// only sends the plan id and billing period, never a price.
export const PAID_PLAN_PRICES = {
  starter: { monthly: "9.99", yearly: "99.00" },
  professional: { monthly: "19.99", yearly: "199.00" },
  enterprise: { monthly: "49.99", yearly: "499.00" },
} as const;

export type PaidPlanId = keyof typeof PAID_PLAN_PRICES;
export type BillingPeriod = "monthly" | "yearly";

// How long one payment keeps a plan active.
export const PERIOD_DAYS: Record<BillingPeriod, number> = {
  monthly: 30,
  yearly: 365,
};

export function isPaidPlanId(value: unknown): value is PaidPlanId {
  return typeof value === "string" && value in PAID_PLAN_PRICES;
}

export function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === "monthly" || value === "yearly";
}

export function planPrice(plan: PaidPlanId, period: BillingPeriod): string {
  return PAID_PLAN_PRICES[plan][period];
}

/* ---------- sales ----------
 * A sale lowers the price of payments made while it runs. Plans don't renew
 * automatically, so later renewals are at the regular price on their own.
 */
export interface Promo {
  name: string;
  startsAt: string; // ISO, UTC
  endsAt: string; // ISO, UTC
  endsLabel: string; // shown to customers
  period: BillingPeriod; // which billing period is discounted
  percentOff: number; // for labels only; prices below are what's charged
  prices: Record<PaidPlanId, string>;
}

export const PROMO: Promo | null = {
  name: "Black Friday + Cyber Monday",
  startsAt: "2026-11-27T05:00:00Z", // Fri Nov 27, 12:00am ET
  endsAt: "2026-12-03T04:59:59Z", // Wed Dec 2, 11:59pm ET
  endsLabel: "Wed, Dec 2 at 11:59pm ET",
  period: "yearly",
  percentOff: 40,
  prices: { starter: "59.00", professional: "119.00", enterprise: "299.00" },
};

export function activePromo(now: Date = new Date()): Promo | null {
  if (!PROMO) return null;
  const t = now.getTime();
  return t >= Date.parse(PROMO.startsAt) && t <= Date.parse(PROMO.endsAt) ? PROMO : null;
}

/** The sale price for this plan and period right now, or null if it isn't on sale. */
export function salePrice(plan: PaidPlanId, period: BillingPeriod, now: Date = new Date()): string | null {
  const promo = activePromo(now);
  return promo && promo.period === period ? promo.prices[plan] : null;
}

/** What a payment made now costs. */
export function chargePrice(plan: PaidPlanId, period: BillingPeriod, now: Date = new Date()): string {
  return salePrice(plan, period, now) ?? planPrice(plan, period);
}

/** Every price an order for this plan could legitimately have been created at. */
export function acceptablePrices(plan: PaidPlanId, period: BillingPeriod): string[] {
  const prices = [planPrice(plan, period)];
  if (PROMO && PROMO.period === period) prices.push(PROMO.prices[plan]);
  return prices;
}

/** When a payment made now ends, extending any time left on the same plan. */
export function extendPlan(
  currentTier: string | null | undefined,
  currentExpiry: Date | string | null | undefined,
  plan: PaidPlanId,
  period: BillingPeriod,
  now: Date = new Date(),
): Date {
  const expiry = currentExpiry ? new Date(currentExpiry) : null;
  const start = currentTier === plan && expiry && expiry > now ? expiry : now;
  return new Date(start.getTime() + PERIOD_DAYS[period] * 86_400_000);
}

// Teammates an Enterprise owner can add (not counting the owner)
export const ENTERPRISE_TEAM_SEATS = 5;

// New accounts get a free trial with full access and no card. Paying after
// that is still covered by the money-back guarantee.
export const TRIAL_DAYS = 7;
export const MONEY_BACK_DAYS = 30;

type TrialFields = { subscriptionTier?: string | null; trialEndsAt?: Date | string | null };

/** No paid plan yet: tier "trial" (or unset) means "hasn't paid". */
export function hasNoPlan(u: TrialFields): boolean {
  return !u.subscriptionTier || u.subscriptionTier === "trial";
}

/** A free trial that's still running. */
export function trialActive(u: TrialFields, now: Date = new Date()): boolean {
  return hasNoPlan(u) && !!u.trialEndsAt && new Date(u.trialEndsAt).getTime() > now.getTime();
}

/** Whole days left in the trial, counting a partial day as one (0 once it's over). */
export function trialDaysLeft(u: TrialFields, now: Date = new Date()): number {
  if (!trialActive(u, now)) return 0;
  return Math.ceil((new Date(u.trialEndsAt!).getTime() - now.getTime()) / 86_400_000);
}

/** A trial that has run out (they had one, and haven't paid). */
export function trialEnded(u: TrialFields, now: Date = new Date()): boolean {
  return hasNoPlan(u) && !!u.trialEndsAt && new Date(u.trialEndsAt).getTime() <= now.getTime();
}

export function newTrialEnd(now: Date = new Date()): Date {
  return new Date(now.getTime() + TRIAL_DAYS * 86_400_000);
}

// Where customers reach us, including for money-back requests.
export const SUPPORT_EMAIL = "support@profitpadapp.com";

/** Billing period to show first: the one on sale, if any. */
export function defaultPeriod(now: Date = new Date()): BillingPeriod {
  return activePromo(now)?.period ?? "monthly";
}
