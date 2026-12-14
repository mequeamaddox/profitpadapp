import type { Express, RequestHandler } from "express";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, pool } from "./db";
import { payments, users } from "@shared/schema";
import { activeSubscription, cancelSubscription } from "./subscriptions";
import { isPaidPlanId, trialActive } from "@shared/plans";

/**
 * Admin dashboard API: signups, plans and payments, plus a few account
 * actions (grant time, change plan, downgrade after a refund).
 * Only users with is_admin = true can use it.
 */

export const requireAdmin: RequestHandler = async (req: any, res, next) => {
  const userId = req.user?.claims?.userId;
  if (!userId) return res.status(401).json({ message: "Unauthorized" });
  const [me] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, userId));
  if (!me?.isAdmin) return res.status(403).json({ message: "Admins only" });
  next();
};

type Status = "paying" | "trial" | "no_plan" | "expired" | "teammate" | "admin";

function statusOf(u: { isAdmin: boolean | null; teamOwnerId: string | null; subscriptionTier: string | null; planExpiresAt: Date | null; trialEndsAt: Date | null }): Status {
  if (u.isAdmin) return "admin";
  if (u.teamOwnerId) return "teammate";
  if (trialActive(u)) return "trial";
  if (!u.subscriptionTier || u.subscriptionTier === "trial") return "no_plan";
  if (u.planExpiresAt && new Date(u.planExpiresAt) < new Date()) return "expired";
  return "paying";
}

const money = (n: number) => Math.round(n * 100) / 100;

