import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { RefreshCw } from "lucide-react";
import type { BillingPeriod } from "@shared/plans";

export type AutoRenewState =
  | { on: false }
  | { on: true; status: string; plan: string; period: BillingPeriod; nextBillingAt: string | null; amount?: string };

export function useAutoRenew() {
  return useQuery<AutoRenewState>({ queryKey: ["/api/billing/auto-renew"] });
}

/** Checkbox shown above the plans: renew automatically, or pay once. */
export function AutoRenewChoice({ value, onChange, period }: { value: boolean; onChange: (v: boolean) => void; period: BillingPeriod }) {
  return (
    <label className="mx-auto flex max-w-md cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-card">
      <Checkbox checked={value} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <span>
        <span className="block font-semibold">Renew automatically</span>
        <span className="block text-sm text-muted-foreground">
          {value
            ? `PayPal charges you each ${period === "monthly" ? "month" : "year"} so you never lose access. Turn it off any time in one click.`
            : `You'll pay once for ${period === "monthly" ? "30 days" : "a year"} and renew yourself when it runs out.`}
        </span>
      </span>
    </label>
  );
}

/** Billing page card: auto-renew status and the off switch. */
export function AutoRenewCard({ state }: { state: AutoRenewState | undefined }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const cancel = useMutation({
    mutationFn: () => apiRequest("POST", "/api/billing/auto-renew/cancel", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/billing/auto-renew"] });
      toast({ title: "Auto-renew is off", description: "You won't be charged again. Your plan stays active until its end date." });
    },
    onError: () => toast({ title: "Couldn't turn off auto-renew", description: "Please try again in a moment.", variant: "destructive" }),
  });

  if (!state?.on) return null;
  const next = state.nextBillingAt ? new Date(state.nextBillingAt) : null;
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });

  return (
    <Card className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <RefreshCw className="h-6 w-6" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Auto-renew</p>
          <p className="mt-0.5 font-bold">{state.status === "SUSPENDED" ? "Paused: PayPal couldn't take the last payment" : "On"}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {state.status === "SUSPENDED"
              ? "Update your payment method in PayPal, or turn auto-renew off and renew yourself."
              : next
                ? `Next charge${state.amount ? ` $${state.amount}` : ""} on ${fmt(next)} through PayPal.`
                : "Renews through PayPal at the end of each period."}
          </p>
        </div>
      </div>
      <Button variant="outline" onClick={() => setConfirm(true)} disabled={cancel.isPending} className="self-start md:self-auto">
        Turn off auto-renew
      </Button>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn off auto-renew?</AlertDialogTitle>
            <AlertDialogDescription>
              You won't be charged again. You keep everything you've paid for until your plan's end date, and you can renew any time
              after that.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it on</AlertDialogCancel>
            <AlertDialogAction onClick={() => cancel.mutate()}>Turn off</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
