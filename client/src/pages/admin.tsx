import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict } from "date-fns";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Sidebar from "@/components/layout/sidebar";
import Header from "@/components/layout/header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuthContext } from "@/context/auth-context";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { downloadCsv } from "@/lib/csv";
import TrafficCard from "@/components/admin/traffic-card";
import { cn } from "@/lib/utils";
import { Download, Search, UserPlus, Users, Wallet, Percent } from "lucide-react";
import type { PaidPlanId } from "@shared/plans";

type Status = "paying" | "trial" | "no_plan" | "expired" | "teammate" | "admin";

interface Overview {
  signups: { total: number; today: number; week: number; month: number };
  status: { paying: number; trial: number; noPlan: number; expired: number; teammates: number; admins: number };
  conversion: number;
  revenue: { allTime: number; month: number; week: number; payments: number; refunds: number };
  byDay: { day: string; signups: number; paid: number }[];
}

interface AdminUser {
  id: string;
  email: string | null;
  name: string | null;
  plan: string | null;
  planExpiresAt: string | null;
  status: Status;
  teamOwnerEmail: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  items: number;
  sales: number;
  paid: number;
  lastPayment: string | null;
}

interface PaymentRow {
  id: string;
  plan: string;
  period: string;
  amount: string;
  paypal_capture_id?: string | null;
  paypalCaptureId?: string | null;
  refunded_at?: string | null;
  refundedAt?: string | null;
  created_at?: string;
  createdAt?: string;
  email?: string;
}

