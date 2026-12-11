import type { Express, Request, Response, NextFunction } from "express";
import { estimateFee, feeRule } from "@shared/fees";
import { PAID_PLAN_PRICES } from "@shared/plans";

/*
 * Free, public marketplace fee calculators (/fees and /fees/<marketplace>).
 * They're rendered here on the server as complete HTML pages (no login, no
 * React bundle) so search engines get the title, description, content and
 * FAQ structured data in the first response. A small inline script makes the
 * numbers live. All fee math comes from shared/fees.ts, the same estimates
 * the app uses to pre-fill a sale's fee.
 */

const SITE = "https://profitpadapp.com";

interface Market {
  slug: string;
  key: string; // key in shared/fees.ts
  name: string;
  defaultShipping: number; // shipping the seller typically pays in our example
  shippingNote: string;
}

export const FEE_MARKETS: Market[] = [
  { slug: "ebay", key: "ebay", name: "eBay", defaultShipping: 6, shippingNote: "Enter the label cost if you pay for shipping." },
  { slug: "poshmark", key: "poshmark", name: "Poshmark", defaultShipping: 0, shippingNote: "Poshmark buyers usually pay the shipping label, so this is often $0." },
  { slug: "mercari", key: "mercari", name: "Mercari", defaultShipping: 6, shippingNote: "Enter the label cost if you offered free shipping." },
  { slug: "etsy", key: "etsy", name: "Etsy", defaultShipping: 6, shippingNote: "Enter the label cost you pay." },
  { slug: "depop", key: "depop", name: "Depop", defaultShipping: 0, shippingNote: "Enter the label cost if you pay for shipping." },
  { slug: "stockx", key: "stockx", name: "StockX", defaultShipping: 0, shippingNote: "Add any shipping cost you pay." },
  { slug: "goat", key: "goat", name: "GOAT", defaultShipping: 0, shippingNote: "Add any shipping cost you pay." },
  { slug: "facebook-marketplace", key: "facebook marketplace", name: "Facebook Marketplace", defaultShipping: 6, shippingNote: "For shipped orders, enter the label cost if you pay it." },
  { slug: "amazon", key: "amazon", name: "Amazon", defaultShipping: 0, shippingNote: "Add shipping or fulfillment costs you pay." },
  { slug: "reverb", key: "reverb", name: "Reverb", defaultShipping: 15, shippingNote: "Enter the label cost you pay." },
];

const EXAMPLE_PRICE = 50;
const EXAMPLE_COST = 10;
const EXAMPLE_SUPPLIES = 1;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(2)}`;

function rulesForClient() {
  const out: Record<string, { p: number; f: number; name: string; slug: string }> = {};
  for (const m of FEE_MARKETS) {
    const r = feeRule(m.key)!;
    out[m.key] = { p: r.percent, f: r.fixed, name: m.name, slug: m.slug };
  }
  return out;
}

function faqFor(m: Market | null) {
  const name = m ? m.name : "each marketplace";
  const fee50 = m ? estimateFee(m.key, EXAMPLE_PRICE) ?? 0 : 0;
  const note = m ? feeRule(m.key)!.note : "";
  const faqs: { q: string; a: string }[] = [];
  if (m) {
    faqs.push({
      q: `How much does ${m.name} take from a sale?`,
      a: `We estimate ${m.name}'s typical seller fee at ${note}. On a $${EXAMPLE_PRICE} sale that's about ${money(fee50)}. Fees vary by category, account level and promotions, so check ${m.name}'s current fee page for your exact rate.`,
    });
  } else {
    faqs.push({
      q: "Which reselling app has the lowest fees?",
      a: "It depends on the sale. The table on this page shows the estimated fee and what you keep on the same sale across popular marketplaces. Fees are only part of the picture: how fast an item sells and who pays shipping matter too.",
    });
  }
  faqs.push(
    {
      q: "How do I calculate my real profit on a flip?",
      a: "Profit = sale price − marketplace fee − shipping you pay − what you paid for the item − supplies like mailers and tape. Many sellers forget shipping supplies and the gas to go sourcing.",
    },
    {
      q: `Does this calculator include fees on shipping or sales tax?`,
      a: `This calculator applies the fee to the item's sale price. Some marketplaces also charge their fee on shipping or sales tax the buyer pays, so treat the result as an estimate and check ${name === "each marketplace" ? "each marketplace's" : `${name}'s`} current fee page for the exact rules.`,
    },
    {
      q: "What is ROI for resellers?",
      a: "ROI (return on investment) is your profit divided by what you paid for the item. Example: buy for $10, make $20 profit, and your ROI is 200%.",
    },
  );
  return faqs;
}

