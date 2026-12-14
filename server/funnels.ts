import crypto from "crypto";
import type { Express, RequestHandler } from "express";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "./db";
import { emailLog, emailSuppressions, leads, payments, subscriptions, users, type User } from "@shared/schema";
import { MONEY_BACK_DAYS, PAID_PLAN_PRICES, PROMO, TRIAL_DAYS, activePromo, SUPPORT_EMAIL } from "@shared/plans";
import { feeRule } from "@shared/fees";
import { appUrl, emailEnabled, escapeHtml, sendEmail } from "./email";

/*
 * Email funnel. Four sequences, all driven by what's in the database:
 *   lead     – asked for the free cheat sheet on the homepage
 *   trial    – on the free trial, or it just ended without a plan
 *   nopay    – older accounts made before the trial existed, no plan
 *   welcome  – just bought their first plan
 *   renew    – plan is about to run out (plans don't auto-renew)
 *
 * Every send is claimed in email_log first (unique recipient+campaign+step),
 * so restarts and overlapping runs never send twice. Unsubscribed addresses
 * are in email_suppressions and get nothing from here.
 *
 * Marketing sequences (lead, nopay, welcome) only run once COMPANY_ADDRESS is
 * set, because US law (CAN-SPAM) requires a postal address in them.
 */

const FROM = "ProfitPad <hello@profitpadapp.com>";
// Accounts and first payments before this don't get the nopay/welcome sequences
const FUNNEL_START = new Date("2026-11-30T23:00:00Z");
const MAX_PER_RUN = 60;

const H = 3_600_000;
const D = 24 * H;

const lower = (e: string) => e.trim().toLowerCase();
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;
const companyAddress = () => (process.env.COMPANY_ADDRESS || "").trim();
export const marketingEnabled = () => emailEnabled() && companyAddress().length > 0;

function stopToken(email: string) {
  return crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update(`funnel:${email}`).digest("base64url");
}
const stopUrl = (email: string) => `${appUrl()}/api/email/stop?e=${encodeURIComponent(email)}&t=${stopToken(email)}`;

/* ---------------- layout ---------------- */

interface Mail {
  subject: string;
  preheader: string;
  /** Paragraphs and blocks of HTML; plain text is derived from `text` */
  html: string;
  text: string;
  cta?: { label: string; url: string };
}

