import { eq } from "drizzle-orm";
import { db, pool } from "./db";
import { users } from "@shared/schema";
import { appUrl, emailEnabled, escapeHtml, sendEmail } from "./email";

/**
 * Emails ProfitPad's admins when someone signs up or pays.
 *
 * Goes to every account with is_admin = true, or to ADMIN_NOTIFY_EMAILS
 * (comma-separated) if that's set. ADMIN_NOTIFICATIONS=off turns it off.
 * Never blocks or breaks the signup / payment it reports on.
 */
async function adminRecipients(): Promise<string[]> {
  const override = process.env.ADMIN_NOTIFY_EMAILS?.split(",").map((s) => s.trim()).filter(Boolean);
  if (override?.length) return override;
  const rows = await db.select({ email: users.email }).from(users).where(eq(users.isAdmin, true));
  return rows.map((r) => r.email).filter((e): e is string => !!e);
}

function card(title: string, rows: [string, string][], footer: string) {
  const body = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#64748b;font-size:14px;width:130px">${escapeHtml(k)}</td><td style="padding:6px 0;font-size:14px;font-weight:600">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  return `
  <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f8fafc;padding:20px 12px;color:#0f172a">
    <div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:22px">
      <div style="font-weight:800;color:#047857">ProfitPad</div>
      <h2 style="font-size:19px;margin:10px 0 12px">${escapeHtml(title)}</h2>
      <table style="width:100%;border-collapse:collapse">${body}</table>
      <p style="margin:18px 0 0"><a href="${appUrl()}/admin" style="background:#059669;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">Open Admin</a></p>
      <p style="margin:14px 0 0;font-size:12px;color:#94a3b8">${escapeHtml(footer)}</p>
    </div>
  </div>`;
}

async function notify(subject: string, title: string, rows: [string, string][], footer: string) {
  if (!emailEnabled() || process.env.ADMIN_NOTIFICATIONS === "off") return;
  try {
    const to = await adminRecipients();
    const text = `${title}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${appUrl()}/admin\n\n${footer}`;
    for (const recipient of to) {
      await sendEmail({ to: recipient, subject, text, html: card(title, rows, footer) });
    }
  } catch (error) {
    console.error("Admin notification failed:", (error as Error)?.message);
  }
}

async function todaysCounts() {
  const { rows } = await pool.query(`
    SELECT
      (SELECT count(*)::int FROM users WHERE created_at >= (date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York') AT TIME ZONE 'UTC' AND NOT coalesce(is_admin, false)) AS signups_today,
      (SELECT count(*)::int FROM users WHERE NOT coalesce(is_admin, false) AND team_owner_id IS NULL) AS total,
      (SELECT coalesce(sum(amount), 0)::float FROM payments WHERE refunded_at IS NULL) AS revenue`);
  return rows[0] as { signups_today: number; total: number; revenue: number };
}

const when = () =>
  new Date().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }) + " ET";

/** Fire-and-forget: call without awaiting. */
export function notifyNewSignup(user: { email: string | null; firstName?: string | null; lastName?: string | null }) {
  void (async () => {
    const c = await todaysCounts().catch(() => null);
    const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || "(no name)";
    await notify(
      `New ProfitPad signup: ${user.email}`,
      "Someone just signed up",
      [
        ["Email", user.email ?? "(none)"],
        ["Name", name],
        ["When", when()],
        ...(c ? ([["Signups today", String(c.signups_today)], ["Total accounts", String(c.total)]] as [string, string][]) : []),
      ],
      "They haven't paid yet: new accounts pick a plan right after signing up.",
    );
  })();
}

const PLAN_NAMES: Record<string, string> = { starter: "Starter", professional: "Professional", enterprise: "Enterprise" };

/** Fire-and-forget: call without awaiting. */
export function notifyPayment(p: { userId: string; plan: string; period: string; amount: string; captureId: string }) {
  void (async () => {
    const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, p.userId)).catch(() => []);
    const c = await todaysCounts().catch(() => null);
    await notify(
      `💰 $${p.amount} from ${u?.email ?? "a customer"} (${PLAN_NAMES[p.plan] ?? p.plan} ${p.period})`,
      `New payment: $${p.amount}`,
      [
        ["Customer", u?.email ?? p.userId],
        ["Plan", `${PLAN_NAMES[p.plan] ?? p.plan} (${p.period})`],
        ["Amount", `$${p.amount}`],
        ["When", when()],
        ["PayPal capture", p.captureId],
        ...(c ? ([["Revenue to date", `$${c.revenue.toFixed(2)}`]] as [string, string][]) : []),
      ],
      "Refunds are done in PayPal; then use End plan in Admin.",
    );
  })();
}