function explainer(m: Market) {
  const r = feeRule(m.key)!;
  const extra =
    m.key === "poshmark"
      ? " Sales under $15 have a flat $2.95 fee instead."
      : "";
  return `ProfitPad estimates ${m.name}'s typical seller fee at <strong>${esc(r.note)}</strong>, applied to the sale price.${extra} Real fees can change with the item's category, your account or store level, payment processing and any promotions you run, so use this as a quick estimate and confirm on ${esc(m.name)}'s own fee page.`;
}

const LOGO = `<svg viewBox="0 0 512 512" width="34" height="34" aria-hidden="true"><defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1f9d6c"/><stop offset="1" stop-color="#0b4d36"/></linearGradient></defs><rect width="512" height="512" rx="116" fill="url(#pg)"/><g transform="rotate(-45 256 256) translate(256 256) scale(1.32) translate(-256 -256)"><path d="M150 186 H322 L392 256 L322 326 H150 a28 28 0 0 1 -28 -28 V214 a28 28 0 0 1 28 -28Z" fill="#fff"/><circle cx="322" cy="256" r="16" fill="#15845b"/><g fill="none" stroke="#15845b" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"><path d="M150 290 L188 254 L216 274 L266 226"/><path d="M236 224 L268 224 L268 256"/></g></g></svg>`;