function render(to: string, m: Mail) {
  const unsub = stopUrl(to);
  const address = companyAddress();
  const cta = m.cta
    ? `<p style="margin:28px 0 4px"><a href="${m.cta.url}" style="background:#15845b;color:#fff;padding:13px 22px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">${escapeHtml(m.cta.label)}</a></p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f6f8f7">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(m.preheader)}</span>
  <div style="padding:24px 12px;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#111d1a;font-size:16px;line-height:1.55">
    <div style="max-width:540px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e0e6e3">
      <div style="font-weight:800;font-size:18px;color:#15845b">ProfitPad</div>
      ${m.html}
      ${cta}
    </div>
    <p style="max-width:540px;margin:16px auto 0;font-size:12px;color:#65726d;text-align:center;line-height:1.5">
      You're getting this because you signed up at profitpadapp.com. <a href="${unsub}" style="color:#65726d">Unsubscribe</a><br>
      Questions? Just reply or write ${SUPPORT_EMAIL}${address ? `<br>ProfitPad · ${escapeHtml(address)}` : ""}
    </p>
  </div></body></html>`;
  const text = [
    m.text.trim(),
    m.cta ? `\n${m.cta.label}: ${m.cta.url}` : "",
    `\n---\nUnsubscribe: ${unsub}\nQuestions? Reply or write ${SUPPORT_EMAIL}${address ? `\nProfitPad · ${address}` : ""}`,
  ].join("\n");
  return {
    subject: m.subject,
    html,
    text,
    headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

const p = (s: string) => `<p style="margin:14px 0">${s}</p>`;
const h1 = (s: string) => `<h1 style="font-size:22px;line-height:1.25;margin:16px 0 6px">${s}</h1>`;
const hi = (name?: string | null) => `Hi ${escapeHtml(name?.trim() || "there")},`;
const usd = (n: number) => `$${n.toFixed(2)}`;

function promoLine(now: Date) {
  const promo = activePromo(now);
  if (!promo) return null;
  const ends = new Date(promo.endsAt).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", hour: "numeric", minute: "2-digit" });
  return {
    html: `<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#fff1f2;border:1px solid #fecdd3"><b>${escapeHtml(promo.name)}:</b> ${promo.percentOff}% off yearly plans. Starter is ${usd(+promo.prices.starter)} for the whole year. Ends ${ends} ET.</div>`,
    text: `${promo.name}: ${promo.percentOff}% off yearly plans. Starter is ${usd(+promo.prices.starter)} for the whole year. Ends ${ends} ET.`,
  };
}

/* ---------------- content ---------------- */

const FEE_ROWS = ["ebay", "poshmark", "mercari", "depop", "etsy", "facebook marketplace", "amazon"]
  .map((k) => ({ name: k.replace(/\b\w/g, (c) => c.toUpperCase()), rule: feeRule(k) }))
  .filter((r) => r.rule);

function cheatSheet(): Mail {
  const app = appUrl();
  const feeTable = `<table role="presentation" style="width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:15px">
    ${FEE_ROWS.map(
      (r) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #e0e6e3;font-weight:600">${escapeHtml(r.name)}</td><td style="padding:8px 0;border-bottom:1px solid #e0e6e3;text-align:right;color:#65726d">${escapeHtml(r.rule!.note)}</td></tr>`,
    ).join("")}
  </table><p style="margin:4px 0 0;font-size:13px;color:#65726d">Typical seller fees. They vary by category, store level and promotions, so always check your own payouts.</p>`;
  const writeOffs = [
    "Inventory you bought to resell (counted when it sells)",
    "Shipping labels, boxes, poly mailers, tape and printer ink",
    "Marketplace and payment-processing fees",
    "Miles driven for sourcing, post office runs and supply pickups",
    "Storage units, shelving, a label printer or a scale",
    "Phone and internet, for the share used for the business",
    "Subscriptions you use to run the business (crosslisters, ProfitPad)",
  ];
  return {
    subject: "Your Reseller Fee & Write-Off Cheat Sheet 📦",
    preheader: "Marketplace fees, what you can write off, and the real-profit formula.",
    html:
      h1("Your Reseller Cheat Sheet") +
      p("Here it is, as promised. Save this email, you'll want it at tax time.") +
      `<h2 style="font-size:17px;margin:22px 0 4px">1. What each marketplace takes</h2>${feeTable}` +
      `<h2 style="font-size:17px;margin:22px 0 4px">2. Common reseller write-offs</h2><ul style="margin:6px 0;padding-left:20px">${writeOffs.map((w) => `<li style="margin:4px 0">${w}</li>`).join("")}</ul><p style="margin:4px 0 0;font-size:13px;color:#65726d">General info, not tax advice. Your tax preparer has the final say for your situation.</p>` +
      `<h2 style="font-size:17px;margin:22px 0 4px">3. The real-profit formula</h2>` +
      `<div style="padding:14px 16px;border-radius:12px;background:#e8f7f0;font-weight:700">Sale price − what you paid − marketplace fee − shipping − supplies = real profit</div>` +
      p("Example: you sell a jacket for $40 that you paid $8 for. It feels like $32 profit. After eBay's fee (about $5.70) and a $7.50 label, it's really <b>$18.80</b>.") +
      p("ProfitPad does this math on every sale automatically: fees filled in for you, expenses and mileage tracked, and your real profit on one screen."),
    text: `Your Reseller Cheat Sheet

1. What each marketplace takes
${FEE_ROWS.map((r) => `- ${r.name}: ${r.rule!.note}`).join("\n")}
(Typical fees; they vary by category, store level and promotions.)

2. Common reseller write-offs
${writeOffs.map((w) => `- ${w}`).join("\n")}
(General info, not tax advice. Your tax preparer has the final say.)

3. The real-profit formula
Sale price - what you paid - marketplace fee - shipping - supplies = real profit

Example: a $40 sale you paid $8 for feels like $32 profit. After eBay's fee (about $5.70) and a $7.50 label, it's really $18.80.

ProfitPad does this math on every sale automatically.`,
    cta: { label: "See how ProfitPad works", url: `${app}/?utm_source=email&utm_campaign=lead0` },
  };
}

function leadStep(step: number, now: Date): Mail | null {
  const app = appUrl();
  const promo = promoLine(now);
  switch (step) {
    case 0:
      return cheatSheet();
    case 1:
      return {
        subject: "The $32 flip that was really $18",
        preheader: "Where reseller profit quietly disappears.",
        html:
          h1("Where your profit goes") +
          p("Most flippers know what they sold. Very few know what they <i>made</i>.") +
          p("Fees, labels, mailers, the gas to get there. Each one is small. Together they can eat a third of a sale, and you only find out at tax time, if ever.") +
          p("The fix isn't a better spreadsheet. It's having every sale do the math the moment you log it: price, cost, fee and shipping in, real profit out.") +
          p("That's the whole idea behind ProfitPad."),
        text: `Most flippers know what they sold. Very few know what they made.

Fees, labels, mailers, the gas to get there. Each one is small. Together they can eat a third of a sale, and you only find out at tax time, if ever.

The fix isn't a better spreadsheet. It's having every sale do the math the moment you log it. That's the whole idea behind ProfitPad.`,
        cta: { label: "See your real profit", url: `${app}/?utm_source=email&utm_campaign=lead1` },
      };
    case 2:
      return {
        subject: "Your sourcing trips are worth money (if you log them)",
        preheader: "The deduction most resellers leave on the table.",
        html:
          h1("Log the miles") +
          p("Every drive to a thrift store, estate sale, the post office or a supply run is business mileage. The IRS lets you deduct it at the standard mileage rate, and for a lot of resellers it's the single biggest write-off they skip.") +
          p("The catch: you need a record. Date, miles, why you went. Trying to rebuild that in April doesn't work.") +
          p("In ProfitPad you log a trip in a few seconds (round trip in one tap), and it adds up your deduction for the year and exports it for your tax preparer.") +
          `<p style="margin:4px 0 0;font-size:13px;color:#65726d">General info, not tax advice.</p>`,
        text: `Every drive to a thrift store, estate sale, the post office or a supply run is business mileage. The IRS lets you deduct it at the standard mileage rate, and for many resellers it's the biggest write-off they skip.

The catch: you need a record. In ProfitPad you log a trip in seconds and it adds up your deduction for the year.

(General info, not tax advice.)`,
        cta: { label: "Start tracking", url: `${app}/?utm_source=email&utm_campaign=lead2` },
      };
    case 3:
      return {
        subject: "The cash sitting on your shelves",
        preheader: "Old inventory is money you already spent.",
        html:
          h1("Your shelves are a bank account") +
          p("Every item you haven't sold is money you already spent. When it sits for 60, 90, 120 days, that cash is stuck, and it's usually worth a price drop or a second marketplace.") +
          p("ProfitPad shows how much cash is tied up in unsold stock and how long it's been sitting, and flags items that are going stale so you can move them.") +
          p("Buying bins or pallets? Lots &amp; Bundles splits what you paid across every item, so you can see when a lot has paid for itself."),
        text: `Every item you haven't sold is money you already spent. When it sits 60, 90, 120 days, that cash is stuck.

ProfitPad shows how much cash is tied up in unsold stock and flags items going stale. Buying bins or pallets? Lots & Bundles splits what you paid across every item so you can see when a lot has paid for itself.`,
        cta: { label: "See ProfitPad", url: `${app}/?utm_source=email&utm_campaign=lead3` },
      };
    case 4:
      return {
        subject: "Ready to stop guessing?",
        preheader: `Plans from $${PAID_PLAN_PRICES.starter.monthly}/mo, with a ${MONEY_BACK_DAYS}-day money-back guarantee.`,
        html:
          h1("Know your real profit, starting today") +
          p("Over the last week we've covered fees, write-offs, mileage and stuck inventory. ProfitPad puts all of it in one place:") +
          `<ul style="margin:6px 0;padding-left:20px">
            <li style="margin:4px 0">Marketplace fees filled in automatically on every sale</li>
            <li style="margin:4px 0">Import your eBay and Amazon sales from their reports</li>
            <li style="margin:4px 0">Expenses, mileage and your deduction, ready for tax time</li>
            <li style="margin:4px 0">Profit by marketplace and by where you source</li>
            <li style="margin:4px 0">A Monday email with last week's profit</li>
          </ul>` +
          (promo ? promo.html : "") +
          p(`Plans start at $${PAID_PLAN_PRICES.starter.monthly}/month, and if it's not for you, you get your money back within ${MONEY_BACK_DAYS} days. No questions.`),
        text: `ProfitPad puts it all in one place: fees filled in automatically, eBay and Amazon imports, expenses and mileage for tax time, profit by marketplace and source, and a Monday profit email.
${promo ? `\n${promo.text}\n` : ""}
Plans start at $${PAID_PLAN_PRICES.starter.monthly}/month, with a ${MONEY_BACK_DAYS}-day money-back guarantee.`,
        cta: { label: "Get started", url: `${app}/register?utm_source=email&utm_campaign=lead4` },
      };
  }
  return null;
}

