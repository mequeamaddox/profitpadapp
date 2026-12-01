import type { Express, RequestHandler } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { payments, subscriptions, users, type Subscription } from "@shared/schema";
import {
  PAID_PLAN_PRICES,
  acceptablePrices,
  chargePrice,
  extendPlan,
  isBillingPeriod,
  isPaidPlanId,
  type BillingPeriod,
  type PaidPlanId,
} from "@shared/plans";

/*
 * Auto-renew with PayPal Subscriptions.
 *
 * The buyer approves a PayPal subscription; PayPal then charges them every
 * month or year until they cancel. We never trust the browser: after the
 * buyer comes back, and on every scheduler tick, we ask PayPal for the
 * subscription and apply any payment we haven't applied yet (extending the
 * plan and recording it in `payments`, exactly like a one-time purchase).
 *
 * Billing plans live in PayPal under one "ProfitPad" product and are created
 * on first use, found again by name, so nothing needs configuring by hand.
 * A sale price becomes a one-cycle intro price, then the regular price.
 */

const PLAN_LABEL: Record<PaidPlanId, string> = { starter: "Starter", professional: "Professional", enterprise: "Enterprise" };
const PRODUCT_NAME = "ProfitPad";
const GRACE_MS = 2 * 86_400_000; // PayPal bills by calendar month/year; never cut access before the charge

const apiBase = () => (process.env.NODE_ENV === "production" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");

let token: { value: string; expires: number } | null = null;
async function accessToken() {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  const { PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET } = process.env;
  if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) throw new Error("PayPal is not configured");
  const res = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`PayPal auth ${res.status}`);
  const body = await res.json();
  token = { value: body.access_token, expires: Date.now() + (body.expires_in ?? 300) * 1000 };
  return token.value;
}

/** Calls the PayPal REST API. Errors carry status and body but never headers. */
async function pp(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
  const res = await fetch(`${apiBase()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PayPal ${res.status} ${method} ${path.split("?")[0]}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : {};
}

/* ---------------- products & plans ---------------- */

let productId: string | null = null;
const planIds = new Map<string, string>();

async function ensureProduct() {
  if (productId) return productId;
  const list = await pp("GET", "/v1/catalogs/products?page_size=20&total_required=true");
  const found = (list.products ?? []).find((p: any) => p.name === PRODUCT_NAME);
  productId = found
    ? found.id
    : (
        await pp(
          "POST",
          "/v1/catalogs/products",
          { name: PRODUCT_NAME, description: "Profit tracking for resellers", type: "SERVICE", category: "SOFTWARE", home_url: "https://profitpadapp.com" },
          { "PayPal-Request-Id": "profitpad-product-v1" },
        )
      ).id;
  return productId!;
}

function planName(plan: PaidPlanId, period: BillingPeriod, introPrice: string | null) {
  const base = `ProfitPad ${PLAN_LABEL[plan]} ${period}`;
  const regular = PAID_PLAN_PRICES[plan][period];
  return introPrice && introPrice !== regular ? `${base} (first ${period === "monthly" ? "month" : "year"} $${introPrice}, then $${regular})` : `${base} ($${regular})`;
}

async function findPlanByName(product: string, name: string): Promise<string | null> {
  for (let page = 1; page <= 10; page++) {
    const list = await pp("GET", `/v1/billing/plans?product_id=${product}&page_size=20&page=${page}&total_required=true`);
    const hit = (list.plans ?? []).find((p: any) => p.name === name && p.status === "ACTIVE");
    if (hit) return hit.id;
    if (!list.plans || list.plans.length < 20) break;
  }
  return null;
}

/** The PayPal billing plan for this plan/period, at today's price (sale price as an intro cycle). */
async function ensurePlan(plan: PaidPlanId, period: BillingPeriod): Promise<string> {
  const regular = PAID_PLAN_PRICES[plan][period];
  const now = chargePrice(plan, period);
  const intro = now !== regular ? now : null;
  const name = planName(plan, period, intro);
  const cached = planIds.get(name);
  if (cached) return cached;

  const product = await ensureProduct();
  let id = await findPlanByName(product, name);
  if (!id) {
    const frequency = { interval_unit: period === "monthly" ? "MONTH" : "YEAR", interval_count: 1 };
    const price = (value: string) => ({ fixed_price: { value, currency_code: "USD" } });
    const cycles = [
      ...(intro ? [{ frequency, tenure_type: "TRIAL", sequence: 1, total_cycles: 1, pricing_scheme: price(intro) }] : []),
      { frequency, tenure_type: "REGULAR", sequence: intro ? 2 : 1, total_cycles: 0, pricing_scheme: price(regular) },
    ];
    const created = await pp(
      "POST",
      "/v1/billing/plans",
      {
        product_id: product,
        name,
        status: "ACTIVE",
        billing_cycles: cycles,
        payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 2 },
      },
      { "PayPal-Request-Id": `profitpad-plan-${Buffer.from(name).toString("base64url").slice(0, 60)}` },
    );
    id = created.id as string;
    console.log(`Created PayPal billing plan "${name}" (${id})`);
  }
  planIds.set(name, id!);
  return id!;
}

/* ---------------- syncing ---------------- */

const LIVE = ["APPROVAL_PENDING", "APPROVED", "ACTIVE", "SUSPENDED"];

/**
 * Pulls a subscription from PayPal, stores its status, and applies its latest
 * payment if it hasn't been applied yet. Returns the row as stored.
 */
export async function syncSubscription(row: Subscription): Promise<Subscription> {
  const sub = await pp("GET", `/v1/billing/subscriptions/${row.paypalSubscriptionId}`);
  const status: string = sub.status ?? row.status;
  const next = sub.billing_info?.next_billing_time ? new Date(sub.billing_info.next_billing_time) : null;
  const last = sub.billing_info?.last_payment;

  // The subscription must be the one this user started, for this plan
  const [owner, plan, period] = String(sub.custom_id ?? "").split(":");
  const trusted = owner === row.userId && plan === row.plan && period === row.period;

  await db
    .update(subscriptions)
    .set({ status, nextBillingAt: next, updatedAt: new Date() })
    .where(eq(subscriptions.id, row.id));

  if (trusted && last?.time && isPaidPlanId(plan) && isBillingPeriod(period)) {
    const paidAt = new Date(last.time);
    const amount = String(last.amount?.value ?? "");
    const okAmount = last.amount?.currency_code === "USD" && acceptablePrices(plan, period).concat(PAID_PLAN_PRICES[plan][period]).includes(amount);
    if (!okAmount) {
      console.warn(`Subscription ${row.paypalSubscriptionId}: payment ${amount} doesn't match ${plan} ${period}`);
    } else {
      // Claim this payment so it's applied exactly once
      const claimed = await db
        .update(subscriptions)
        .set({ lastPaymentAt: paidAt })
        .where(
          and(
            eq(subscriptions.id, row.id),
            sql`(${subscriptions.lastPaymentAt} IS NULL OR ${subscriptions.lastPaymentAt} < ${paidAt})`,
          ),
        )
        .returning({ id: subscriptions.id });
      if (claimed.length > 0) {
        const user = await storage.getUser(row.userId);
        if (user) {
          let expires = extendPlan(user.subscriptionTier, user.planExpiresAt, plan, period);
          if (next && next.getTime() + GRACE_MS > expires.getTime()) expires = new Date(next.getTime() + GRACE_MS);
          await db.update(users).set({ subscriptionTier: plan, planExpiresAt: expires, updatedAt: new Date() }).where(eq(users.id, user.id));
          await db.insert(payments).values({
            userId: user.id,
            plan,
            period,
            amount,
            paypalOrderId: row.paypalSubscriptionId,
            paypalCaptureId: `sub:${paidAt.toISOString()}`,
          });
          console.log(`Applied auto-renew payment ${amount} for ${user.id} (${plan} ${period}) until ${expires.toISOString()}`);
        }
      }
    }
  }

  const [fresh] = await db.select().from(subscriptions).where(eq(subscriptions.id, row.id));
  return fresh;
}

