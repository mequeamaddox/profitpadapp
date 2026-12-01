import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useAuthContext } from "@/context/auth-context";

/*
 * Sends one tiny, anonymous page-view beacon per page to our own server
 * (see server/traffic.ts). A random id in localStorage tells repeat visits
 * apart; nothing goes to a third party. Admins' browsers are never counted.
 */

const VID = "pp_vid";
const NOTRACK = "pp_notrack";

function visitorId() {
  try {
    let v = localStorage.getItem(VID);
    if (!v) {
      v = (crypto as any).randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(VID, v!);
    }
    return v!;
  } catch {
    return null;
  }
}

export default function VisitTracker() {
  const [location] = useLocation();
  const { user, isLoading } = useAuthContext();
  const first = useRef(true);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (isLoading) return;
    try {
      if (user?.isAdmin) localStorage.setItem(NOTRACK, "1");
      if (localStorage.getItem(NOTRACK)) return;
    } catch {}
    if (last.current === location) return;
    last.current = location;
    const vid = visitorId();
    if (!vid) return;

    const params = new URLSearchParams(window.location.search);
    const body = {
      vid,
      path: location,
      // Only the first page of a visit carries where they came from
      ref: first.current ? document.referrer : "",
      utmSource: params.get("utm_source") ?? "",
      utmCampaign: params.get("utm_campaign") ?? "",
    };
    first.current = false;
    fetch("/api/t", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  }, [location, user, isLoading]);

  return null;
}