function trialStep(step: string, user: User, ends: Date, now: Date): Mail | null {
  const app = appUrl();
  const promo = promoLine(now);
  const endsOn = ends.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "America/New_York" });
  const pick = { label: "Pick your plan", url: `${app}/onboarding?utm_source=email&utm_campaign=trial_${step}` };
  switch (step) {
    case "start":
      return {
        subject: "Your free trial is on. Do these 3 things first",
        preheader: `${TRIAL_DAYS} days of full access, no card needed.`,
        html:
          h1("Your free trial has started") +
          p(hi(user.firstName)) +
          p(`You have full access to ProfitPad for ${TRIAL_DAYS} days, no card needed. The fastest way to see what it does:`) +
          `<ol style="margin:6px 0;padding-left:20px">
            <li style="margin:6px 0"><b>Log one sale you made this week.</b> Pick the marketplace and the fee fills itself in.</li>
            <li style="margin:6px 0"><b>Add your last sourcing trip</b> to the mileage log. It adds up your deduction for the year.</li>
            <li style="margin:6px 0"><b>Import your eBay or Amazon sales</b> from their reports to see your real profit in one go.</li>
          </ol>`,
        text: `${hi(user.firstName)}\n\nYou have full access to ProfitPad for ${TRIAL_DAYS} days, no card needed. Start here:\n1. Log one sale you made this week. The fee fills itself in.\n2. Add your last sourcing trip to the mileage log.\n3. Import your eBay or Amazon sales from their reports.`,
        cta: { label: "Open ProfitPad", url: `${app}/?utm_source=email&utm_campaign=trial_start` },
      };
    case "d2":
      return {
        subject: "What most resellers miss in their first week",
        preheader: "Lots & Bundles, stale inventory and your Monday profit email.",
        html:
          h1("A few things worth trying") +
          p(hi(user.firstName)) +
          `<ul style="margin:6px 0;padding-left:20px">
            <li style="margin:6px 0"><b>Lots &amp; Bundles:</b> bought a bin or pallet? Enter what you paid once and ProfitPad splits it across every item.</li>
            <li style="margin:6px 0"><b>Cash in inventory:</b> see how much money is sitting on your shelves and what's been there 60+ days.</li>
            <li style="margin:6px 0"><b>Profit by source:</b> find out which thrift store or bin actually makes you money.</li>
            <li style="margin:6px 0"><b>Monday email:</b> last week's profit, in your inbox every Monday.</li>
          </ul>` +
          p(`Your trial runs until ${endsOn}.`),
        text: `${hi(user.firstName)}\n\nWorth trying this week: Lots & Bundles for bins and pallets, cash tied up in inventory, profit by sourcing spot, and the Monday profit email.\n\nYour trial runs until ${endsOn}.`,
        cta: { label: "Open ProfitPad", url: `${app}/?utm_source=email&utm_campaign=trial_d2` },
      };
    case "left2":
      return {
        subject: "2 days left in your free trial",
        preheader: `Pick a plan to keep everything you've added. From $${PAID_PLAN_PRICES.starter.monthly}/mo.`,
        html:
          h1("Your trial ends soon") +
          p(hi(user.firstName)) +
          p(`Your free trial ends on ${endsOn}. Pick a plan before then to keep adding sales, expenses and miles without a break. Everything you've added stays put.`) +
          (promo ? promo.html : "") +
          p(`Plans start at $${PAID_PLAN_PRICES.starter.monthly}/month, and your first payment is covered by our ${MONEY_BACK_DAYS}-day money-back guarantee.`),
        text: `${hi(user.firstName)}\n\nYour free trial ends on ${endsOn}. Pick a plan to keep going; everything you've added stays put.\n${promo ? `\n${promo.text}\n` : ""}\nPlans start at $${PAID_PLAN_PRICES.starter.monthly}/month, with a ${MONEY_BACK_DAYS}-day money-back guarantee.`,
        cta: pick,
      };
    case "ended":
      return {
        subject: "Your free trial has ended (your data is saved)",
        preheader: "Pick a plan and pick up right where you left off.",
        html:
          h1("Your trial has ended") +
          p(hi(user.firstName)) +
          p("Your ProfitPad free trial is over. Everything you added is saved. Pick a plan and you'll be right back where you left off.") +
          (promo ? promo.html : "") +
          p(`Plans start at $${PAID_PLAN_PRICES.starter.monthly}/month. ${MONEY_BACK_DAYS}-day money-back guarantee.`),
        text: `${hi(user.firstName)}\n\nYour ProfitPad free trial is over. Everything you added is saved; pick a plan to pick up where you left off.\n${promo ? `\n${promo.text}\n` : ""}\nPlans start at $${PAID_PLAN_PRICES.starter.monthly}/month, ${MONEY_BACK_DAYS}-day money-back guarantee.`,
        cta: pick,
      };
    case "after3":
      return {
        subject: "Quick question",
        preheader: "What would make ProfitPad worth it for you?",
        html:
          p(hi(user.firstName)) +
          p("You tried ProfitPad but didn't pick a plan. Totally fine, but I'm curious: what was missing?") +
          p("Price? A marketplace we don't support? Something confusing? Just hit reply and tell me. A real person reads every answer."),
        text: `${hi(user.firstName)}\n\nYou tried ProfitPad but didn't pick a plan. What was missing? Price, a marketplace, something confusing? Just reply. A real person reads every answer.`,
      };
  }
  return null;
}

