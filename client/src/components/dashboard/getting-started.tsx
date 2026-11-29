import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Check, ChevronRight, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useAuthContext } from "@/context/auth-context";
import { cn } from "@/lib/utils";

const storageKey = (userId: string) => `profitpad.gettingStarted.dismissed.${userId}`;

function readDismissed(userId: string) {
  try {
    return localStorage.getItem(storageKey(userId)) === "1";
  } catch {
    return false;
  }
}

/** First-run checklist on the dashboard. Each step ticks itself off from real data. */
export default function GettingStarted() {
  const { user } = useAuthContext();
  const [dismissed, setDismissed] = useState(() => (user ? readDismissed(user.id) : false));

  const { data: inventory } = useQuery<unknown[]>({ queryKey: ["/api/inventory"] });
  const { data: sales } = useQuery<unknown[]>({ queryKey: ["/api/sales"] });
  const { data: expenses } = useQuery<unknown[]>({ queryKey: ["/api/expenses"] });
  const { data: mileage } = useQuery<unknown[]>({ queryKey: ["/api/mileage"] });

  if (!user || dismissed || !inventory || !sales || !expenses || !mileage) return null;

  const steps = [
    {
      done: inventory.length > 0,
      title: "Add your inventory",
      body: "Add items one by one, scan a barcode, or import a spreadsheet. Fill in “Where you bought it” to see which sources pay off.",
      href: "/inventory",
    },
    {
      done: sales.length > 0,
      title: "Record or import your sales",
      body: "Upload an eBay or Amazon report to bring in every sale with its real fees, or record one by hand.",
      href: "/sales",
    },
    {
      done: parseFloat((user as { monthlyGoal?: string }).monthlyGoal || "0") > 0,
      title: "Set a monthly profit goal",
      body: "Your dashboard and Monday email track your pace toward it.",
      href: "/settings",
    },
    {
      done: expenses.length > 0,
      title: "Add your expenses",
      body: "Supplies, shipping, store subscriptions. Turn on “Repeat every month” for the regular ones.",
      href: "/expenses",
    },
    {
      done: mileage.length > 0,
      title: "Log a sourcing trip",
      body: "Business miles are one of the biggest deductions resellers miss.",
      href: "/mileage",
    },
  ];
  const completed = steps.filter((s) => s.done).length;
  if (completed === steps.length) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(storageKey(user.id), "1");
    } catch {
      /* private mode: just hide for now */
    }
    setDismissed(true);
  };

  return (
    <Card className="mb-4 overflow-hidden md:mb-6">
      <div className="flex items-start justify-between gap-4 p-5 pb-3">
        <div>
          <p className="text-lg font-bold">Get set up</p>
          <p className="text-sm text-muted-foreground">
            {completed} of {steps.length} done. A few minutes now and ProfitPad does the math from here on.
          </p>
        </div>
        <button
          onClick={dismiss}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Hide setup checklist"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mx-5 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary transition-all" style={{ width: `${(completed / steps.length) * 100}%` }} />
      </div>
      <div className="mt-3 divide-y divide-border">
        {steps.map((step) => (
          <Link
            key={step.title}
            href={step.href}
            className={cn("flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/50", step.done && "opacity-60")}
          >
            <span
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2",
                step.done ? "border-primary bg-primary text-primary-foreground" : "border-border",
              )}
            >
              {step.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block font-semibold", step.done && "line-through")}>{step.title}</span>
              {!step.done && <span className="block text-sm text-muted-foreground">{step.body}</span>}
            </span>
            {!step.done && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
          </Link>
        ))}
      </div>
    </Card>
  );
}
