# ProfitPad TikTok kit

Assets on this branch are hosted for Buffer via
https://raw.githubusercontent.com/mequeamaddox/profitpadapp/marketing-assets/<file>
This branch is NOT deployed (Railway deploys `main` only). Never merge it into main.

## Brand
- Background dark green-black #0b1a15 / #101e1a; primary green #15845b; bright accent #3bce89;
  light bg #f6f8f7; text #111d1a; muted #65726d. Sale accents: rose→orange gradient (#e11d48→#f97316).
- Font: DM Sans (installed), bold 700–800, tight letter-spacing on headlines.
- Logo: green price tag with a rising arrow, `logo-icon.svg` (rounded) / `logo-icon-fullbleed.svg`.

## Making a video
1. Copy a template HTML. Each defines `window.render(t)` that draws the frame at time t (seconds), 1080x1920.
2. Preview: `python3 -I render.py /abs/path/x.html preview "[1,4,8]"` writes iprev_<t>.jpg into /home/claude/video/ (edit path in script if needed). Look at them.
3. Render: `python3 -I render.py /abs/path/x.html full /abs/out.mp4 <seconds>` (30fps, H.264). Needs playwright + /usr/bin/google-chrome + ffmpeg.
Keep text out of the bottom ~300px and right ~150px (TikTok UI). Videos are silent (Buffer can't add TikTok sounds).

## Run log / lessons
- Dec 6, 2026: Dec 1-5 posts got ~85-115 views each, avg watch 1.0-1.9s (best: miles-tax 1.88s, mistakes 1.64s; worst: lot 1.02s, static sale images ~1.0s).
  Only the Nov 30 sale video broke out (4,211 views) and drove the only TikTok site visits (45 on Dec 1). Zero TikTok visits, signups or purchases Dec 2-6.
  Change: cut videos to 11-13s with a new beat every ~1.3s, hooks that ask the viewer to guess/answer ("Guess what you keep 👇"). Batch source: templates/sources/build-dec6.py.
  Compare these (ebay-25, stale-inventory, pov-20-flip, tax-checklist, fees-100) against the 15-16s Dec 1-5 batch next run.
- Dec 6, 2026 (from Mequea): "We need more content, not just sales videos." RULE from now on: most posts (about 2 of every 3) are pure value
  content with NO product pitch: tips, how-tos, reseller glossary, thrift red flags, pricing with sold comps, shipping, photo tips, POV humor,
  questions for the comments. End card = logo + "Follow for more flipping tips" + URL; captions end with "Follow for more", not "link in bio".
  Only about 1 in 3 posts mentions ProfitPad features. Template: templates/sources/build-tips.py (lst() makes a numbered-tips video).
- Dec 9, 2026: Dec 6-9 batch (11-13s) roughly doubled avg watch time. Best: ebay-25 "Guess what you keep" 3.6s (88 views),
  math-posh-60 3.1s (113 views, 1 like), stale-inventory 2.2s, tip-photos 2.1s. Weakest: pov-taxes 1.75s. Views still ~20-115/post,
  0 TikTok site visits Dec 3-9, 0 signups/purchases. RULE: the "guess what you keep" reseller-math card is the winning format; use it ~2x per run.
  Batch: templates/sources/build-dec9.py (math-ebay-32, math-depop-30, math-etsy-50). Keep fee labels short ("eBay fee (~13%)") or rows wrap.
- Dec 11, 2026: views dropped to ~25-30/post at 1 post/day. Mequea asked for growth: cadence going to 2-3 posts/day (12pm, 7pm, 9pm ET).
  Extra batch: templates/sources/build-dec11.py (math-mercari-45, math-posh-12, miles-spotlight, tip-titles).
  Buffer upload_asset fails with a permissions error; attach video in create_post as {"video":{"id":null,"url":<raw github url>,"metadata":{"thumbnailOffset":0}}}.
- Dec 13, 2026: Dec 10-13 posts (2-3/day) all stuck at ~6-33 views; best watch: tip-redflags 4.6s (6 views), math-posh-12 2.9s, math-mercari-45 2.6s.
  Higher cadence did NOT raise reach; views/post fell from ~90-115 (Dec 5-8) to ~30. Last 4 days: 0 TikTok site visits, 0 signups, 0 purchases.
  Change: back to 2/day (12pm + 7pm ET) Mon-Wed, more "guess" math + a fee comparison + Lots & Bundles in the math format + tax-year-end checklist.
  Batch: templates/sources/build-dec13.py (math-ebay-18, cmp-80, math-stockx-150, lot-bin-60, tip-money, tax-dec31).
  Note: the 📅 emoji renders as "July 17" in Chrome; use ✅ instead.
- Dec 16, 2026: cmp-80 ("Same $80 sale. Which app pays you most?") was the clear winner: 98 views, 3.2s avg watch, 2 likes. Other Dec 13-15 posts 23-34 views;
  Dec 14 + 15 7pm posts showed only 1-2 views at report time (check whether evening posts keep stalling). 0 TikTok site visits, 0 signups, 0 purchases since Dec 2.
  Change: new board() format in build-dec16.py = hook + fee board visible from frame 0 with "???" that reveal one by one (cmp-12, cmp-25). Also first comment poll
  (poll-deathpile). Compare board() watch time with cmp-80 next run, and noon vs 7pm views.
  The product spotlight post has TikTok's "promotional content" disclosure on (metadata.tiktok.isBrandOrganic), as TikTok asks of posts promoting your own business.
  Batch: cmp-12, poll-deathpile, math-ebay-100, tip-after-xmas, spot-marketplace, cmp-25 (6 posts Dec 17-20).
  Buffer upload_asset works again (Dec 16): upload by raw GitHub url, then attach {"video":{"id":<asset id>,"metadata":{"thumbnailOffset":0}}} in create_post.
  Idea to test next run: every video so far is silent; synthesize a simple original beat/ticks with ffmpeg (no copyrighted music) and compare reach.