function nopayStep(step: string, user: User, now: Date): Mail | null {
  const app = appUrl();
  const promo = promoLine(now);
  const pick = { label: "Pick your plan", url: `${app}/?utm_source=email&utm_campaign=nopay_${step}` };
  switch (step) {
    case "1h":
      return {
        subject: "You're one step from your real profit",
        preheader: "Pick a plan and your dashboard is ready.",
        html:
          h1("Almost there") +
          p(hi(user.firstName)) +
          p("Your ProfitPad account is set up. The last step is picking a plan, then you can add items, log sales and see your real profit right away.") +
          (promo ? promo.html : "") +
          p(`Every plan comes with a ${MONEY_BACK_DAYS}-day money-back guarantee, so there's no risk in trying it.`),
        text: `${hi(user.firstName)}\n\nYour ProfitPad account is set up. The last step is picking a plan.\n${promo ? `\n${promo.text}\n` : ""}\nEvery plan has a ${MONEY_BACK_DAYS}-day money-back guarantee.`,
        cta: pick,
      };
    case "1d":
      return {
        subject: "What you get the minute you're in",
        preheader: "Fees, mileage, imports and your Monday profit email.",
        html:
          h1("Here's what's waiting") +
          `<ul style="margin:6px 0;padding-left:20px">
            <li style="margin:6px 0"><b>Fees filled in for you</b> for eBay, Poshmark, Mercari, Etsy and more</li>
            <li style="margin:6px 0"><b>Import eBay and Amazon sales</b> from their reports, with the real fees</li>
            <li style="margin:6px 0"><b>Mileage and expenses</b> with your deduction added up for tax time</li>
            <li style="margin:6px 0"><b>Lots &amp; Bundles</b> to split what you paid for a bin or pallet</li>
            <li style="margin:6px 0"><b>A Monday email</b> with last week's profit and what's going stale</li>
          </ul>` +
          p(`Plans start at $${PAID_PLAN_PRICES.starter.monthly}/month. ${MONEY_BACK_DAYS}-day money-back guarantee.`),
        text: `What's waiting: fees filled in for you, eBay and Amazon imports, mileage and expenses for tax time, Lots & Bundles for bins and pallets, and a Monday profit email.\n\nPlans start at $${PAID_PLAN_PRICES.starter.monthly}/month with a ${MONEY_BACK_DAYS}-day money-back guarantee.`,
        cta: pick,
      };
    case "3d":
      return {
        subject: "Quick question",
        preheader: "What's holding you back?",
        html:
          p(hi(user.firstName)) +
          p("You made a ProfitPad account but haven't picked a plan yet. Totally fine, but I'm curious: what's holding you back?") +
          p("Price? Not sure it fits how you sell? Something confusing? Just hit reply and tell me. A real person reads every answer."),
        text: `${hi(user.firstName)}\n\nYou made a ProfitPad account but haven't picked a plan yet. What's holding you back? Price, fit, something confusing? Just reply. A real person reads every answer.`,
      };
    case "7d":
      return {
        subject: `Try it free for ${MONEY_BACK_DAYS} days (really)`,
        preheader: "If it's not for you, you get your money back.",
        html:
          h1("Zero risk") +
          p(hi(user.firstName)) +
          p(`Here's the deal: pick any plan, use ProfitPad for up to ${MONEY_BACK_DAYS} days, and if it doesn't earn its keep, email us and you get your money back.`) +
          (promo ? promo.html : "") +
          p("This is the last reminder we'll send about it."),
        text: `${hi(user.firstName)}\n\nPick any plan, use ProfitPad for up to ${MONEY_BACK_DAYS} days, and if it doesn't earn its keep you get your money back.\n${promo ? `\n${promo.text}\n` : ""}\nThis is the last reminder we'll send about it.`,
        cta: pick,
      };
  }
  return null;
}

