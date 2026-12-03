import re,sys
src=open('/home/claude/mk/templates/mistakes.html').read()
start=src.index('<div class="sc" data-a="0"'); end=src.index('<div class="sc end"')
endblk_start=end; endblk_end=src.index('<script>')
endblk=src[endblk_start:endblk_end]
def make(name,scenes,endtxt,endstart,total):
    e=re.sub(r'data-a="[\d.]+" data-b="[\d.]+"',f'data-a="{endstart}" data-b="{total}"',endblk,1)
    e=re.sub(r'<div class="big a" data-d="0.3"[^>]*>.*?</div>',f'<div class="big a" data-d="0.3" style="margin-top:40px;font-size:96px">{endtxt}</div>',e,1,flags=re.S)
    extra='<style>.card .row{font-size:56px}.tot{color:#15845b}.minus{color:#e11d48}.pill{display:inline-block;background:#3bce89;color:#0b1a15;border-radius:24px;padding:10px 30px;font-size:46px;font-weight:800;margin-bottom:34px}.hk{background:#fff;color:#0b1a15;border-radius:36px;padding:40px 50px}</style>'
    out=src[:start].replace('</style>','</style>'+extra)+scenes+e+src[endblk_end:]
    open(f'/home/claude/gen/{name}.html','w').write(out)

make('math-posh','''
<div class="sc" data-a="0" data-b="1.6"><div class="big a pop">$60 sale<br>on Poshmark.<br><span class="r">You keep…?</span></div></div>
<div class="sc" data-a="1.6" data-b="9.5"><div class="pill a">Example flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold for</span><span class="v">$60.00</span></div>
<div class="row a" data-d="1.0"><span>Poshmark fee (20%)</span><span class="v minus">−$12.00</span></div>
<div class="row a" data-d="2.2"><span>Thrift cost</span><span class="v minus">−$8.00</span></div>
<div class="row a" data-d="3.4"><span>Mailer + tape</span><span class="v minus">−$1.00</span></div>
<div class="row a" data-d="4.8" style="font-size:64px"><span>Real profit</span><span class="v tot">$39.00</span></div>
</div><div class="tag a" data-d="5.4" style="color:#9fb3ab">Buyer pays shipping on Poshmark. Fee per shared/fees: 20% over $15.</div></div>
<div class="sc" data-a="9.5" data-b="12.2"><div class="big a pop" style="font-size:96px">$21 of every $60<br><span class="r">never hits your pocket</span></div><div class="sub a" data-d="0.6">And that's before gas to the thrift store.</div></div>
''','Every flip,<br><span class="g">real profit</span>',12.2,16)

make('miles-tax','''
<div class="sc" data-a="0" data-b="1.6"><div class="big a pop">Your sourcing<br>drives could be<br><span class="g">worth $2,184</span></div></div>
<div class="sc" data-a="1.6" data-b="4.6"><div class="pill a">Example</div><div class="big a" data-d="0.15" style="font-size:96px">30 miles<br><span class="g">× 2 runs a week</span></div><div class="sub a" data-d="0.7">Thrift stores, bins, post office…</div></div>
<div class="sc" data-a="4.6" data-b="8.2"><div class="card">
<div class="row a"><span>Miles a year</span><span class="v">3,120</span></div>
<div class="row a" data-d="0.8"><span>2025 IRS rate</span><span class="v">70¢/mi</span></div>
<div class="row a" data-d="1.8" style="font-size:64px"><span>Deduction</span><span class="v tot">$2,184</span></div>
</div></div>
<div class="sc" data-a="8.2" data-b="11.4"><div class="big a pop" style="font-size:96px">No log?<br><span class="r">No deduction.</span></div><div class="sub a" data-d="0.6">Log every trip as you go. Ask your tax pro what applies to you.</div></div>
''','Log miles in<br><span class="g">5 seconds</span>',11.4,15)

make('pov-taxes','''
<div class="sc" data-a="0" data-b="1.8"><div class="big a pop" style="font-size:100px"><span class="m">POV:</span><br>your tax preparer<br>asks what you<br><span class="g">spent on inventory</span></div></div>
<div class="sc" data-a="1.8" data-b="5"><div class="big a pop" style="font-size:96px">You, opening<br><span class="r">4 apps,<br>2 notebooks<br>& a shoebox</span><br>of receipts</div></div>
<div class="sc" data-a="5" data-b="7.6"><div class="big a pop" style="font-size:104px">"Was that bin<br>$40 or <span class="r">$45?</span>"</div></div>
<div class="sc" data-a="7.6" data-b="11"><div class="big a pop" style="font-size:96px">Or…<br>one <span class="g">CSV export</span><br>with every sale,<br>fee & mile</div></div>
''','Tax season,<br><span class="g">sorted</span>',11,14.5)
