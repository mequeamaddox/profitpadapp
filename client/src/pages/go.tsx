import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PublicFooter } from "@/components/layout/public-layout";
import { BrandMark } from "@/components/layout/nav-panel";
import PromoBanner from "@/components/promo-banner";
import LeadCapture from "@/components/lead-capture";
import { MONEY_BACK_DAYS, PAID_PLAN_PRICES, TRIAL_DAYS, activePromo } from "@shared/plans";
import { CheckCircle2, ShieldCheck } from "lucide-react";

/*
 * Phone-first landing page for TikTok and other social traffic
 * (profitpadapp.com/go). One promise, the deal, a free option, one button.
 */

const POINTS = [
  "Fees filled in for eBay, Poshmark, Mercari, Depop & more",
  "Shipping, supplies and mileage counted, so profit is real",
  "Import your eBay & Amazon sales in a couple of minutes",
  "Bins & pallets: split what you paid across every item",
];

export default function Go() {
  const promo = activePromo();
  const startPrice = promo ? promo.prices.starter : PAID_PLAN_PRICES.starter.monthly;
  const priceLabel = promo ? `$${Number(startPrice).toFixed(0)}/year` : `$${startPrice}/month`;
  // Main buttons start the free trial; the sale banner goes straight to the sale price
  const signup = "/register";
  const buy = `/register?plan=starter&period=${promo ? "yearly" : "monthly"}`;
  const [showSticky, setShowSticky] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowSticky(window.scrollY > 420);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <PromoBanner onClick={() => (window.location.href = buy)} />

      <header className="mx-auto flex max-w-xl items-center justify-between px-5 pt-5">
        <a href="/" className="flex items-center gap-2.5 font-extrabold tracking-tight">
          <BrandMark />
          <span className="text-lg">ProfitPad</span>
        </a>
        <a href="/login" className="text-sm font-medium text-muted-foreground">
          Log in
        </a>
      </header>

      <main className="mx-auto max-w-xl px-5 pb-32">
        {/* Hook */}
        <section className="pt-8 text-center">
          <h1 className="text-[2.35rem] font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
            Sold it for $40.
            <br />
            You made <span className="text-primary">$18.80</span>.
          </h1>
          <p className="mx-auto mt-4 max-w-md text-lg text-slate-600">
            After eBay's fee and the label, a "$32 flip" was really $18.80. ProfitPad shows your <b>real</b> profit on every sale,
            automatically.
          </p>

          <div className="mt-6 flex flex-col items-center gap-2">
            <Button asChild size="lg" className="h-14 w-full max-w-sm text-lg font-bold">
              <a href={signup}>Try it free for {TRIAL_DAYS} days</a>
            </Button>
            <p className="flex items-center gap-1.5 text-sm text-slate-600">
              <ShieldCheck className="h-4 w-4 text-primary" /> No card needed · then {priceLabel}
              {promo ? ` · ${promo.percentOff}% off ends soon` : ""}
            </p>
          </div>
        </section>

        {/* The math */}
        <section className="mt-10 rounded-2xl border border-border bg-card p-5 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">One example sale</p>
          <dl className="mt-3 space-y-2 text-[15px]">
            {[
              ["Sold for", "$40.00", ""],
              ["You paid", "−$8.00", "text-rose-600"],
              ["eBay fee", "−$5.70", "text-rose-600"],
              ["Shipping label", "−$7.50", "text-rose-600"],
            ].map(([k, v, c]) => (
              <div key={k} className="flex justify-between">
                <dt className="text-slate-600">{k}</dt>
                <dd className={`tabular font-semibold ${c}`}>{v}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-border pt-2 text-lg">
              <dt className="font-bold">Real profit</dt>
              <dd className="tabular font-extrabold text-primary">$18.80</dd>
            </div>
          </dl>
        </section>

        {/* Free option, up high for people not ready to buy */}
        <section className="mt-10">
          <LeadCapture source="go" />
        </section>

        {/* What you get */}
        <section className="mt-10">
          <h2 className="text-2xl font-bold tracking-tight">What you get</h2>
          <ul className="mt-4 space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex gap-3 text-[15px]">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
          <Button asChild size="lg" className="mt-6 h-14 w-full text-lg font-bold">
            <a href={signup}>Try it free for {TRIAL_DAYS} days</a>
          </Button>
          <p className="mt-3 text-center text-sm text-slate-600">
            Free for {TRIAL_DAYS} days, no card needed. Then {priceLabel} with a {MONEY_BACK_DAYS}-day money-back guarantee.{" "}
            <a href="/#pricing" className="font-medium text-primary underline">
              See all plans
            </a>
          </p>
        </section>
      </main>

      {/* Sticky button once they've scrolled past the first one */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 p-3 backdrop-blur transition-transform md:hidden ${
          showSticky ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <Button asChild className="h-12 w-full text-base font-bold">
          <a href={signup}>Try it free for {TRIAL_DAYS} days</a>
        </Button>
      </div>

      <PublicFooter />
    </div>
  );
}
