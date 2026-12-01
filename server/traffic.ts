import type { Express, RequestHandler } from "express";
import { lt, sql } from "drizzle-orm";
import { db } from "./db";
import { siteVisits, users } from "@shared/schema";
import { eq } from "drizzle-orm";

/*
 * First-party visit counting for the admin dashboard. The browser sends one
 * small beacon per page view with an anonymous random visitor id kept in
 * localStorage. No IP address, no cookies, no third parties. Admins and
 * obvious bots aren't counted. Visits older than 400 days are deleted.
 */

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora|pinterest|vkshare|whatsapp|telegram|discord|curl|wget|python|headless|lighthouse|monitor|scan/i;

function classify(ua: string, refHost: string, utm: string): string {
  const u = utm.toLowerCase();
  if (u) {
    if (u.includes("tiktok")) return "TikTok";
    if (u.includes("email")) return "Email";
    if (u.includes("google")) return "Google";
    if (u.includes("facebook") || u === "fb") return "Facebook";
    if (u.includes("instagram") || u === "ig") return "Instagram";
    return u.slice(0, 40);
  }
  // In-app browsers often send no referrer, but say who they are
  if (/musical_ly|bytedance|tiktok/i.test(ua) || /tiktok\.com$/.test(refHost)) return "TikTok";
  if (/Instagram/i.test(ua) || /instagram\.com$/.test(refHost)) return "Instagram";
  if (/FBAN|FBAV/i.test(ua) || /facebook\.com$|fb\.com$/.test(refHost)) return "Facebook";
  if (/(^|\.)google\./.test(refHost)) return "Google";
  if (/(^|\.)bing\.com$|duckduckgo\.com$|yahoo\.com$/.test(refHost)) return "Other search";
  if (/(^|\.)t\.co$|twitter\.com$|x\.com$/.test(refHost)) return "X";
  if (/reddit\.com$/.test(refHost)) return "Reddit";
  if (/mail\.|outlook\.|gmail/.test(refHost)) return "Email";
  if (/chatgpt\.com$|openai\.com$|perplexity\.ai$|claude\.ai$|gemini\.google\.com$/.test(refHost)) return "AI assistants";
  if (refHost && !/profitpadapp\.com$/.test(refHost)) return refHost.slice(0, 60);
  return "Direct";
}

const clean = (v: unknown, max: number) => String(v ?? "").slice(0, max);

export async function pruneVisits(now = new Date()) {
  await db.delete(siteVisits).where(lt(siteVisits.createdAt, new Date(now.getTime() - 400 * 86_400_000)));
}

export function registerTrafficRoutes(app: Express, requireAuth: RequestHandler) {
  app.post("/api/t", async (req: any, res) => {
    res.status(204).end(); // never make the visitor wait
    try {
      const ua = String(req.headers["user-agent"] ?? "");
      if (!ua || BOT.test(ua)) return;
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body ?? {};
      const vid = clean(body.vid, 64);
      const path = clean(body.path, 200).split("?")[0] || "/";
      if (!/^[a-zA-Z0-9-]{8,64}$/.test(vid) || !path.startsWith("/")) return;

      const userId: string | null = req.session?.userId ?? null;
      if (userId) {
        const [u] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, userId));
        if (u?.isAdmin) return;
      }
      let refHost = "";
      try {
        refHost = body.ref ? new URL(String(body.ref)).hostname.replace(/^www\./, "") : "";
      } catch {}
      await db.insert(siteVisits).values({
        visitorId: vid,
        userId,
        path,
        source: classify(ua, refHost, clean(body.utmSource, 60)),
        referrerHost: refHost || null,
        campaign: clean(body.utmCampaign, 80) || null,
        device: /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop",
      });
    } catch (error) {
      console.error("Visit tracking failed:", (error as Error)?.message);
    }
  });

  app.get("/api/admin/traffic", requireAuth, async (req: any, res) => {
    const [me] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, req.user.claims.sub));
    if (!me?.isAdmin) return res.status(403).json({ message: "Admins only" });
    const days = Math.min(90, Math.max(1, parseInt(String(req.query.days ?? "14"), 10) || 14));
    const since = sql`now() - make_interval(days => ${days}::int)`;
    const tz = sql.raw(`'America/New_York'`);

    const daily = await db.execute(sql`
      select to_char(date_trunc('day', created_at at time zone 'UTC' at time zone ${tz}), 'YYYY-MM-DD') as day,
             count(distinct visitor_id)::int as visitors, count(*)::int as views
      from site_visits where created_at > ${since} group by 1 order by 1`);

    // Each visitor's first source in the window; did they sign up / pay after?
    const sources = await db.execute(sql`
      with firsts as (
        select distinct on (visitor_id) visitor_id, source from site_visits
        where created_at > ${since} order by visitor_id, created_at
      ), people as (
        select distinct visitor_id, user_id from site_visits where user_id is not null and created_at > ${since}
      ), signed as (
        select p.visitor_id, u.id as user_id from people p join users u on u.id = p.user_id
        where u.created_at > ${since} and not coalesce(u.is_admin, false)
      ), paid as (
        select distinct s.visitor_id from signed s join payments pay on pay.user_id = s.user_id and pay.refunded_at is null
      )
      select f.source, count(*)::int as visitors,
             count(distinct sg.visitor_id)::int as signups, count(distinct pd.visitor_id)::int as paid
      from firsts f left join signed sg on sg.visitor_id = f.visitor_id left join paid pd on pd.visitor_id = f.visitor_id
      group by f.source order by visitors desc limit 12`);

    const pages = await db.execute(sql`
      select path, count(*)::int as views, count(distinct visitor_id)::int as visitors
      from site_visits where created_at > ${since} and user_id is null
      group by path order by visitors desc limit 10`);

    const [funnel] = (
      await db.execute(sql`
      select
        (select count(distinct visitor_id) from site_visits where created_at > ${since})::int as visitors,
        (select count(distinct visitor_id) from site_visits where created_at > ${since} and path in ('/register', '/onboarding'))::int as "reachedSignup",
        (select count(*) from users where created_at > ${since} and not coalesce(is_admin, false) and team_owner_id is null)::int as signups,
        (select count(distinct user_id) from payments where created_at > ${since} and refunded_at is null)::int as paid,
        (select count(distinct visitor_id) from site_visits where created_at > date_trunc('day', now() at time zone ${tz}) at time zone ${tz})::int as today,
        (select count(*) from site_visits where created_at > ${since} and device = 'mobile')::int as "mobileViews",
        (select count(*) from site_visits where created_at > ${since})::int as views`)
    ).rows as any[];

    res.json({ days, daily: daily.rows, sources: sources.rows, pages: pages.rows, funnel });
  });
}
