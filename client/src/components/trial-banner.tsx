import { Link } from "wouter";
import { useAuthContext } from "@/context/auth-context";
import { trialActive, trialDaysLeft } from "@shared/plans";

/** Days left in the free trial, with a way to pick a plan. Nothing once they've paid. */
export default function TrialBanner() {
  const { user } = useAuthContext();
  if (!user || user.isAdmin || user.teamRole === "member" || !trialActive(user)) return null;
  const days = trialDaysLeft(user);
  const urgent = days <= 2;
  return (
    <div
      className={
        "flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-sm font-semibold " +
        (urgent ? "bg-amber-100 text-amber-900" : "bg-accent text-accent-foreground")
      }
    >
      <span>
        Free trial: {days} {days === 1 ? "day" : "days"} left
      </span>
      <Link href="/billing" className="rounded-md bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground hover:brightness-110">
        Choose a plan
      </Link>
    </div>
  );
}
