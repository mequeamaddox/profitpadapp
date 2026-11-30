import sys, subprocess
from playwright.sync_api import sync_playwright
html, mode = sys.argv[1], sys.argv[2]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width":1080,"height":1920})
    pg.goto("file://"+html); pg.wait_for_timeout(500)
    if mode=="preview":
        for t in (eval(sys.argv[3]) if len(sys.argv)>3 else [2,10,14.5,18]):
            pg.evaluate(f"render({t})"); pg.screenshot(path=f"/home/claude/video/iprev_{t}.jpg", type="jpeg", quality=80)
    else:
        out=sys.argv[3]; dur=float(sys.argv[4]) if len(sys.argv)>4 else 20; fps=30
        ff=subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","image2pipe","-framerate",str(fps),"-c:v","mjpeg","-i","-","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",out],stdin=subprocess.PIPE)
        for i in range(int(dur*fps)):
            pg.evaluate(f"render({i/fps})")
            ff.stdin.write(pg.screenshot(type="jpeg", quality=92))
        ff.stdin.close(); sys.exit(ff.wait())
    b.close()
