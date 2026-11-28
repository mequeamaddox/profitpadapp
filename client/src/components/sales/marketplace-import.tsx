import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { CheckCircle2, FileUp, Loader2, Upload } from "lucide-react";

type Source = "ebay" | "amazon";

interface Summary {
  source: string;
  total: number;
  newSales: number;
  duplicates: number;
  matched: number;
  revenue: number;
  fees: number;
  profit: number;
  skippedRefunds: number;
  skippedOther: number;
  imported?: number;
}

interface Row {
  externalId: string;
  saleDate: string;
  itemTitle: string;
  sku: string;
  salePrice: number;
  platformFee: number;
  shippingCost: number;
  cost: number;
  profit: number;
  matchedItemTitle: string | null;
  duplicate: boolean;
}

const HOW_TO: Record<Source, string[]> = {
  ebay: [
    "In eBay, open Seller Hub → Payments → Reports.",
    "Create a Transaction report for the dates you want and download the CSV.",
    "Upload it here. Fees and shipping labels come straight from eBay's numbers.",
  ],
  amazon: [
    "In Seller Central, open Payments → Reports Repository.",
    "Choose report type Transaction, pick a date range, request a Date Range Report and download the CSV.",
    "Upload it here. Selling fees and FBA fees come straight from Amazon's numbers.",
  ],
};

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Upload an eBay or Amazon sales report, preview it, then import the new sales. */
export default function MarketplaceImport({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [source, setSource] = useState<Source>("ebay");
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<{ summary: Summary; rows: Row[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Summary | null>(null);

  const reset = () => {
    setCsv(null);
    setFileName("");
    setPreview(null);
    setError("");
    setDone(null);
  };

  const send = async (text: string, commit: boolean) => {
    const res = await fetch(`/api/import/marketplace?source=${source}${commit ? "&commit=1" : ""}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: text,
      credentials: "include",
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || "Import failed");
    return body;
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setPreview(null);
    setBusy(true);
    try {
      const text = await file.text();
      setCsv(text);
      setFileName(file.name);
      setPreview(await send(text, false));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const doImport = async () => {
    if (!csv) return;
    setBusy(true);
    setError("");
    try {
      const { summary } = await send(csv, true);
      setDone(summary);
      for (const key of ["/api/sales", "/api/inventory", "/api/dashboard/metrics", "/api/inventory/capital"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast({ title: `Imported ${summary.imported} sales from ${summary.source}` });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const s = preview?.summary;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import sales from a marketplace report</DialogTitle>
          <DialogDescription>
            Bring in every sale with the marketplace's real fees. Sales already imported are skipped, and items are matched
            to your inventory by SKU.
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-4 py-2 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <p className="text-lg font-bold">
              {done.imported} {done.source} sales imported
            </p>
            <p className="text-sm text-muted-foreground">
              {usd(done.profit)} profit · {done.matched} matched to inventory and marked sold
              {done.duplicates ? ` · ${done.duplicates} already imported, skipped` : ""}
            </p>
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="inline-flex rounded-full border border-border bg-card p-1">
              {(["ebay", "amazon"] as const).map((src) => (
                <button
                  key={src}
                  onClick={() => {
                    setSource(src);
                    reset();
                  }}
                  className={cn(
                    "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                    source === src ? "bg-sidebar text-white" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {src === "ebay" ? "eBay" : "Amazon"}
                </button>
              ))}
            </div>

            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              {HOW_TO[source].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>

            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-center transition-colors hover:border-primary/50 hover:bg-accent/30">
              {busy && !preview ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : <FileUp className="h-6 w-6 text-primary" />}
              <span className="font-semibold">{fileName || `Choose your ${source === "ebay" ? "eBay" : "Amazon"} report (.csv)`}</span>
              <span className="text-xs text-muted-foreground">Nothing is saved until you confirm</span>
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</div>
            )}

            {s && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ["New sales", String(s.newSales)],
                    ["Revenue", usd(s.revenue)],
                    ["Fees & shipping", usd(s.fees)],
                    ["Profit", usd(s.profit)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-muted/60 p-3">
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p className="tabular text-lg font-bold">{value}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {s.matched} of {s.newSales} matched to inventory by SKU (their cost is used for profit).
                  {s.duplicates ? ` ${s.duplicates} already imported will be skipped.` : ""}
                  {s.skippedRefunds
                    ? ` ${s.skippedRefunds} refund${s.skippedRefunds === 1 ? "" : "s"} not imported: mark ${s.skippedRefunds === 1 ? "that sale" : "those sales"} as returned.`
                    : ""}
                </p>

                {preview!.rows.length > 0 && (
                  <div className="max-h-64 overflow-auto rounded-xl border">
                    <table className="w-full min-w-[560px] text-sm">
                      <thead className="sticky top-0 bg-card text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <tr className="border-b">
                          <th className="px-3 py-2 font-semibold">Date</th>
                          <th className="px-3 py-2 font-semibold">Item</th>
                          <th className="px-3 py-2 text-right font-semibold">Sale</th>
                          <th className="px-3 py-2 text-right font-semibold">Fees</th>
                          <th className="px-3 py-2 text-right font-semibold">Profit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview!.rows.map((r) => (
                          <tr key={r.externalId} className={cn("border-b last:border-0", r.duplicate && "opacity-40")}>
                            <td className="whitespace-nowrap px-3 py-2">{format(new Date(r.saleDate), "MMM d")}</td>
                            <td className="max-w-[16rem] px-3 py-2">
                              <p className="truncate">{r.itemTitle}</p>
                              <p className="text-xs text-muted-foreground">
                                {r.duplicate ? "Already imported" : r.matchedItemTitle ? `Matched · cost ${usd(r.cost)}` : r.sku ? `SKU ${r.sku} · no match` : "No SKU"}
                              </p>
                            </td>
                            <td className="tabular px-3 py-2 text-right">{usd(r.salePrice)}</td>
                            <td className="tabular px-3 py-2 text-right text-muted-foreground">{usd(r.platformFee + r.shippingCost)}</td>
                            <td className={cn("tabular px-3 py-2 text-right font-semibold", r.profit < 0 ? "text-rose-700" : "text-emerald-700")}>
                              {usd(r.profit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <Button className="h-11 w-full" disabled={busy || s.newSales === 0} onClick={doImport}>
                  {busy ? <Loader2 className="animate-spin" /> : <Upload className="h-4 w-4" />}
                  {s.newSales === 0 ? "Nothing new to import" : `Import ${s.newSales} sales`}
                </Button>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