function saleEndingMail(user: User, now: Date): Mail | null {
  const promo = promoLine(now);
  if (!promo) return null;
  return {
    subject: "⏰ The ProfitPad sale ends tonight",
    preheader: "Last chance for the lowest price of the year.",
    html: h1("Last call") + p(hi(user.firstName)) + promo.html + p(`${MONEY_BACK_DAYS}-day money-back guarantee, as always.`),
    text: `${hi(user.firstName)}\n\n${promo.text}\n\n${MONEY_BACK_DAYS}-day money-back guarantee, as always.`,
    cta: { label: "Grab the sale price", url: `${appUrl()}/?utm_source=email&utm_campaign=sale_end` },
  };
}

function welcomeStep(step: string, user: User): Mail | null {
  const app = appUrl();
  switch (step) {
    case "d0":
      return {
        subject: "Welcome to ProfitPad 🎉 Do these 3 things first",
        preheader: "Ten minutes to your first real-profit number.",
        html:
          h1("You're in!") +
          p(hi(user.firstName)) +
          p("Thanks for joining. Here's the fastest way to your first real-profit number:") +
          `<ol style="margin:6px 0;padding-left:20px">
            <li style="margin:6px 0"><b>Bring in your sales.</b> Import an eBay or Amazon report (Sales → Import), or add a few items and sales by hand.</li>
            <li style="margin:6px 0"><b>Set a monthly profit goal</b> on the dashboard. The Monday email tracks your pace.</li>
            <li style="margin:6px 0"><b>Log your next sourcing trip</b> under Mileage. It adds up your deduction for you.</li>
          </ol>` +
          p("Questions? Just reply. A real person answers."),
        text: `${hi(user.firstName)}\n\nThanks for joining. Fastest way to your first real-profit number:\n1. Bring in your sales: import an eBay or Amazon report (Sales → Import) or add a few by hand.\n2. Set a monthly profit goal on the dashboard.\n3. Log your next sourcing trip under Mileage.\n\nQuestions? Just reply.`,
        cta: { label: "Open ProfitPad", url: app },
      };
    case "d2":
      return {
        subject: "Import a month of sales in 2 minutes",
        preheader: "Your eBay or Amazon report does the typing for you.",
        html:
          h1("Skip the typing") +
          p("Download your Transaction report from eBay (or the Date Range report from Amazon), then in ProfitPad go to <b>Sales → Import</b>. You'll see every sale with the real fees before anything is saved, and re-importing never creates duplicates.") +
          p("Items match your inventory by SKU, so their cost is used for profit automatically."),
        text: `Download your Transaction report from eBay (or Amazon's Date Range report), then go to Sales → Import in ProfitPad. You'll preview every sale with the real fees before saving, and re-imports never duplicate.`,
        cta: { label: "Import sales", url: `${app}/sales` },
      };
    case "d5":
      return {
        subject: "Two features flippers love",
        preheader: "Lots & Bundles and Where You Profit.",
        html:
          h1("Two things worth a look") +
          p("<b>Lots &amp; Bundles.</b> Bought a bin, pallet or bundle for one price? Add it as a lot, list what was inside, and ProfitPad splits the cost across every item. A bar shows when the lot has paid for itself.") +
          p("<b>Where You Profit</b> (under Reports). See which marketplace and which sourcing spots actually make you money, after fees."),
        text: `Lots & Bundles: add a bin or pallet you paid one price for, list what was inside, and ProfitPad splits the cost across every item.\n\nWhere You Profit (Reports): see which marketplaces and sourcing spots actually make you money.`,
        cta: { label: "Try Lots & Bundles", url: `${app}/lots` },
      };
    case "d21":
      return {
        subject: "How's ProfitPad working for you?",
        preheader: "Tell us what would make it better.",
        html:
          p(hi(user.firstName)) +
          p("You've had ProfitPad for about three weeks. How's it going?") +
          p("If something's confusing, missing or not working the way you sell, reply and tell me. That's how the app gets better, and I'd rather fix it for you than have you stuck."),
        text: `${hi(user.firstName)}\n\nYou've had ProfitPad for about three weeks. How's it going? If something's confusing, missing or not working the way you sell, just reply.`,
      };
  }
  return null;
}

