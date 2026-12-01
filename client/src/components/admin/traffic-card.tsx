import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ArrowRight } from "lucide-react";

type Traffic = {
  days: number;
  daily: { day: string; visitors: number; views: number }[];
  sources: { source: string; visitors: number; signups: number; paid: number }[];
  pages: { path: string; views: number; visitors: number }[];
  funnel: {
    visitors: number;
    reachedSignup: number;
    signups: number;
    paid: number;
    today: number;
    mobileViews: number;
    views: number;
  };
};

const RANGES = [7, 14, 30, 90];
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "–");
const pageName = (p: string) =>
  ({ "/": "Homepage", "/register": "Sign up", "/login": "Log in", "/onboarding": "Pick a plan", "/terms": "Terms", "/privacy": "Privacy", "/refund-policy": "Refund policy", "/contact": "Contact" })[p] ?? p;

/** Every day in the range, including days with no visits */
function fillDays(rows: Traffic["daily"], days: number) {
  const by = new Map(rows.map((r) => [r.day, r]));
  const out: Traffic["daily"] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    const key = d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    out.push(by.get(key) ?? { day: key, visitors: 0, views: 0 });
  }
  return out;
}

export default function TrafficCard() {
  const [days, setDays] = useState(14);
  const { data } = useQuery<Traffic>({ queryKey: [`/api/admin/traffic?days=${days}`] });
  const f = data?.funnel;
  const steps = f
    ? [
        { label: "Visitors", value: f.visitors },
        { label: "Reached sign-up", value: f.reachedSignup },
        { label: "Signed up", value: f.signups },
        { label: "Paid", value: f.paid },
      ]
    : [];

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">Website traffic</p>
          <p className="text-sm text-muted-foreground">
            {f ? `${f.today} visitor${f.today === 1 ? "" : "s"} today · ${pct(f.mobileViews, f.views)} on phones` : "Loading…"}
          </p>
        </div>
        <div className="flex rounded-lg border border-border p-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setDays(r)}
              className={cn("rounded-md px-3 py-1 text-sm", days === r ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      {/* Funnel */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {steps.map((s, i) => (
          <div key={s.label} className="flex items-center gap-2">
            {i > 0 && <ArrowRight className="h-4 w-4 text-muted-foreground" />}
            <div className="rounded-xl bg-muted/60 px-4 py-2">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className="tabular text-xl font-bold">
                {s.value}
                {i > 0 && <span className="ml-1.5 text-xs font-medium text-muted-foreground">{pct(s.value, steps[0].value)}</span>}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data ? fillDays(data.daily, days) : []} margin={{ left: -20, right: 4 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis dataKey="day" tickFormatter={(d) => format(new Date(d + "T12:00:00Z"), "MMM d")} fontSize={12} tickLine={false}
              axisLine={false} interval="preserveStartEnd" minTickGap={24} />
            <YAxis allowDecimals={false} fontSize={12} tickLine={false} axisLine={false} />
            <Tooltip labelFormatter={(d) => format(new Date(d + "T12:00:00Z"), "EEE, MMM d")} cursor={{ fill: "hsl(var(--muted))" }} />
            <Bar dataKey="visitors" name="Visitors" fill="#15845b" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Where visitors came from</p>
          {data && data.sources.length === 0 ? (
            <p className="text-sm text-muted-foreground">No visits counted yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 font-medium">Source</th>
                  <th className="py-1 text-right font-medium">Visitors</th>
                  <th className="py-1 text-right font-medium">Signups</th>
                  <th className="py-1 text-right font-medium">Paid</th>
                </tr>
              </thead>
              <tbody>
                {data?.sources.map((s) => (
                  <tr key={s.source} className="border-t border-border">
                    <td className="py-1.5 font-medium">{s.source}</td>
                    <td className="tabular py-1.5 text-right">{s.visitors}</td>
                    <td className="tabular py-1.5 text-right">{s.signups}</td>
                    <td className="tabular py-1.5 text-right">{s.paid}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Top pages (visitors not signed in)</p>
          <table className="w-full text-sm">
            <tbody>
              {data?.pages.map((p) => (
                <tr key={p.path} className="border-t border-border first:border-t-0">
                  <td className="py-1.5">{pageName(p.path)}</td>
                  <td className="tabular py-1.5 text-right">{p.visitors} visitors</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Counted by ProfitPad itself: no outside analytics, bots and admin browsers left out. TikTok visits are spotted by TikTok's
        in-app browser even when there's no link data.
      </p>
    </Card>
  );
}
