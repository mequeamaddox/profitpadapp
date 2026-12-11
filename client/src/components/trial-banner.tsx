import { useLocation } from "wouter";
import { Sparkles } from "lucide-react";
import { useAuthContext } from "@/context/auth-context";

/** "Free trial: N days left" strip for accounts on the free trial. Renders nothing otherwise. */
export default function TrialBanner() {
  const { user } = useAuthContext();
  const [, setLocation] = useLocation();
  if (!user?.trialActive || user.isAdmin || user.teamRole === "member") return null;
  const days = user.trialDaysLeft ?? 0;

  return (
    <button
      onClick={() => setLocation("/billing")}
      className="mb-4 flex w-full items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent/60 px-4 py-3 text-left text-sm transition hover:border-primary/60 md:mb-6"
    >
      <span className="flex items-center gap-2 font-semibold">
        <Sparkles className="h-4 w-4 text-primary" />
        Free trial: {days} {days === 1 ? "day" : "days"} left
      </span>
      <span className="font-semibold text-primary">Choose a plan →</span>
    </button>
  );
}
