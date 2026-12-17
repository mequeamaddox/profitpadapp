src=open('/home/claude/mk/templates/sources/build-tips.py').read()
exec(src[:src.index("lst('tip-photos'")])
# Dec 16 batch (Thu-Sun Dec 17-20). Fees from shared/fees.ts.
# Cards are 60px narrower so values stay clear of TikTok's right-hand icons.
_make=make
def make(name,scenes,*a):
    _make(name,'<style>.card{width:calc(100% - 60px)}</style>'+scenes,*a)
# NEW: board() = hook + fee board on screen from frame 0 with "???" values that reveal one by one.
def board(name,hook,rows,closer,note):
    n=len(rows)
    s=f'<div class="sc" data-a="0" data-b="{1.4+n*1.1+1.2:.1f}"><div class="big a pop" style="font-size:104px;margin:150px 0 56px">{hook}</div><div class="card">'
    for i,(app,val,cls) in enumerate(rows):
        s+=f'<div class="row bd" data-t="{1.4+i*1.1:.1f}" data-w="{1 if cls else 0}"><span>{app}</span><span class="v {cls}" data-val="{val}">???</span></div>'
    s+=f'</div><div class="tag" style="color:#9fb3ab">{note}</div></div>\n'
    t=1.4+n*1.1+1.2
    s+=f'<div class="sc" data-a="{t:.1f}" data-b="{t+2:.1f}"><div class="big a pop" style="font-size:100px">{closer}</div></div>\n'
    t+=2
    make(name,s,END,round(t,1),round(t+2.5,1))
    p=f'/home/claude/gen/{name}.html'; h=open(p).read()
    h=h.replace('</style></head>','.bd{border-radius:20px;padding:24px 22px!important;font-size:60px!important}</style></head>')
    h=h.replace('window.render=render;render(0);','''const R0=render;window.render=t=>{R0(t);document.querySelectorAll('.bd').forEach(r=>{const l=t-(+r.dataset.t),v=r.querySelector('.v'),on=l>=0;v.textContent=on?v.dataset.val:'???';
v.style.display='inline-block';v.style.opacity=on?1:.4;v.style.color=on?'':'#111d1a';v.style.transform=on?`scale(${1+.45*(1-E(l/.35))})`:'none';r.style.background=on&&l<1.1?'#d9f7e8':(on&&r.dataset.w==='1'?(v.classList.contains('minus')?'#ffe1e7':'#d9f7e8'):'transparent');});};window.render(0);''')
    open(p,'w').write(h); print(name,round(t+2.5,1))

board('cmp-12','$12 sale. 4 apps.<br><span class="g">One takes $0 👀</span>',
 [('Poshmark','$9.05',''),('eBay','$10.01',''),('Mercari','$10.80',''),('Vinted','$12.00','tot')],
 'Cheap items?<br><span class="g">The app matters<br>more</span>','What’s left after typical seller fees.<br>Before shipping & item cost. Approx.')
board('cmp-25','Same $25 sale.<br><span class="r">Who takes most?</span>',
 [('eBay','−$3.71',''),('Depop','−$1.28',''),('Mercari','−$2.50',''),('Poshmark','−$5.00','minus')],
 'Where do<br>you list<br><span class="g">first?</span> 👇','Typical seller fees, approx.<br>Shipping rules differ by app.')

make('poll-deathpile','''
<div class="sc" data-a="0" data-b="1.6"><div class="big a pop">Be honest.<br>How big is your<br><span class="r">death pile? 😬</span></div></div>
<div class="sc" data-a="1.6" data-b="6.6"><div class="pill a">Unlisted items at home</div><div class="card">
<div class="row a" data-d="0.0"><span><b style="color:#15845b">A</b>&nbsp; 0–10</span><span class="v">Saint 😇</span></div>
<div class="row a" data-d="0.9"><span><b style="color:#15845b">B</b>&nbsp; 11–50</span><span class="v">Normal</span></div>
<div class="row a" data-d="1.8"><span><b style="color:#15845b">C</b>&nbsp; 51–100</span><span class="v">Uh oh</span></div>
<div class="row a" data-d="2.7"><span><b style="color:#15845b">D</b>&nbsp; 100+</span><span class="v minus">No comment</span></div>
</div></div>
<div class="sc" data-a="6.6" data-b="9.0"><div class="big a pop" style="font-size:100px">50 items × $6<br>= <span class="r">$300 cash</span><br>in a closet</div><div class="sub a" data-d="0.3">Example. Your pile may vary 😅</div></div>
<div class="sc" data-a="9.0" data-b="11.0"><div class="big a pop" style="font-size:100px">List <span class="g">3 tonight.</span><br>Then tell me<br>your letter 👇</div></div>
''',END,11.0,13.5)