export function registerAdminRoutes(app: Express, requireAuth: RequestHandler) {
  const guard = [requireAuth, requireAdmin];

  app.get("/api/admin/overview", ...guard, async (_req, res) => {
    const { rows: list } = await pool.query(
      `SELECT id, is_admin, team_owner_id, subscription_tier, plan_expires_at, trial_ends_at, created_at FROM users`,
    );
    const all = list.map((u: any) => ({
      ...u,
      status: statusOf({
        isAdmin: u.is_admin,
        teamOwnerId: u.team_owner_id,
        subscriptionTier: u.subscription_tier,
        planExpiresAt: u.plan_expires_at,
        trialEndsAt: u.trial_ends_at,
      }),
    }));
    const customers = all.filter((u) => u.status !== "admin" && u.status !== "teammate");
    const now = Date.now();
    const since = (days: number) => customers.filter((u) => now - new Date(u.created_at).getTime() < days * 86_400_000).length;
    const count = (s: Status) => all.filter((u) => u.status === s).length;

    const { rows: pay } = await pool.query(
      `SELECT amount::float AS amount, created_at, refunded_at FROM payments`,
    );
    const live = pay.filter((p: any) => !p.refunded_at);
    const revenue = (days?: number) =>
      money(live.filter((p: any) => !days || now - new Date(p.created_at).getTime() < days * 86_400_000).reduce((t: number, p: any) => t + p.amount, 0));

    // Signups per day, last 30 days (UTC)
    const byDay: { day: string; signups: number; paid: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
      byDay.push({ day: d, signups: 0, paid: 0 });
    }
    const idx = new Map(byDay.map((d, i) => [d.day, i]));
    for (const u of customers) {
      const i = idx.get(new Date(u.created_at).toISOString().slice(0, 10));
      if (i !== undefined) byDay[i].signups++;
    }
    for (const p of live) {
      const i = idx.get(new Date(p.created_at).toISOString().slice(0, 10));
      if (i !== undefined) byDay[i].paid++;
    }

    const paying = count("paying");
    res.json({
      signups: { total: customers.length, today: since(1), week: since(7), month: since(30) },
      status: { paying, trial: count("trial"), noPlan: count("no_plan"), expired: count("expired"), teammates: count("teammate"), admins: count("admin") },
      conversion: customers.length ? Math.round((paying / customers.length) * 1000) / 10 : 0,
      revenue: { allTime: revenue(), month: revenue(30), week: revenue(7), payments: live.length, refunds: pay.length - live.length },
      byDay,
    });
  });

  app.get("/api/admin/users", ...guard, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT u.id, u.email, u.first_name, u.last_name, u.subscription_tier, u.plan_expires_at, u.trial_ends_at,
             u.is_admin, u.team_owner_id, o.email AS team_owner_email,
             u.created_at, u.last_login_at,
             (SELECT count(*)::int FROM inventory_items i WHERE i.user_id = u.id) AS items,
             (SELECT count(*)::int FROM sales_records s WHERE s.user_id = u.id) AS sales,
             (SELECT coalesce(sum(p.amount), 0)::float FROM payments p WHERE p.user_id = u.id AND p.refunded_at IS NULL) AS paid,
             (SELECT max(p.created_at) FROM payments p WHERE p.user_id = u.id) AS last_payment
      FROM users u LEFT JOIN users o ON o.id = u.team_owner_id
      ORDER BY u.created_at DESC`);
    res.json(
      rows.map((u: any) => ({
        id: u.id,
        email: u.email,
        name: [u.first_name, u.last_name].filter(Boolean).join(" ") || null,
        plan: u.subscription_tier,
        planExpiresAt: u.plan_expires_at,
        status: statusOf({ isAdmin: u.is_admin, teamOwnerId: u.team_owner_id, subscriptionTier: u.subscription_tier, planExpiresAt: u.plan_expires_at, trialEndsAt: u.trial_ends_at }),
        trialEndsAt: u.trial_ends_at,
        teamOwnerEmail: u.team_owner_email,
        createdAt: u.created_at,
        lastLoginAt: u.last_login_at,
        items: u.items,
        sales: u.sales,
        paid: money(u.paid),
        lastPayment: u.last_payment,
      })),
    );
  });

  app.get("/api/admin/users/:id/payments", ...guard, async (req, res) => {
    const rows = await db.select().from(payments).where(eq(payments.userId, req.params.id)).orderBy(desc(payments.createdAt));
    res.json(rows);
  });

  app.get("/api/admin/payments", ...guard, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT p.*, u.email FROM payments p JOIN users u ON u.id = p.user_id
      ORDER BY p.created_at DESC LIMIT 100`);
    res.json(rows);
  });

  // Set a plan: { plan, days } (days omitted or null = no expiry)
  app.post("/api/admin/users/:id/plan", ...guard, async (req, res) => {
    const { plan, days } = req.body ?? {};
    if (!isPaidPlanId(plan)) return res.status(400).json({ message: "Choose a plan" });
    const d = days === null || days === undefined || days === "" ? null : Number(days);
    if (d !== null && !(d > 0 && d <= 3650)) return res.status(400).json({ message: "Days must be 1–3650" });
    const [u] = await db
      .update(users)
      .set({ subscriptionTier: plan, planExpiresAt: d === null ? null : new Date(Date.now() + d * 86_400_000), updatedAt: new Date() })
      .where(eq(users.id, req.params.id))
      .returning({ id: users.id });
    if (!u) return res.status(404).json({ message: "User not found" });
    console.log(`Admin ${(req as any).user.claims.userId} set ${req.params.id} to ${plan} (${d ?? "no expiry"} days)`);
    res.json({ ok: true });
  });

  // Add time to the current plan: { days }
  app.post("/api/admin/users/:id/extend", ...guard, async (req, res) => {
    const days = Number(req.body?.days);
    if (!(days > 0 && days <= 3650)) return res.status(400).json({ message: "Days must be 1–3650" });
    const [u] = await db.select().from(users).where(eq(users.id, req.params.id));
    if (!u) return res.status(404).json({ message: "User not found" });
    if (!u.subscriptionTier || u.subscriptionTier === "trial") {
      return res.status(400).json({ message: "They don't have a plan. Use Set plan instead." });
    }
    if (!u.planExpiresAt) return res.status(400).json({ message: "Their plan doesn't expire" });
    const from = Math.max(Date.now(), new Date(u.planExpiresAt).getTime());
    await db
      .update(users)
      .set({ planExpiresAt: new Date(from + days * 86_400_000), updatedAt: new Date() })
      .where(eq(users.id, u.id));
    res.json({ ok: true });
  });

  // After refunding in PayPal: end their plan and mark their latest payment refunded
  app.post("/api/admin/users/:id/downgrade", ...guard, async (req, res) => {
    const [u] = await db
      .update(users)
      .set({ subscriptionTier: "trial", planExpiresAt: null, updatedAt: new Date() })
      .where(eq(users.id, req.params.id))
      .returning({ id: users.id });
    if (!u) return res.status(404).json({ message: "User not found" });
    // Stop any auto-renew so PayPal doesn't charge them again
    const sub = await activeSubscription(u.id);
    if (sub) {
      try {
        await cancelSubscription(sub, "Plan ended by ProfitPad after a refund");
      } catch (error) {
        console.error(`Couldn't cancel auto-renew for ${u.id}:`, (error as Error)?.message);
      }
    }
    let refunded = 0;
    if (req.body?.markRefunded !== false) {
      const [latest] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.userId, u.id), isNull(payments.refundedAt)))
        .orderBy(desc(payments.createdAt))
        .limit(1);
      if (latest) {
        await db.update(payments).set({ refundedAt: new Date() }).where(eq(payments.id, latest.id));
        refunded = 1;
      }
    }
    console.log(`Admin ${(req as any).user.claims.userId} downgraded ${u.id} (refund marked: ${refunded})`);
    res.json({ ok: true, refundedPayments: refunded });
  });
}

