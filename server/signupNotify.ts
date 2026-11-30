import { eq } from "drizzle-orm";
import { db } from "./db";
import { users } from "@shared/schema";
import { appUrl, emailEnabled, escapeHtml, sendEmail } from "./email";

/**
 * Who hears about new sign-ups: the addresses in SIGNUP_NOTIFY_EMAIL
 * (comma-separated) if set, otherwise every admin account.
 */
async function recipients(): Promise<string[]> {
  const fromEnv = (process.env.SIGNUP_NOTIFY_EMAIL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (fromEnv.length) return fromEnv;

  const admins = await db.select({ email: users.email }).from(users).where(eq(users.isAdmin, true));
  return admins.map((a) => a.email).filter((e): e is string => !!e);
}

/** Emails the owner that someone new signed up. Never throws — a failed alert must not break sign-up. */
export async function notifyNewSignup(user: {
  email: string | null;
  firstName?: string | null;
  lastName?: string | null;
}) {
  try {
    if (!emailEnabled()) return;
    const to = await recipients();
    if (!to.length) return;

    const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || "(no name given)";
    const email = user.email || "(no email)";
    const when = new Date().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
    const adminLink = `${appUrl()}/admin`;

    const text = `New ProfitPad sign-up\n\nName: ${name}\nEmail: ${email}\nSigned up: ${when} ET\nPlan: Free trial\n\nSee all users: ${adminLink}`;
    const html = `
      <div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
        <h2 style="color:#15803d;margin:0 0 12px">🎉 New ProfitPad sign-up</h2>
        <table cellpadding="4" style="border-collapse:collapse">
          <tr><td><b>Name</b></td><td>${escapeHtml(name)}</td></tr>
          <tr><td><b>Email</b></td><td>${escapeHtml(email)}</td></tr>
          <tr><td><b>Signed up</b></td><td>${escapeHtml(when)} ET</td></tr>
          <tr><td><b>Plan</b></td><td>Free trial</td></tr>
        </table>
        <p><a href="${adminLink}" style="color:#15803d">See all users</a></p>
      </div>`;

    for (const addr of to) {
      await sendEmail({ to: addr, subject: `New sign-up: ${name} (${email})`, text, html }).catch((err) =>
        console.error("Signup notification failed:", err),
      );
    }
  } catch (err) {
    console.error("Signup notification error:", err);
  }
}