const STATUS: Record<Status, { label: string; cls: string }> = {
  paying: { label: "Active plan", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  trial: { label: "On trial", cls: "bg-lime-50 text-lime-800 ring-lime-200" },
  no_plan: { label: "No plan", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  expired: { label: "Expired", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
  teammate: { label: "Teammate", cls: "bg-sky-50 text-sky-700 ring-sky-200" },
  admin: { label: "Admin", cls: "bg-violet-50 text-violet-700 ring-violet-200" },
};
const PLAN_NAMES: Record<string, string> = { starter: "Starter", professional: "Professional", enterprise: "Enterprise" };
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const ago = (d: string | null) => (d ? formatDistanceToNowStrict(new Date(d), { addSuffix: true }) : "—");

function errorMessage(error: unknown) {
  const raw = (error as Error)?.message ?? "";
  try {
    return JSON.parse(raw.slice(raw.indexOf(":") + 1)).message ?? raw;
  } catch {
    return raw || "Something went wrong";
  }
}

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Users; label: string; value: string; sub?: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className="tabular mt-2 text-3xl font-extrabold tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
    </Card>
  );
}

export default function Admin() {
  const { user } = useAuthContext();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Status | "all">("all");
  const [selected, setSelected] = useState<AdminUser | null>(null);

  const isAdmin = !!user?.isAdmin;
  const { data: overview } = useQuery<Overview>({ queryKey: ["/api/admin/overview"], enabled: isAdmin });
  const { data: list = [], isLoading } = useQuery<AdminUser[]>({ queryKey: ["/api/admin/users"], enabled: isAdmin });
  const { data: recentPayments = [] } = useQuery<PaymentRow[]>({ queryKey: ["/api/admin/payments"], enabled: isAdmin });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter(
      (u) =>
        (filter === "all" || u.status === filter) &&
        (!q || u.email?.toLowerCase().includes(q) || u.name?.toLowerCase().includes(q)),
    );
  }, [list, search, filter]);

  if (!isAdmin) {
    return (
      <div className="flex h-screen bg-background">
        <Sidebar />
        <main className="flex flex-1 items-center justify-center p-8 text-muted-foreground">This page is for admins only.</main>
      </div>
    );
  }

  const exportCsv = () =>
    downloadCsv(`profitpad-signups-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Email", "Name", "Status", "Plan", "Plan ends", "Signed up", "Last login", "Items", "Sales", "Paid (USD)", "Team owner"],
      ...shown.map((u) => [
        u.email,
        u.name,
        STATUS[u.status].label,
        PLAN_NAMES[u.plan ?? ""] ?? "",
        u.planExpiresAt ? format(new Date(u.planExpiresAt), "yyyy-MM-dd") : u.status === "paying" ? "No expiry" : "",
        format(new Date(u.createdAt), "yyyy-MM-dd HH:mm"),
        u.lastLoginAt ? format(new Date(u.lastLoginAt), "yyyy-MM-dd HH:mm") : "",
        u.items,
        u.sales,
        u.paid.toFixed(2),
        u.teamOwnerEmail,
      ]),
    ]);

  const refresh = () => {
    for (const k of ["/api/admin/overview", "/api/admin/users", "/api/admin/payments"]) queryClient.invalidateQueries({ queryKey: [k] });
  };

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <main className="flex flex-1 flex-col overflow-hidden">
        <Header title="Admin" subtitle="Signups, plans and payments" />
        <div className="flex-1 overflow-y-auto px-4 pb-32 pt-5 md:px-8 md:pt-6">
          <div className="mx-auto max-w-7xl space-y-6">
            {/* Top numbers */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat icon={UserPlus} label="Signups" value={String(overview?.signups.total ?? "—")}
                sub={overview ? `${overview.signups.today} today · ${overview.signups.week} this week` : undefined} />
              <Stat icon={Users} label="Active plans" value={String(overview?.status.paying ?? "—")}
                sub={overview ? `${overview.status.trial} on trial · ${overview.status.noPlan} no plan · ${overview.status.expired} expired` : undefined} />
              <Stat icon={Percent} label="Signup → plan" value={overview ? `${overview.conversion}%` : "—"}
                sub="of all signups (not counting teammates)" />
              <Stat icon={Wallet} label="Revenue (30 days)" value={overview ? usd(overview.revenue.month) : "—"}
                sub={overview ? `${usd(overview.revenue.allTime)} all time · ${overview.revenue.refunds} refunded` : undefined} />
            </div>

            <TrafficCard />

            {/* Chart */}
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">Last 30 days</p>
                <div className="flex gap-4 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-300" />Signups</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-700" />Payments</span>
                </div>
              </div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview?.byDay ?? []} margin={{ left: -20, right: 4 }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="day" tickFormatter={(d) => format(new Date(d + "T12:00:00Z"), "MMM d")} fontSize={12}
                      tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                    <YAxis allowDecimals={false} fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip labelFormatter={(d) => format(new Date(d + "T12:00:00Z"), "EEE, MMM d")} cursor={{ fill: "hsl(var(--muted))" }} />
                    <Bar dataKey="signups" name="Signups" fill="#6ee7b7" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="paid" name="Payments" fill="#047857" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Signups table */}
            <Card className="overflow-hidden">
              <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {(["all", "paying", "trial", "no_plan", "expired", "teammate"] as const).map((f) => (
                    <button key={f} onClick={() => setFilter(f)}
                      className={cn("rounded-full px-3 py-1.5 text-sm font-semibold transition-colors",
                        filter === f ? "bg-sidebar text-white" : "text-muted-foreground hover:bg-muted")}>
                      {f === "all" ? `All (${list.length})` : `${STATUS[f].label} (${list.filter((u) => u.status === f).length})`}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input className="h-9 w-full pl-9 md:w-64" placeholder="Search email or name" value={search}
                      onChange={(e) => setSearch(e.target.value)} />
                  </div>
                  <Button variant="outline" size="sm" className="h-9" onClick={exportCsv} disabled={shown.length === 0}>
                    <Download className="h-4 w-4" /> CSV
                  </Button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-4 py-2.5 font-semibold">Customer</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold">Plan</th>
                      <th className="px-4 py-2.5 font-semibold">Signed up</th>
                      <th className="px-4 py-2.5 font-semibold">Last login</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Items / sales</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading ? (
                      <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
                    ) : shown.length === 0 ? (
                      <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No signups match.</td></tr>
                    ) : (
                      shown.map((u) => (
                        <tr key={u.id} onClick={() => setSelected(u)} className="cursor-pointer border-b last:border-0 hover:bg-muted/50">
                          <td className="px-4 py-3">
                            <p className="font-medium">{u.email ?? "(no email)"}</p>
                            <p className="text-xs text-muted-foreground">
                              {u.name ?? "No name"}{u.teamOwnerEmail ? ` · on ${u.teamOwnerEmail}'s team` : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset", STATUS[u.status].cls)}>
                              {STATUS[u.status].label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p>{PLAN_NAMES[u.plan ?? ""] ?? "—"}</p>
                            {u.plan && u.plan !== "trial" && (
                              <p className="text-xs text-muted-foreground">
                                {u.planExpiresAt ? `ends ${format(new Date(u.planExpiresAt), "MMM d, yyyy")}` : "no expiry"}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p>{format(new Date(u.createdAt), "MMM d, yyyy")}</p>
                            <p className="text-xs text-muted-foreground">{ago(u.createdAt)}</p>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">{ago(u.lastLoginAt)}</td>
                          <td className="tabular px-4 py-3 text-right">{u.items} / {u.sales}</td>
                          <td className="tabular px-4 py-3 text-right font-semibold">{u.paid ? usd(u.paid) : "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Recent payments */}
            <Card className="overflow-hidden">
              <p className="border-b p-4 font-semibold">Recent payments</p>
              {recentPayments.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">No payments yet.</p>
              ) : (
                <div className="divide-y">
                  {recentPayments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{p.email}</p>
                        <p className="text-xs text-muted-foreground">
                          {PLAN_NAMES[p.plan] ?? p.plan} {p.period} · {format(new Date(p.created_at!), "MMM d, h:mm a")}
                          {p.paypal_capture_id ? ` · PayPal ${p.paypal_capture_id}` : ""}
                        </p>
                      </div>
                      <span className={cn("tabular font-semibold", p.refunded_at && "text-muted-foreground line-through")}>
                        {usd(parseFloat(p.amount))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </main>

      <ManageDialog user={selected} onClose={() => setSelected(null)} onChanged={refresh} toast={toast} />
    </div>
  );
}

function ManageDialog({
  user,
  onClose,
  onChanged,
  toast,
}: {
  user: AdminUser | null;
  onClose: () => void;
  onChanged: () => void;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const [plan, setPlan] = useState<PaidPlanId>("professional");
  const [days, setDays] = useState("30");
  const [extendDays, setExtendDays] = useState("30");
  const [confirmDowngrade, setConfirmDowngrade] = useState(false);

  const { data: history = [] } = useQuery<PaymentRow[]>({
    queryKey: [`/api/admin/users/${user?.id}/payments`],
    enabled: !!user,
  });

  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => apiRequest("POST", `/api/admin/users/${user!.id}/${path}`, body),
    onSuccess: (_d, v) => {
      onChanged();
      toast({ title: v.path === "downgrade" ? "Plan ended" : "Plan updated" });
      setConfirmDowngrade(false);
      onClose();
    },
    onError: (e) => toast({ title: "Couldn't update", description: errorMessage(e), variant: "destructive" }),
  });

  return (
    <Dialog open={!!user} onOpenChange={(o) => { if (!o) { setConfirmDowngrade(false); onClose(); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        {user && (
          <>
            <DialogHeader>
              <DialogTitle className="break-all">{user.email}</DialogTitle>
              <DialogDescription>
                {STATUS[user.status].label}
                {user.plan && user.plan !== "trial" ? ` · ${PLAN_NAMES[user.plan]}` : ""}
                {user.planExpiresAt ? ` until ${format(new Date(user.planExpiresAt), "MMM d, yyyy")}` : ""} · signed up{" "}
                {format(new Date(user.createdAt), "MMM d, yyyy")}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-5">
              <div>
                <p className="mb-2 text-sm font-semibold">Payments</p>
                {history.length === 0 ? (
                  <p className="text-sm text-muted-foreground">None recorded.</p>
                ) : (
                  <div className="divide-y rounded-lg border text-sm">
                    {history.map((p) => (
                      <div key={p.id} className="flex justify-between px-3 py-2">
                        <span>
                          {format(new Date(p.createdAt!), "MMM d, yyyy")} · {PLAN_NAMES[p.plan] ?? p.plan} {p.period}
                          {p.refundedAt && <span className="ml-1 text-rose-700">(refunded)</span>}
                        </span>
                        <span className="tabular font-semibold">{usd(parseFloat(p.amount))}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {user.status !== "teammate" && (
                <>
                  <div className="rounded-xl border p-4">
                    <p className="font-semibold">Set plan</p>
                    <p className="mb-3 text-xs text-muted-foreground">For comps, testers or fixing a payment by hand. Leave days empty for no expiry.</p>
                    <div className="grid grid-cols-[1fr_7rem] gap-2">
                      <select value={plan} onChange={(e) => setPlan(e.target.value as PaidPlanId)}
                        className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                        <option value="starter">Starter</option>
                        <option value="professional">Professional</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                      <Input inputMode="numeric" placeholder="Days" value={days} onChange={(e) => setDays(e.target.value)} />
                    </div>
                    <Button className="mt-3 w-full" disabled={act.isPending}
                      onClick={() => act.mutate({ path: "plan", body: { plan, days: days.trim() || null } })}>
                      Set {PLAN_NAMES[plan]}{days.trim() ? ` for ${days} days` : " (no expiry)"}
                    </Button>
                  </div>

                  {user.status === "paying" && user.planExpiresAt && (
                    <div className="rounded-xl border p-4">
                      <p className="font-semibold">Add time</p>
                      <div className="mt-3 flex gap-2">
                        <Input inputMode="numeric" value={extendDays} onChange={(e) => setExtendDays(e.target.value)} />
                        <Button variant="outline" disabled={act.isPending}
                          onClick={() => act.mutate({ path: "extend", body: { days: extendDays } })}>
                          Add {extendDays || 0} days
                        </Button>
                      </div>
                    </div>
                  )}

                  {(user.status === "paying" || user.status === "expired") && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                      <p className="font-semibold text-rose-800">Refunded? End their plan</p>
                      <p className="mt-1 text-xs text-rose-800/80">
                        Refund them in PayPal first. This ends their plan now and marks their latest payment as refunded.
                        Their data is kept.
                      </p>
                      {confirmDowngrade ? (
                        <div className="mt-3 flex gap-2">
                          <Button variant="destructive" className="flex-1" disabled={act.isPending}
                            onClick={() => act.mutate({ path: "downgrade", body: {} })}>
                            Yes, end plan
                          </Button>
                          <Button variant="outline" onClick={() => setConfirmDowngrade(false)}>Cancel</Button>
                        </div>
                      ) : (
                        <Button variant="outline" className="mt-3 w-full border-rose-300 text-rose-800"
                          onClick={() => setConfirmDowngrade(true)}>
                          End plan
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
              {user.status === "teammate" && (
                <p className="text-sm text-muted-foreground">Teammates use their owner's plan ({user.teamOwnerEmail}). Manage the owner's account instead.</p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