function renewMail(step: string, user: User, expires: Date): Mail {
  const when = expires.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
  const renew = { label: "Renew my plan", url: `${appUrl()}/billing?utm_source=email&utm_campaign=renew_${step}` };
  const copy: Record<string, { subject: string; lead: string }> = {
    d14: { subject: `Your ProfitPad plan ends ${when}`, lead: `Heads up: your plan runs through ${when}. It won't renew by itself, so renew before then to keep adding items and sales. Tip: turn on auto-renew when you renew and you'll never have to think about it again.` },
    d3: { subject: `3 days left on your ProfitPad plan`, lead: `Your plan ends ${when}. Renew now and the new time is added on top, so you don't lose a day.` },
    d0: { subject: `Your ProfitPad plan ends today`, lead: `Your plan ends today. After that you can still see everything, but you won't be able to add items, sales or expenses until you renew.` },
    after3: { subject: `Your ProfitPad data is waiting`, lead: `Your plan ended on ${when}. All your items, sales and reports are safe. Renew any time to pick up right where you left off.` },
  };
  const c = copy[step];
  return {
    subject: c.subject,
    preheader: c.lead,
    html: h1(step === "after3" ? "Pick up where you left off" : "Time to renew") + p(hi(user.firstName)) + p(c.lead),
    text: `${hi(user.firstName)}\n\n${c.lead}`,
    cta: renew,
  };
}

function renewNoticeMail(user: User, next: Date, plan: string, period: string): Mail {
  const when = next.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });
  const price = (PAID_PLAN_PRICES as any)[plan]?.[period];
  const lead = `Your ProfitPad plan renews automatically on ${when}${price ? ` for $${price}` : ""} through PayPal. Nothing to do if you want to keep it. To stop it, turn off auto-renew on your Billing page any time before then.`;
  return {
    subject: `Your ProfitPad plan renews on ${when}`,
    preheader: lead,
    html: h1("Renewal coming up") + p(hi(user.firstName)) + p(lead),
    text: `${hi(user.firstName)}\n\n${lead}`,
    cta: { label: "Manage auto-renew", url: `${appUrl()}/billing` },
  };
}

/* ---------------- sending ---------------- */

async function suppressed(): Promise<Set<string>> {
  const rows = await db.select().from(emailSuppressions);
  return new Set(rows.map((r) => r.email));
}

/** Claims the send, then sends. Returns true when an email went out. */
async function sendOnce(to: string, campaign: string, step: string, mail: Mail | null): Promise<boolean> {
  if (!mail) return false;
  const email = lower(to);
  const claimed = await db
    .insert(emailLog)
    .values({ recipient: email, campaign, step })
    .onConflictDoNothing()
    .returning({ id: emailLog.id });
  if (claimed.length === 0) return false;
  try {
    await sendEmail({ to: email, from: FROM, ...render(email, mail) });
    return true;
  } catch (error) {
    // Release the claim so the next run retries
    await db.delete(emailLog).where(eq(emailLog.id, claimed[0].id));
    console.error(`Funnel email ${campaign}/${step} failed:`, (error as Error)?.message);
    return false;
  }
}

async function sentSteps(recipient: string, campaign: string) {
  const rows = await db
    .select({ step: emailLog.step })
    .from(emailLog)
    .where(and(eq(emailLog.recipient, lower(recipient)), eq(emailLog.campaign, campaign)));
  return new Set(rows.map((r) => r.step));
}

const isPaid = (u: User) => !!u.subscriptionTier && u.subscriptionTier !== "trial";

