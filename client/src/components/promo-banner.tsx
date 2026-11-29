import { useEffect, useState } from "react";
import { activePromo, planPrice, type PaidPlanId } from "@shared/plans";
import { cn } from "@/lib/utils";

function timeLeft(endsAt: string) {
  const ms = Date.parse(endsAt) - Date.now();
  if (ms <= 0) return null;
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d > 0 ? `${d}d ${h}h left` : h > 0 ? `${h}h ${m}m left` : `${m}m left`;
}

/** Sale banner with a live countdown. Renders nothing when no sale is running. */
export default function PromoBanner({
  onClick,
  className,
}: {
  onClick?: () => void;
  className?: string;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const promo = activePromo();
  if (!promo) return null;
  const left = timeLeft(promo.endsAt);
  if (!left) return null;

  const pro: PaidPlanId = "professional";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={cn(
        "flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-gradient-to-r from-rose-600 via-rose-500 to-orange-500 px-4 py-2.5 text-center text-sm font-semibold text-white",
        onClick && "transition hover:brightness-110",
        className,
      )}
    >
      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider">
        {promo.name}
      </span>
      <span>
        {promo.percentOff}% off yearly plans: Professional ${promo.prices[pro].replace(/\.00$/, "")}/yr{" "}
        <span className="font-normal line-through opacity-75">${planPrice(pro, "yearly").replace(/\.00$/, "")}</span>
      </span>
      <span className="tabular rounded-md bg-black/20 px-2 py-0.5 text-xs">
        Ends {promo.endsLabel} · {left}
      </span>
    </Tag>
  );
}