make('math-ebay-100','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">$100 eBay sale.<br>Paid $30 for it.<br><span class="r">You keep…? 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="7.3"><div class="pill a">Example flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold for</span><span class="v">$100.00</span></div>
<div class="row a" data-d="0.6"><span>eBay fee (~13%)</span><span class="v minus">−$13.65</span></div>
<div class="row a" data-d="1.3"><span>Promoted ad (5%)</span><span class="v minus">−$5.00</span></div>
<div class="row a" data-d="2.0"><span>Free shipping</span><span class="v minus">−$9.00</span></div>
<div class="row a" data-d="2.7"><span>Box + tape</span><span class="v minus">−$1.50</span></div>
<div class="row a" data-d="3.4"><span>Item cost</span><span class="v minus">−$30.00</span></div>
<div class="row a" data-d="4.1" style="font-size:66px"><span>You keep</span><span class="v tot">$40.85</span></div>
</div></div>
<div class="sc" data-a="7.3" data-b="9.3"><div class="big a pop" style="font-size:100px">Not $70.<br><span class="r">$40.85.</span></div><div class="sub a" data-d="0.3">“Free” shipping is never free.</div></div>
<div class="sc" data-a="9.3" data-b="11.0"><div class="big a pop" style="font-size:100px">Do you offer<br><span class="g">free shipping?</span> 👇</div></div>
''',END,11.0,13.5)

lst('tip-after-xmas','Thrift runs<br>after Christmas:<br><span class="g">look for these 🎁</span>',
 ['<span class="g">New-in-box</span><br>unwanted gifts','Winter <span class="g">coats</span><br>& boots','<span class="g">Games & puzzles</span><br>(count the pieces)','Small <span class="g">kitchen<br>gadgets</span><br>(plug them in!)','<span class="g">Tags still on</span><br>clothing'],
 'What’s your best<br><span class="g">January find?</span> 👇')

make('spot-marketplace','''
<div class="sc" data-a="0" data-b="1.6"><div class="big a pop">You sold on<br>3 apps this year.<br><span class="r">Which one<br>made you money?</span></div></div>
<div class="sc" data-a="1.6" data-b="4.6"><div class="pill a">Example: total sales</div><div class="card">
<div class="row a" data-d="0.0" style="font-size:62px"><span>Poshmark 🥇</span><span class="v">$2,000</span></div>
<div class="row a" data-d="0.5" style="font-size:62px"><span>eBay</span><span class="v">$1,600</span></div>
<div class="row a" data-d="1.0" style="font-size:62px"><span>Mercari</span><span class="v">$1,100</span></div>
</div></div>
<div class="sc" data-a="4.6" data-b="8.2"><div class="pill a">Same example: real profit</div><div class="card">
<div class="row a" data-d="0.0" style="font-size:62px"><span>eBay 🥇</span><span class="v tot">$752</span></div>
<div class="row a" data-d="0.6" style="font-size:62px"><span>Poshmark</span><span class="v">$700</span></div>
<div class="row a" data-d="1.2" style="font-size:62px"><span>Mercari</span><span class="v">$610</span></div>
</div><div class="tag a" data-d="1.5" style="color:#9fb3ab">After fees, shipping & item cost.</div></div>
<div class="sc" data-a="8.2" data-b="10.4"><div class="big a pop" style="font-size:96px">ProfitPad shows<br><span class="g">profit by<br>marketplace</span><br>for you</div></div>
''','Know which app<br><span class="g">really pays</span>',10.4,13.0)