/** One pass over every sequence. Safe to run any number of times. */
export async function runFunnels(now = new Date()) {
  if (!emailEnabled()) return 0;
  const stop = await suppressed();
  let sent = 0;
  const budget = () => sent < MAX_PER_RUN;

  const allUsers = await db.select().from(users).where(and(isNotNull(users.email), isNull(users.teamOwnerId)));
  const userByEmail = new Map(allUsers.map((u) => [lower(u.email!), u]));

  /* renewals: transactional, runs even before the address is set */
  const autoRenew = new Map(
    (await db.select().from(subscriptions).where(inArray(subscriptions.status, ["ACTIVE", "APPROVED", "SUSPENDED"]))).map((s) => [s.userId, s]),
  );
  for (const u of allUsers) {
    if (!budget()) break;
    if (!isPaid(u) || u.isAdmin || !u.planExpiresAt || stop.has(lower(u.email!))) continue;
    const sub = autoRenew.get(u.id);
    if (sub && sub.status === "ACTIVE") {
      // Renews by itself: just a heads-up ~14 days before a yearly charge
      const next = sub.nextBillingAt ? new Date(sub.nextBillingAt) : null;
      const until = next ? next.getTime() - now.getTime() : -1;
      if (next && sub.period === "yearly" && until > 3 * D && until <= 14 * D) {
        if (await sendOnce(u.email!, "renew", `notice:${next.toISOString().slice(0, 10)}`, renewNoticeMail(u, next, sub.plan, sub.period))) sent++;
      }
      continue;
    }
    const exp = new Date(u.planExpiresAt);
    const left = exp.getTime() - now.getTime();
    const step =
      left > 3 * D && left <= 14 * D ? "d14" : left > D && left <= 3 * D ? "d3" : left > -D && left <= D ? "d0" : left <= -3 * D && left > -30 * D ? "after3" : null;
    if (!step) continue;
    // Keyed by the expiry date, so renewing starts a fresh set of reminders
    if (await sendOnce(u.email!, "renew", `${step}:${exp.toISOString().slice(0, 10)}`, renewMail(step, u, exp))) sent++;
  }

  if (!marketingEnabled()) return sent;

  /* signed up, no plan */
  const promo = activePromo(now);
  for (const u of allUsers) {
    if (!budget()) break;
    if (isPaid(u) || u.isAdmin || !u.createdAt || stop.has(lower(u.email!))) continue;
    const age = now.getTime() - new Date(u.createdAt).getTime();
    if (u.trialEndsAt) {
      // Free trial: the latest step that's due and not sent; never go back to an earlier one
      const ends = new Date(u.trialEndsAt);
      const left = ends.getTime() - now.getTime();
      const order = ["start", "d2", "left2", "ended", "after3"];
      const isDue: Record<string, boolean> = {
        start: age >= H && left > 0,
        d2: age >= 2 * D && left > 2 * D,
        left2: left > 0 && left <= 2 * D,
        ended: left <= 0 && left > -3 * D,
        after3: left <= -3 * D && left > -10 * D,
      };
      const done = await sentSteps(u.email!, "trial");
      const due = [...order].reverse().find((s) => isDue[s] && !done.has(s));
      const later = due ? order.slice(order.indexOf(due) + 1).some((s) => done.has(s)) : true;
      if (due && !later && (await sendOnce(u.email!, "trial", due, trialStep(due, u, ends, now)))) sent++;
    }
    if (promo && PROMO && Date.parse(promo.endsAt) - now.getTime() <= 30 * H && age >= 2 * H && new Date(u.createdAt) >= FUNNEL_START) {
      // Sale ending within 30 hours: one reminder per sale
      if (await sendOnce(u.email!, "sale_end", promo.endsAt, saleEndingMail(u, now))) sent++;
    }
    if (u.trialEndsAt || new Date(u.createdAt) < FUNNEL_START) continue;
    // Older accounts from before the trial (no trialEndsAt yet)
    const done = await sentSteps(u.email!, "nopay");
    // The most recent step that's due and not yet sent; earlier missed ones are skipped
    const due = (["7d", "3d", "1d", "1h"] as const).find(
      (s) => age >= { "1h": H, "1d": D, "3d": 3 * D, "7d": 7 * D }[s] && !done.has(s),
    );
    const later = due ? ["1h", "1d", "3d", "7d"].slice(["1h", "1d", "3d", "7d"].indexOf(due) + 1).some((s) => done.has(s)) : true;
    if (due && !later && age < 10 * D) {
      if (await sendOnce(u.email!, "nopay", due, nopayStep(due, u, now))) sent++;
    }
  }

  /* welcome, keyed off the first payment */
  const firstPays = await db
    .select({ userId: payments.userId, at: sql<Date>`min(${payments.createdAt})` })
    .from(payments)
    .where(isNull(payments.refundedAt))
    .groupBy(payments.userId);
  const firstPayBy = new Map(firstPays.map((r) => [r.userId, new Date(r.at)]));
  for (const u of allUsers) {
    if (!budget()) break;
    const paidAt = firstPayBy.get(u.id);
    if (!paidAt || paidAt < FUNNEL_START || !isPaid(u) || stop.has(lower(u.email!))) continue;
    const age = now.getTime() - paidAt.getTime();
    const done = await sentSteps(u.email!, "welcome");
    const steps: [string, number][] = [
      ["d0", 5 * 60_000],
      ["d2", 2 * D],
      ["d5", 5 * D],
      ["d21", 21 * D],
    ];
    const due = [...steps].reverse().find(([s, at]) => age >= at && !done.has(s));
    if (due && age < due[1] + 3 * D) {
      if (await sendOnce(u.email!, "welcome", due[0], welcomeStep(due[0], u))) sent++;
    }
  }

  /* cheat-sheet leads */
  const leadRows = await db.select().from(leads).orderBy(asc(leads.createdAt));
  const leadSchedule = [0, 2 * D, 4 * D, 7 * D, 10 * D];
  for (const l of leadRows) {
    if (!budget()) break;
    if (stop.has(l.email)) continue;
    const account = userByEmail.get(l.email);
    const done = await sentSteps(l.email, "lead");
    const age = now.getTime() - new Date(l.createdAt ?? now).getTime();
    // Once they buy, only the cheat sheet itself still goes out
    const last = account && isPaid(account) ? 0 : 4;
    let step = -1;
    for (let k = last; k >= 0; k--) {
      if (age >= leadSchedule[k] && !done.has(String(k))) {
        step = k;
        break;
      }
    }
    if (step < 0) continue;
    // Never go back to an earlier step once a later one has gone out
    if (step > 0 && [...done].length > 0 && step <= Math.max(...[...done].map(Number))) continue;
    if (await sendOnce(l.email, "lead", String(step), leadStep(step, now))) sent++;
  }

  if (sent) console.log(`Sent ${sent} funnel email(s)`);
  return sent;
}

