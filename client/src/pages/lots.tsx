import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import Sidebar from "@/components/layout/sidebar";
import Header from "@/components/layout/header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { ArrowLeft, Boxes, Pencil, Plus, Scale, Trash2, X } from "lucide-react";
import type { InventoryItem, Pallet, SalesRecord } from "@shared/schema";

type SplitMethod = "value" | "even";

type LotStats = {
  itemCount: number;
  units: number;
  soldUnits: number;
  revenue: number;
  profit: number;
  netBack: number;
  costCoveredPct: number;
  unallocated: number;
  unsoldListedValue: number;
};
type LotItem = InventoryItem & { locked: boolean; sale: SalesRecord | null };
type Lot = Pallet & { stats: LotStats; items?: LotItem[] };

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const num = (v: unknown) => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

function errorMessage(error: unknown) {
  const raw = (error as Error)?.message ?? "";
  try {
    return JSON.parse(raw.slice(raw.indexOf(":") + 1)).message ?? raw;
  } catch {
    return raw || "Something went wrong";
  }
}

const today = () => format(new Date(), "yyyy-MM-dd");

/* ---------------- add items ---------------- */

type Row = { title: string; listedPrice: string; quantity: string };
const blankRow = (): Row => ({ title: "", listedPrice: "", quantity: "1" });

/** "Nike hoodie, 35" or "Nike hoodie, 35, 2" (name, price, quantity) */
function parseLines(text: string): Row[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const parts = l.split(/[,\t]/).map((p) => p.trim());
      const nums = parts.slice(1).map((p) => p.replace(/[$\s]/g, ""));
      return { title: parts[0], listedPrice: nums[0] ?? "", quantity: nums[1] && /^\d+$/.test(nums[1]) ? nums[1] : "1" };
    });
}

