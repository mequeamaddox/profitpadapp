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