/** Scheduler: keeps every live subscription in step with PayPal. */
export async function runSubscriptionSync(now = new Date()) {
  if (!process.env.PAYPAL_CLIENT_ID) return 0;
  const rows = await db.select().from(subscriptions).where(inArray(subscriptions.status, LIVE));
  let synced = 0;
  for (const row of rows) {
    const age = now.getTime() - new Date(row.updatedAt ?? 0).getTime();
    const dueSoon = row.nextBillingAt && new Date(row.nextBillingAt).getTime() - now.getTime() < 2 * 86_400_000;
    const pastDue = row.nextBillingAt && new Date(row.nextBillingAt) < now;
    // Near a charge: every run. Otherwise a few times a day. Abandoned approvals: drop after a day.
    if (row.status === "APPROVAL_PENDING" && age > 86_400_000) {
      await db.update(subscriptions).set({ status: "ABANDONED", updatedAt: now }).where(eq(subscriptions.id, row.id));
      continue;
    }
    if (!(dueSoon || pastDue || age > 6 * 3_600_000 || row.status !== "ACTIVE")) continue;
    try {
      await syncSubscription(row);
      synced++;
    } catch (error) {
      console.error(`Subscription sync failed for ${row.paypalSubscriptionId}:`, (error as Error)?.message);
    }
  }
  return synced;
}

export async function activeSubscription(userId: string): Promise<Subscription | null> {
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), inArray(subscriptions.status, ["ACTIVE", "SUSPENDED", "APPROVED"])))
    .orderBy(desc(subscriptions.createdAt))
    .limit(1);
  return row ?? null;
}