/* ---------------- routes ---------------- */

const recentSignups = new Map<string, number[]>();

export function registerFunnelRoutes(app: Express, requireAuth: RequestHandler) {
  // Admins: every funnel email, rendered, to check copy and layout
  app.get("/api/admin/funnel-preview", requireAuth, async (req: any, res) => {
    const [me] = await db.select().from(users).where(eq(users.id, req.user.claims.sub));
    if (!me?.isAdmin) return res.status(403).end();
    const mails = previewFunnel(me.email || "you@example.com");
    const status = `Sending: ${emailEnabled() ? "on" : "off (no RESEND_API_KEY)"} · Marketing emails: ${
      marketingEnabled() ? "on" : "off until COMPANY_ADDRESS is set"
    }`;
    res.type("html").send(
      `<div style="font-family:system-ui,sans-serif;max-width:640px;margin:24px auto"><h2>Email funnel preview</h2><p>${escapeHtml(status)}</p>${mails
        .map(
          (m) =>
            `<h3 style="margin-top:40px">${escapeHtml(m.name)}: ${escapeHtml(m.subject)}</h3><iframe style="width:100%;height:720px;border:1px solid #ddd;border-radius:8px" srcdoc="${escapeHtml(m.html)}"></iframe>`,
        )
        .join("")}</div>`,
    );
  });

  // Homepage cheat-sheet form
  app.post("/api/leads", async (req: any, res) => {
    // Honeypot: real people never fill this hidden field
    if (req.body?.company) return res.json({ ok: true });
    const email = lower(String(req.body?.email ?? ""));
    if (!isEmail(email)) return res.status(400).json({ message: "Please enter a valid email" });

    // Light rate limit per IP: 5 an hour
    const ip = String(req.headers["x-forwarded-for"] ?? req.ip ?? "").split(",")[0].trim();
    const hits = (recentSignups.get(ip) ?? []).filter((t) => Date.now() - t < H);
    if (hits.length >= 5) return res.status(429).json({ message: "Too many tries, please wait a bit" });
    recentSignups.set(ip, [...hits, Date.now()]);

    const source = String(req.body?.source ?? "homepage").slice(0, 60);
    await db.insert(leads).values({ email, source }).onConflictDoNothing();
    // Asking again after unsubscribing means they want it
    await db.delete(emailSuppressions).where(eq(emailSuppressions.email, email));

    if (marketingEnabled()) {
      // Cheat sheet goes out right away; resending on a repeat request is allowed once a day
      const done = await sentSteps(email, "lead");
      if (!done.has("0")) await sendOnce(email, "lead", "0", cheatSheet());
    }
    res.json({ ok: true });
  });

  const stopHandler = async (req: any, res: any) => {
    const email = lower(String(req.query.e ?? ""));
    const token = String(req.query.t ?? "");
    const expected = stopToken(email);
    const ok = email && token.length === expected.length && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
    if (!ok) return res.status(400).type("html").send("<p>This unsubscribe link isn't valid.</p>");
    await db.insert(emailSuppressions).values({ email }).onConflictDoNothing();
    res
      .type("html")
      .send(
        `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:80px auto;text-align:center;color:#111d1a">
          <h2>You're unsubscribed</h2>
          <p style="color:#65726d">You won't get any more of these emails from ProfitPad.</p>
          <p><a href="/" style="color:#15845b;font-weight:600">Back to ProfitPad</a></p>
        </div>`,
      );
  };
  app.get("/api/email/stop", stopHandler);
  app.post("/api/email/stop", stopHandler); // one-click unsubscribe from mail apps
}

/** For the admin preview: every email in the funnel, rendered for one address. */
export function previewFunnel(to: string, now = new Date()) {
  const fake = { firstName: "Alex" } as User;
  const list: [string, Mail | null][] = [
    ...[0, 1, 2, 3, 4].map((k) => [`lead ${k}`, leadStep(k, now)] as [string, Mail | null]),
    ...["1h", "1d", "3d", "7d"].map((s) => [`nopay ${s}`, nopayStep(s, fake, now)] as [string, Mail | null]),
    ["sale_end", saleEndingMail(fake, now)],
    ...["d0", "d2", "d5", "d21"].map((s) => [`welcome ${s}`, welcomeStep(s, fake)] as [string, Mail | null]),
    ...["d14", "d3", "d0", "after3"].map((s) => [`renew ${s}`, renewMail(s, fake, new Date(now.getTime() + 3 * D))] as [string, Mail]),
  ];
  return list.filter(([, m]) => m).map(([name, m]) => ({ name, ...render(to, m!) }));
}
