import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuthContext } from "@/context/auth-context";
import type { BillingPeriod, PaidPlanId } from "@shared/plans";

/**
 * Sends the buyer to PayPal's checkout page for a plan. PayPal brings them
 * back with ?checkout=success|cancelled|failed, which shows a toast here.
 */
export function useCheckout(from: "billing" | "onboarding") {
  const { toast } = useToast();
  const { refreshUser } = useAuthContext();
  const [pendingPlan, setPendingPlan] = useState<PaidPlanId | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("checkout");
    if (!outcome) return;
    params.delete("checkout");
    const rest = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));

    if (outcome === "success") {
      refreshUser();
      toast({ title: "Payment received", description: "Your plan is active. Thanks for choosing ProfitPad!" });
    } else if (outcome === "pending") {
      refreshUser();
      toast({
        title: "Auto-renew is set up",
        description: "PayPal is finishing your first payment. Your plan turns on within a few minutes.",
      });
    } else if (outcome === "cancelled") {
      toast({ title: "Checkout cancelled", description: "No payment was made." });
    } else if (outcome === "failed") {
      toast({
        title: "Payment not completed",
        description: "PayPal didn't confirm the payment, so you weren't charged. Please try again.",
        variant: "destructive",
      });
    }
  }, []);

  // Coming back with the browser's Back button from PayPal restores this
  // page as it was; let them pick a plan again.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setPendingPlan(null);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  /** autoRenew: a PayPal subscription that charges every period until cancelled; otherwise a one-time payment */
  async function checkout(plan: PaidPlanId, period: BillingPeriod, autoRenew = false) {
    setPendingPlan(plan);
    try {
      let res: Response;
      try {
        res = await apiRequest("POST", autoRenew ? "/paypal/subscribe" : "/paypal/checkout", { plan, period, from });
      } catch (error) {
        // Auto-renew couldn't start (e.g. PayPal hiccup): fall back to a one-time payment so the sale isn't lost.
        // A 409 means auto-renew is already on, which the buyer should hear about instead.
        if (!autoRenew || String((error as Error)?.message).startsWith("409")) throw error;
        toast({ title: "Auto-renew isn't available right now", description: "Taking you to a one-time payment instead." });
        res = await apiRequest("POST", "/paypal/checkout", { plan, period, from });
      }
      const { url } = await res.json();
      window.location.href = url;
    } catch (error) {
      setPendingPlan(null);
      const raw = (error as Error)?.message ?? "";
      let description = "Please try again in a moment.";
      try {
        description = JSON.parse(raw.slice(raw.indexOf(":") + 1)).error ?? description;
      } catch {}
      toast({ title: "Couldn't start checkout", description, variant: "destructive" });
    }
  }

  return { checkout, pendingPlan };
}
