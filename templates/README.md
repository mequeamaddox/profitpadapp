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