function AddItemsDialog({
  lot,
  open,
  onOpenChange,
}: {
  lot: Lot;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<Row[]>([blankRow(), blankRow(), blankRow()]);
  const [paste, setPaste] = useState("");
  const [method, setMethod] = useState<SplitMethod>("value");

  const filled = rows.filter((r) => r.title.trim());
  const existingOpen = (lot.items ?? []).filter((i) => !i.locked);
  const lockedCost = (lot.items ?? []).filter((i) => i.locked).reduce((a, i) => a + num(i.purchasePrice) * (i.quantity ?? 1), 0);
  const remaining = Math.max(0, num(lot.totalCost) - lockedCost);

  // Live preview of what each new item will cost
  const preview = useMemo(() => {
    const all = [
      ...existingOpen.map((i) => ({ price: num(i.listedPrice), qty: i.quantity ?? 1 })),
      ...filled.map((r) => ({ price: num(r.listedPrice), qty: Math.max(1, parseInt(r.quantity) || 1) })),
    ];
    const byValue = method === "value" && all.length > 0 && all.every((a) => a.price > 0);
    const totalW = all.reduce((a, x) => a + (byValue ? x.price : 1) * x.qty, 0);
    return filled.map((r) => {
      const w = byValue ? num(r.listedPrice) : 1;
      return totalW > 0 ? (remaining * w) / totalW : 0;
    });
  }, [existingOpen, filled, method, remaining]);

  const valueNeedsPrices = method === "value" && filled.some((r) => num(r.listedPrice) <= 0);

  const save = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/lots/${lot.id}/items`, {
        splitMethod: method,
        items: filled.map((r) => ({ title: r.title.trim(), listedPrice: r.listedPrice, quantity: r.quantity })),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/lots"] });
      queryClient.invalidateQueries({ queryKey: [`/api/lots/${lot.id}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
      toast({ title: `Added ${filled.length} item${filled.length === 1 ? "" : "s"}`, description: "Cost split across the lot." });
      setRows([blankRow(), blankRow(), blankRow()]);
      setPaste("");
      onOpenChange(false);
    },
    onError: (e) => toast({ title: "Couldn't add items", description: errorMessage(e), variant: "destructive" }),
  });

  const setRow = (k: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, i) => (i === k ? { ...r, ...patch } : r)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add items to {lot.name}</DialogTitle>
          <DialogDescription>
            Name each item and what you expect to sell it for. ProfitPad splits the {usd(remaining)} you haven't recovered yet
            across them.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <div className="hidden grid-cols-[1fr_110px_70px_90px_32px] gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:grid">
            <span>Item</span>
            <span>Sell price</span>
            <span>Qty</span>
            <span className="text-right">Cost each</span>
            <span />
          </div>
          {rows.map((r, k) => {
            const idx = filled.indexOf(r);
            return (
              <div key={k} className="grid grid-cols-[1fr_90px_56px_32px] gap-2 sm:grid-cols-[1fr_110px_70px_90px_32px]">
                <Input placeholder="e.g. Levi's 501 jeans" value={r.title} onChange={(e) => setRow(k, { title: e.target.value })} />
                <Input
                  inputMode="decimal"
                  placeholder="$0"
                  value={r.listedPrice}
                  onChange={(e) => setRow(k, { listedPrice: e.target.value })}
                />
                <Input inputMode="numeric" value={r.quantity} onChange={(e) => setRow(k, { quantity: e.target.value })} />
                <span className="tabular hidden items-center justify-end text-sm font-semibold text-emerald-700 sm:flex">
                  {idx >= 0 ? usd(preview[idx]) : ""}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Remove row"
                  onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, i) => i !== k) : [blankRow()]))}
                >
                  <X className="h-4 w-4 text-muted-foreground" />
                </Button>
              </div>
            );
          })}
          <Button variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, blankRow()])}>
            <Plus className="h-4 w-4" /> Add row
          </Button>
        </div>

        <details className="rounded-lg border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Paste a list instead</summary>
          <p className="mt-2 text-muted-foreground">One item per line: name, sell price, quantity (quantity is optional).</p>
          <Textarea
            className="mt-2"
            rows={5}
            placeholder={"Nike hoodie, 35\nPyrex bowl set, 40\nKids books, 4, 12"}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
          />
          <Button
            className="mt-2"
            size="sm"
            variant="outline"
            disabled={!paste.trim()}
            onClick={() => {
              const parsed = parseLines(paste);
              setRows((rs) => [...rs.filter((r) => r.title.trim()), ...parsed]);
              setPaste("");
            }}
          >
            Use this list
          </Button>
        </details>

        <div className="space-y-2">
          <Label>How to split the cost</Label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMethod("value")}
              className={`rounded-lg border p-3 text-left text-sm ${method === "value" ? "border-primary bg-accent" : "border-border"}`}
            >
              <p className="font-semibold">By sell price (recommended)</p>
              <p className="text-muted-foreground">A $60 item carries more of the cost than a $10 one.</p>
            </button>
            <button
              type="button"
              onClick={() => setMethod("even")}
              className={`rounded-lg border p-3 text-left text-sm ${method === "even" ? "border-primary bg-accent" : "border-border"}`}
            >
              <p className="font-semibold">Evenly</p>
              <p className="text-muted-foreground">Every item costs the same share.</p>
            </button>
          </div>
          {valueNeedsPrices && (
            <p className="text-sm text-amber-700">Some items have no sell price, so the cost will be split evenly instead.</p>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={filled.length === 0 || save.isPending}>
            {save.isPending ? "Adding…" : `Add ${filled.length || ""} item${filled.length === 1 ? "" : "s"}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- create / edit lot ---------------- */

function LotFormDialog({
  open,
  onOpenChange,
  lot,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  lot?: Lot;
  onSaved?: (lot: Lot) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => ({
    name: lot?.name ?? "",
    supplier: lot?.supplier ?? "",
    totalCost: lot ? num(lot.totalCost).toFixed(2) : "",
    purchaseDate: lot?.purchaseDate ? format(new Date(lot.purchaseDate), "yyyy-MM-dd") : today(),
    notes: lot?.notes ?? "",
  }));

  const save = useMutation({
    mutationFn: async () => {
      const body = { ...form, purchaseDate: `${form.purchaseDate}T12:00:00` };
      const res = lot ? await apiRequest("PUT", `/api/lots/${lot.id}`, body) : await apiRequest("POST", "/api/lots", body);
      return (await res.json()) as Lot;
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["/api/lots"] });
      queryClient.invalidateQueries({ queryKey: [`/api/lots/${saved.id}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
      toast({ title: lot ? "Lot updated" : "Lot created" });
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: (e) => toast({ title: "Couldn't save lot", description: errorMessage(e), variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{lot ? "Edit lot" : "New lot"}</DialogTitle>
          <DialogDescription>A bin, pallet, bundle or bag sale: anything you paid one price for.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="lot-name">Name</Label>
            <Input
              id="lot-name"
              placeholder="e.g. Goodwill bins, Dec 1"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="lot-cost">Total paid</Label>
              <Input
                id="lot-cost"
                inputMode="decimal"
                placeholder="$0.00"
                value={form.totalCost}
                onChange={(e) => setForm({ ...form, totalCost: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="lot-date">Date</Label>
              <Input id="lot-date" type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} />
            </div>
          </div>
          <div>
            <Label htmlFor="lot-supplier">Where you bought it</Label>
            <Input
              id="lot-supplier"
              placeholder="e.g. Goodwill Outlet, estate sale, pallet supplier"
              value={form.supplier}
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="lot-notes">Notes</Label>
            <Textarea id="lot-notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          {lot && <p className="text-xs text-muted-foreground">Changing the total re-splits it across items that haven't sold yet.</p>}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={!form.name.trim() || form.totalCost === "" || save.isPending}>
            {save.isPending ? "Saving…" : lot ? "Save" : "Create lot"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- lot detail ---------------- */

function LotDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: lot, isLoading } = useQuery<Lot>({ queryKey: [`/api/lots/${id}`] });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/lots"] });
    queryClient.invalidateQueries({ queryKey: [`/api/lots/${id}`] });
    queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
  };

  const split = useMutation({
    mutationFn: (splitMethod: SplitMethod) => apiRequest("POST", `/api/lots/${id}/split`, { splitMethod }),
    onSuccess: () => {
      refresh();
      toast({ title: "Cost re-split" });
    },
    onError: (e) => toast({ title: "Couldn't re-split", description: errorMessage(e), variant: "destructive" }),
  });
  const removeItem = useMutation({
    mutationFn: (itemId: string) => apiRequest("POST", `/api/lots/${id}/items/${itemId}/remove`, {}),
    onSuccess: () => {
      refresh();
      toast({ title: "Removed from lot", description: "The item is still in your inventory." });
    },
    onError: (e) => toast({ title: "Couldn't remove item", description: errorMessage(e), variant: "destructive" }),
  });
  const del = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/lots/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/lots"] });
      toast({ title: "Lot deleted", description: "Its items are still in your inventory." });
      onBack();
    },
    onError: (e) => toast({ title: "Couldn't delete lot", description: errorMessage(e), variant: "destructive" }),
  });

  if (isLoading || !lot) return <p className="p-8 text-center text-muted-foreground">Loading…</p>;
  const s = lot.stats;
  const items = lot.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack} className="-ml-2">
          <ArrowLeft className="h-4 w-4" /> All lots
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Edit
          </Button>
          <Button onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Add items
          </Button>
        </div>
      </div>

      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">{lot.name}</h2>
        <p className="text-sm text-muted-foreground">
          {[lot.supplier, lot.purchaseDate ? format(new Date(lot.purchaseDate), "MMM d, yyyy") : null, lot.palletCode]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Paid</p>
          <p className="tabular mt-1 text-2xl font-extrabold">{usd(num(lot.totalCost))}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {s.units} item{s.units === 1 ? "" : "s"}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sold</p>
          <p className="tabular mt-1 text-2xl font-extrabold">{usd(s.revenue)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {s.soldUnits} of {s.units} items
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Profit so far</p>
          <p className={`tabular mt-1 text-2xl font-extrabold ${s.profit >= 0 ? "text-emerald-700" : "text-red-600"}`}>{usd(s.profit)}</p>
          <p className="mt-1 text-sm text-muted-foreground">after fees and shipping</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Still to sell</p>
          <p className="tabular mt-1 text-2xl font-extrabold">{usd(s.unsoldListedValue)}</p>
          <p className="mt-1 text-sm text-muted-foreground">at your sell prices</p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold">{s.costCoveredPct >= 100 ? "Paid for itself 🎉" : "Cost covered"}</span>
          <span className="tabular font-semibold">{Math.max(0, s.costCoveredPct)}%</span>
        </div>
        <Progress value={Math.min(100, Math.max(0, s.costCoveredPct))} className="mt-2" />
        <p className="mt-2 text-sm text-muted-foreground">
          {usd(s.netBack)} back from sales after fees and shipping, of {usd(num(lot.totalCost))} paid.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
          <p className="font-semibold">Items</p>
          {items.some((i) => !i.locked) && (
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Re-split cost:</span>
              <Button size="sm" variant="outline" disabled={split.isPending} onClick={() => split.mutate("value")}>
                By price
              </Button>
              <Button size="sm" variant="outline" disabled={split.isPending} onClick={() => split.mutate("even")}>
                Evenly
              </Button>
            </div>
          )}
        </div>
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <p className="font-semibold">No items in this lot yet</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Add what came in the lot with a sell price for each. ProfitPad works out what each one cost you.
            </p>
            <Button onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Add items
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {items.map((i) => {
              const qty = i.quantity ?? 1;
              return (
                <div key={i.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {i.title}
                      {qty > 1 ? <span className="text-muted-foreground"> × {qty}</span> : null}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {i.sku} · sell {usd(num(i.listedPrice))}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <p className="tabular text-sm">
                        cost <span className="font-semibold">{usd(num(i.purchasePrice))}</span>
                        {qty > 1 ? " each" : ""}
                      </p>
                      {i.sale ? (
                        <p className={`tabular text-sm font-semibold ${num(i.sale.profit) >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                          sold · {usd(num(i.sale.profit))} profit
                        </p>
                      ) : i.locked ? (
                        <Badge variant="secondary">Sold</Badge>
                      ) : null}
                    </div>
                    {!i.locked && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remove from lot"
                        disabled={removeItem.isPending}
                        onClick={() => removeItem.mutate(i.id)}
                      >
                        <X className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <p className="text-sm text-muted-foreground">
        Items you've sold keep the cost they sold with. Changing the lot only re-splits what's left over the unsold items. Items show
        up in Inventory like any other, so you list and sell them as usual.
      </p>

      <Button variant="ghost" className="text-red-600" onClick={() => setConfirmDelete(true)}>
        <Trash2 className="h-4 w-4" /> Delete lot
      </Button>

      <AddItemsDialog lot={lot} open={adding} onOpenChange={setAdding} />
      {editing && <LotFormDialog open={editing} onOpenChange={setEditing} lot={lot} />}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this lot?</AlertDialogTitle>
            <AlertDialogDescription>
              The lot goes away, but its {items.length} item{items.length === 1 ? "" : "s"} stay in your inventory with the cost they
              have now. Sales aren't touched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => del.mutate()}>Delete lot</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ---------------- page ---------------- */

export default function Lots() {
  const { data: lots = [], isLoading } = useQuery<Lot[]>({ queryKey: ["/api/lots"] });
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const totals = lots.reduce(
    (a, l) => ({ paid: a.paid + num(l.totalCost), profit: a.profit + l.stats.profit, units: a.units + l.stats.units }),
    { paid: 0, profit: 0, units: 0 },
  );

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <main className="flex flex-1 flex-col overflow-hidden">
        <Header title="Lots & bundles" subtitle="One price, many items: ProfitPad splits the cost for you" />
        <div className="flex-1 overflow-y-auto px-4 pb-32 pt-5 md:px-8 md:pt-6">
          <div className="mx-auto max-w-5xl space-y-6">
            {selected ? (
              <LotDetail id={selected} onBack={() => setSelected(null)} />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-xl text-sm text-muted-foreground">
                    Bought a bin, pallet or bundle for one price? Add it as a lot, list what was inside, and every sale shows real
                    profit.
                  </p>
                  <Button onClick={() => setCreating(true)}>
                    <Plus className="h-4 w-4" /> New lot
                  </Button>
                </div>

                {lots.length > 0 && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Card className="p-5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Spent on lots</p>
                      <p className="tabular mt-1 text-3xl font-extrabold">{usd(totals.paid)}</p>
                    </Card>
                    <Card className="p-5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Profit from lots</p>
                      <p className={`tabular mt-1 text-3xl font-extrabold ${totals.profit >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                        {usd(totals.profit)}
                      </p>
                    </Card>
                    <Card className="p-5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Items from lots</p>
                      <p className="tabular mt-1 text-3xl font-extrabold">{totals.units.toLocaleString()}</p>
                    </Card>
                  </div>
                )}

                {isLoading ? (
                  <p className="p-8 text-center text-muted-foreground">Loading…</p>
                ) : lots.length === 0 ? (
                  <Card className="flex flex-col items-center gap-3 p-10 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                      <Boxes className="h-6 w-6" />
                    </div>
                    <p className="font-semibold">No lots yet</p>
                    <p className="max-w-md text-sm text-muted-foreground">
                      Paid $200 for a bin of 40 items? Create a lot, add the items with what you'll sell them for, and ProfitPad
                      works out what each one really cost.
                    </p>
                    <Button onClick={() => setCreating(true)}>
                      <Plus className="h-4 w-4" /> Create your first lot
                    </Button>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {lots.map((l) => (
                      <Card
                        key={l.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelected(l.id)}
                        onKeyDown={(e) => (e.key === "Enter" ? setSelected(l.id) : null)}
                        className="cursor-pointer p-5 transition hover:shadow-md"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{l.name}</p>
                            <p className="truncate text-sm text-muted-foreground">
                              {[l.supplier, l.purchaseDate ? format(new Date(l.purchaseDate), "MMM d, yyyy") : null]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                          <p className="tabular shrink-0 font-semibold">{usd(num(l.totalCost))}</p>
                        </div>
                        <div className="mt-3 flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">
                            {l.stats.soldUnits}/{l.stats.units} sold
                          </span>
                          <span className={`tabular font-semibold ${l.stats.profit >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                            {usd(l.stats.profit)} profit
                          </span>
                        </div>
                        <Progress value={Math.min(100, Math.max(0, l.stats.costCoveredPct))} className="mt-2" />
                        <p className="mt-1 text-xs text-muted-foreground">
                          {l.stats.costCoveredPct >= 100 ? "Paid for itself" : `${Math.max(0, l.stats.costCoveredPct)}% of cost covered`}
                        </p>
                      </Card>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
      {creating && <LotFormDialog open={creating} onOpenChange={setCreating} onSaved={(l) => setSelected(l.id)} />}
    </div>
  );
}