const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:"Plus Jakarta Sans",system-ui,-apple-system,sans-serif;background:#f6f8f7;color:#111d1a;line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:#15845b}
.wrap{max-width:860px;margin:0 auto;padding:0 16px}
header{background:#fff;border-bottom:1px solid #e2e8e5}
header .wrap{display:flex;align-items:center;justify-content:space-between;height:60px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:-.02em;color:#111d1a;text-decoration:none;font-size:18px}
.hbtn{font-size:14px;font-weight:600;text-decoration:none}
h1{font-size:30px;line-height:1.15;letter-spacing:-.03em;margin:28px 0 8px;font-weight:800}
.lead{color:#5b6964;margin:0 0 20px;font-size:16px}
h2{font-size:21px;letter-spacing:-.02em;margin:36px 0 12px;font-weight:800}
.card{background:#fff;border:1px solid #e2e8e5;border-radius:18px;padding:18px;box-shadow:0 1px 2px rgba(0,0,0,.03)}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
label{display:block;font-size:13px;font-weight:600;color:#3d4a45;margin-bottom:5px}
.in{position:relative}.in span{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#65726d;font-weight:600}
input,select{width:100%;font:inherit;font-size:17px;padding:11px 12px 11px 26px;border:1px solid #cfd8d4;border-radius:12px;background:#fff;color:#111d1a}
select{padding-left:12px}
input:focus,select:focus{outline:2px solid #15845b;outline-offset:0;border-color:#15845b}
.hint{font-size:12px;color:#65726d;margin-top:4px}
.res{margin-top:16px;border-top:1px solid #e2e8e5;padding-top:6px}
.row{display:flex;justify-content:space-between;padding:9px 0;font-size:16px;border-bottom:1px dashed #e2e8e5}
.row:last-child{border-bottom:none}
.row b{font-variant-numeric:tabular-nums}
.minus{color:#c2263f}
.big{font-size:20px;font-weight:800}
.pos{color:#15845b}.neg{color:#c2263f}
.pills{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.pill{flex:1;min-width:90px;background:#eef6f2;border-radius:12px;padding:10px;text-align:center}
.pill small{display:block;font-size:12px;color:#5b6964;font-weight:600}.pill b{font-size:18px}
.est{font-size:12px;color:#65726d;margin-top:10px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e2e8e5;border-radius:14px;overflow:hidden;font-size:15px}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid #eef1ef}
th{background:#f0f4f2;font-size:13px;color:#3d4a45}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
tr.cur td{background:#eef6f2;font-weight:700}
.cta{background:#0b1a15;color:#fff;border-radius:20px;padding:22px;margin:36px 0;text-align:center}
.cta h2{margin:0 0 6px;color:#fff}.cta p{color:#a9bdb5;margin:0 0 16px}
.btn{display:inline-block;background:#3bce89;color:#0b1a15;font-weight:800;text-decoration:none;padding:13px 22px;border-radius:12px}
.faq details{background:#fff;border:1px solid #e2e8e5;border-radius:14px;padding:14px 16px;margin-bottom:10px}
.faq summary{font-weight:700;cursor:pointer}.faq p{margin:8px 0 0;color:#3d4a45}
.links{display:flex;flex-wrap:wrap;gap:8px}.links a{background:#fff;border:1px solid #e2e8e5;border-radius:999px;padding:7px 13px;text-decoration:none;font-weight:600;font-size:14px}
footer{border-top:1px solid #e2e8e5;background:#fff;margin-top:40px;padding:20px 0;font-size:13px;color:#65726d}
footer a{color:#65726d;margin-right:14px}
@media(min-width:700px){h1{font-size:40px}.card{padding:24px}}
`;

function trackerScript() {
  // Same anonymous beacon as client/src/components/visit-tracker.tsx
  return `(function(){try{if(localStorage.getItem("pp_notrack"))return;var v=localStorage.getItem("pp_vid");if(!v){v=(crypto.randomUUID&&crypto.randomUUID())||(Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12));localStorage.setItem("pp_vid",v)}var q=new URLSearchParams(location.search);fetch("/api/t",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({vid:v,path:location.pathname,ref:document.referrer,utmSource:q.get("utm_source")||"",utmCampaign:q.get("utm_campaign")||""}),keepalive:true,credentials:"same-origin"}).catch(function(){})}catch(e){}})();`;
}

function calcScript() {
  return `(function(){
var R=${JSON.stringify(rulesForClient())};
function fee(k,p){if(!(p>0))return 0;if(k==="poshmark"&&p<15)return 2.95;var r=R[k];return Math.round((p*r.p+r.f)*100)/100}
function m(n){return (n<0?"\\u2212":"")+"$"+Math.abs(n).toFixed(2)}
function n(id){var v=parseFloat((document.getElementById(id).value||"").replace(/[^0-9.]/g,""));return isFinite(v)?v:0}
function set(id,t){var e=document.getElementById(id);if(e)e.textContent=t}
function run(){var sel=document.getElementById("mk");var k=sel?sel.value:document.body.getAttribute("data-mk");
var p=n("price"),s=n("ship"),c=n("cost"),u=n("supp");var f=fee(k,p),pay=p-f,pr=pay-s-c-u;
set("o-fee","\\u2212"+m(f).replace("\\u2212",""));set("o-pay",m(pay));set("o-ship","\\u2212"+m(s).replace("\\u2212",""));set("o-cost","\\u2212"+m(c+u).replace("\\u2212",""));
var pe=document.getElementById("o-profit");pe.textContent=m(pr);pe.className="big "+(pr>=0?"pos":"neg");
set("o-margin",p>0?Math.round(pr/p*100)+"%":"\\u2013");set("o-roi",c>0?Math.round(pr/c*100)+"%":"\\u2013");set("o-feepct",p>0?(f/p*100).toFixed(1)+"%":"\\u2013");
var lbl=document.getElementById("o-mkname");if(lbl&&sel)lbl.textContent=R[k].name;
document.querySelectorAll("[data-row]").forEach(function(tr){var kk=tr.getAttribute("data-row");var ff=fee(kk,p);tr.querySelector("[data-f]").textContent=m(ff);tr.querySelector("[data-k]").textContent=m(p-ff-s-c-u);tr.className=kk===k?"cur":""});
set("t-price",m(p));}
document.querySelectorAll("input,select").forEach(function(e){e.addEventListener("input",run);e.addEventListener("change",run)});run();})();`;
}

interface PageData {
  path: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  market: Market | null;
}

function page(d: PageData): string {
  const m = d.market;
  const key = m ? m.key : "ebay";
  const ship = m ? m.defaultShipping : 6;
  const fee = estimateFee(key, EXAMPLE_PRICE) ?? 0;
  const payout = EXAMPLE_PRICE - fee;
  const profit = payout - ship - EXAMPLE_COST - EXAMPLE_SUPPLIES;
  const faqs = faqFor(m);
  const url = SITE + d.path;
  const starter = PAID_PLAN_PRICES.starter.monthly;

  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "ProfitPad", item: SITE + "/" },
        { "@type": "ListItem", position: 2, name: "Fee calculators", item: SITE + "/fees" },
        ...(m ? [{ "@type": "ListItem", position: 3, name: `${m.name} fee calculator`, item: url }] : []),
      ],
    },
  ];

  const selector = m
    ? ""
    : `<div style="grid-column:1/-1"><label for="mk">Marketplace</label><select id="mk">${FEE_MARKETS.map(
        (x) => `<option value="${esc(x.key)}"${x.key === key ? " selected" : ""}>${esc(x.name)}</option>`,
      ).join("")}</select></div>`;

  const input = (id: string, label: string, val: number, hint = "") =>
    `<div><label for="${id}">${label}</label><div class="in"><span>$</span><input id="${id}" inputmode="decimal" value="${val.toFixed(2)}" autocomplete="off"></div>${hint ? `<div class="hint">${esc(hint)}</div>` : ""}</div>`;

  const tableRows = FEE_MARKETS.map((x) => {
    const f = estimateFee(x.key, EXAMPLE_PRICE) ?? 0;
    const keep = EXAMPLE_PRICE - f - ship - EXAMPLE_COST - EXAMPLE_SUPPLIES;
    return `<tr data-row="${esc(x.key)}"${x.key === key ? ' class="cur"' : ""}><td><a href="/fees/${x.slug}">${esc(x.name)}</a></td><td class="n" data-f>${money(f)}</td><td class="n" data-k>${money(keep)}</td></tr>`;
  }).join("");

  const others = FEE_MARKETS.filter((x) => x !== m)
    .map((x) => `<a href="/fees/${x.slug}">${esc(x.name)} fee calculator</a>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(d.title)}</title>
<meta name="description" content="${esc(d.description)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0b1a15">
<link rel="icon" type="image/svg+xml" href="/icons/icon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ProfitPad">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(d.title)}">
<meta property="og:description" content="${esc(d.description)}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(d.title)}">
<meta name="twitter:description" content="${esc(d.description)}">
<meta name="twitter:image" content="${SITE}/og-image.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<style>${CSS}</style>
</head>
<body data-mk="${esc(key)}">
<header><div class="wrap"><a class="brand" href="/">${LOGO}ProfitPad</a><a class="hbtn" href="/login">Log in</a></div></header>
<main class="wrap">
<h1>${esc(d.h1)}</h1>
<p class="lead">${esc(d.lead)}</p>
<section class="card" aria-label="Calculator">
<div class="grid">
${selector}
${input("price", "Sale price", EXAMPLE_PRICE)}
${input("ship", "Shipping you pay", ship, m ? m.shippingNote : "")}
${input("cost", "Item cost", EXAMPLE_COST, "What you paid for it")}
${input("supp", "Supplies (optional)", EXAMPLE_SUPPLIES, "Mailers, tape, labels")}
</div>
<div class="res" aria-live="polite">
<div class="row"><span>${m ? esc(m.name) : `<span id="o-mkname">${esc(FEE_MARKETS[0].name)}</span>`} fee (estimated)</span><b class="minus" id="o-fee">−${money(fee)}</b></div>
<div class="row"><span>Payout after fee</span><b id="o-pay">${money(payout)}</b></div>
<div class="row"><span>Shipping you pay</span><b class="minus" id="o-ship">−${money(ship)}</b></div>
<div class="row"><span>Item cost + supplies</span><b class="minus" id="o-cost">−${money(EXAMPLE_COST + EXAMPLE_SUPPLIES)}</b></div>
<div class="row"><span class="big">Your profit</span><b class="big ${profit >= 0 ? "pos" : "neg"}" id="o-profit">${money(profit)}</b></div>
</div>
<div class="pills">
<div class="pill"><small>Profit margin</small><b id="o-margin">${Math.round((profit / EXAMPLE_PRICE) * 100)}%</b></div>
<div class="pill"><small>ROI</small><b id="o-roi">${Math.round((profit / EXAMPLE_COST) * 100)}%</b></div>
<div class="pill"><small>Fee rate</small><b id="o-feepct">${((fee / EXAMPLE_PRICE) * 100).toFixed(1)}%</b></div>
</div>
<p class="est">Estimates only. Fees vary by category, account level and promotions.</p>
</section>
${m ? `<h2>How ${esc(m.name)} fees work</h2><p>${explainer(m)}</p>` : ""}
<h2>Same sale on other apps</h2>
<p class="lead" style="margin-bottom:12px">What you'd keep on a <b id="t-price">${money(EXAMPLE_PRICE)}</b> sale with the same shipping and costs.</p>
<table><thead><tr><th>Marketplace</th><th class="n">Est. fee</th><th class="n">You keep</th></tr></thead><tbody>${tableRows}</tbody></table>
<p class="est">Typical seller fees from ProfitPad's built-in estimates. Who pays shipping differs by app.</p>
<div class="cta"><h2>Track real profit on every sale</h2><p>ProfitPad fills in marketplace fees for you and tracks inventory, expenses and mileage in one place. Plans from $${starter}/mo with a 30-day money-back guarantee.</p><a class="btn" href="/#pricing">See plans</a></div>
<h2>FAQ</h2>
<div class="faq">${faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div>
<h2>More fee calculators</h2>
<div class="links">${m ? `<a href="/fees">All marketplaces</a>` : ""}${others}</div>
</main>
<footer><div class="wrap"><a href="/">ProfitPad</a><a href="/fees">Fee calculators</a><a href="/contact">Contact</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a></div></footer>
<script>${calcScript()}</script>
<script>${trackerScript()}</script>
</body>
</html>`;
}

/** Full HTML for a fee calculator path ("/fees" or "/fees/<slug>"), or null if there isn't one. */
export function renderFeePage(slug: string | null): string | null {
  if (!slug) {
    return page({
      path: "/fees",
      title: "Reseller Fee Calculator – eBay, Poshmark, Mercari, Etsy & more | ProfitPad",
      description:
        "Free reseller fee calculator. Compare estimated eBay, Poshmark, Mercari, Etsy, Depop and StockX seller fees and see your real profit, margin and ROI on any sale.",
      h1: "Reseller Fee Calculator",
      lead: "Pick a marketplace, enter your sale, and see the estimated fee and your real profit. Then compare what you'd keep on every major app.",
      market: null,
    });
  }
  const m = FEE_MARKETS.find((x) => x.slug === slug);
  if (!m) return null;
  return page({
    path: `/fees/${m.slug}`,
    title: `${m.name} Fee Calculator – See Your Real Profit | ProfitPad`,
    description: `Free ${m.name} fee calculator for resellers. Enter your sale price, shipping and item cost to see the estimated ${m.name} fee, your payout, profit, margin and ROI.`,
    h1: `${m.name} Fee Calculator`,
    lead: `See what ${m.name} takes and what you actually keep after shipping, item cost and supplies.`,
    market: m,
  });
}

export function registerFeePages(app: Express) {
  const send = (html: string, res: Response) =>
    res.status(200).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" }).end(html);

  app.get("/fees", (_req: Request, res: Response) => send(renderFeePage(null)!, res));
  app.get("/fees/:slug", (req: Request, res: Response, next: NextFunction) => {
    const slug = String(req.params.slug).toLowerCase();
    const html = renderFeePage(slug);
    if (!html) return next();
    if (slug !== req.params.slug) return res.redirect(301, `/fees/${slug}`);
    send(html, res);
  });
}