export async function cancelSubscription(row: Subscription, reason: string) {
  try {
    await pp("POST", `/v1/billing/subscriptions/${row.paypalSubscriptionId}/cancel`, { reason: reason.slice(0, 120) });
  } catch (error) {
    // Already cancelled or expired at PayPal is fine; anything else is a real failure
    if (!/422|UNPROCESSABLE|SUBSCRIPTION_STATUS_INVALID/.test(String((error as Error)?.message))) throw error;
  }
  await db.update(subscriptions).set({ status: "CANCELLED", cancelledAt: new Date(), updatedAt: new Date() }).where(eq(subscriptions.id, row.id));
}

/* ---------------- routes ---------------- */

export function registerSubscriptionRoutes(app: Express, requireAuth: RequestHandler, requireAccountOwner: RequestHandler) {
  const from = (v: unknown) => (v === "onboarding" ? "onboarding" : "billing");

  // Start auto-renew: creates the PayPal subscription and returns the approval page
  app.post("/paypal/subscribe", requireAuth, requireAccountOwner, async (req: any, res) => {
    const { plan, period = "monthly" } = req.body ?? {};
    if (!isPaidPlanId(plan) || !isBillingPeriod(period)) return res.status(400).json({ error: "Invalid plan" });
    const userId = req.user.claims.sub;
    const existing = await activeSubscription(userId);
    if (existing) {
      return res.status(409).json({ error: "Auto-renew is already on. Turn it off first to switch plans." });
    }
    try {
      const planId = await ensurePlan(plan, period);
      const origin = `${req.protocol}://${req.get("host")}`;
      const f = from(req.body?.from);
      const sub = await pp("POST", "/v1/billing/subscriptions", {
        plan_id: planId,
        custom_id: `${userId}:${plan}:${period}`,
        application_context: {
          brand_name: "ProfitPad",
          user_action: "SUBSCRIBE_NOW",
          shipping_preference: "NO_SHIPPING",
          return_url: `${origin}/paypal/subscribe/return?from=${f}`,
          cancel_url: `${origin}/${f}?checkout=cancelled`,
        },
      });
      const approve = (sub.links ?? []).find((l: any) => l.rel === "approve")?.href;
      if (!sub.id || !approve) throw new Error("PayPal did not return an approval link");
      await db.insert(subscriptions).values({ userId, paypalSubscriptionId: sub.id, plan, period, status: sub.status ?? "APPROVAL_PENDING" });
      res.json({ url: approve });
    } catch (error) {
      console.error("Failed to start PayPal subscription:", (error as Error)?.message);
      res.status(500).json({ error: "Couldn't start checkout" });
    }
  });

  // PayPal returns here with ?subscription_id=
  app.get("/paypal/subscribe/return", async (req: any, res) => {
    const f = from(req.query.from);
    const subId = typeof req.query.subscription_id === "string" ? req.query.subscription_id : "";
    if (!req.session?.userId) return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    if (!subId) return res.redirect(`/${f}?checkout=failed`);
    requireAuth(req, res, async (err?: unknown) => {
      if (err) return res.redirect(`/${f}?checkout=failed`);
      const userId = req.user.claims.sub;
      const [row] = await db
        .select()
        .from(subscriptions)
        .where(and(eq(subscriptions.paypalSubscriptionId, subId), eq(subscriptions.userId, userId)));
      if (!row) return res.redirect(`/${f}?checkout=failed`);
      try {
        // The first charge usually lands within seconds of approval
        let synced = await syncSubscription(row);
        for (let i = 0; i < 5 && !synced.lastPaymentAt && LIVE.includes(synced.status); i++) {
          await new Promise((r) => setTimeout(r, 2000));
          synced = await syncSubscription(synced);
        }
        if (synced.lastPaymentAt) return res.redirect("/billing?checkout=success");
        if (["ACTIVE", "APPROVED"].includes(synced.status)) return res.redirect("/billing?checkout=pending");
        return res.redirect(`/${f}?checkout=failed`);
      } catch (error) {
        console.error("Failed to confirm PayPal subscription:", (error as Error)?.message);
        res.redirect(`/${f}?checkout=pending`);
      }
    });
  });

  app.get("/api/billing/auto-renew", requireAuth, async (req: any, res) => {
    const ownerId = req.user.claims.sub;
    const row = await activeSubscription(ownerId);
    res.json(
      row
        ? { on: true, status: row.status, plan: row.plan, period: row.period, nextBillingAt: row.nextBillingAt, amount: PAID_PLAN_PRICES[row.plan as PaidPlanId]?.[row.period as BillingPeriod] }
        : { on: false },
    );
  });

  app.post("/api/billing/auto-renew/cancel", requireAuth, requireAccountOwner, async (req: any, res) => {
    const row = await activeSubscription(req.user.claims.sub);
    if (!row) return res.json({ ok: true });
    try {
      await cancelSubscription(row, "Turned off by the customer in ProfitPad");
      console.log(`User ${row.userId} turned off auto-renew (${row.paypalSubscriptionId})`);
      res.json({ ok: true });
    } catch (error) {
      console.error("Failed to cancel PayPal subscription:", (error as Error)?.message);
      res.status(502).json({ message: "PayPal didn't confirm the cancellation. Please try again." });
    }
  });
}
