src=open('/home/claude/mk/templates/sources/build.py').read()
exec(src[:src.index("make('math-posh'")])
END='Follow for more<br><span class="g">flipping tips</span>'
def lst(name,hook,items,closer):
    s=f'<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">{hook}</div></div>\n'
    t=1.5
    for i,it in enumerate(items):
        s+=f'<div class="sc" data-a="{t:.1f}" data-b="{t+1.4:.1f}"><div class="num a pop">{i+1}</div><div class="big a" style="font-size:96px">{it}</div></div>\n'; t+=1.4
    s+=f'<div class="sc" data-a="{t:.1f}" data-b="{t+2:.1f}"><div class="big a pop" style="font-size:96px">{closer}</div></div>\n'; t+=2
    make(name,s,END,round(t,1),round(t+2.7,1)); print(name,round(t+2.7,1))
lst('tip-photos','Why your<br>listing<br><span class="r">isn’t selling 📸</span>',
 ['Shoot by a<br><span class="g">window</span>, not<br>under a lamp','Plain<br><span class="g">background</span>','Show the<br><span class="g">tag & flaws</span>','Measurements<br><span class="g">in a photo</span>','First photo:<br><span class="g">whole item,<br>no clutter</span>'],
 'Which one<br>do you <span class="r">skip?</span> 👇')
lst('tip-glossary','Reseller words<br><span class="g">nobody explains</span> 🤔',
 ['<span class="g">NWT</span><br>New With Tags','<span class="g">NWOT</span><br>New Without<br>Tags','<span class="g">EUC</span><br>Excellent Used<br>Condition','<span class="g">COGS</span><br>What you paid<br>for inventory','<span class="g">ROI</span><br>Profit ÷ cost<br><span class="m" style="font-size:64px">$5 cost, $15 profit = 300%</span>'],
 'Which one<br>confused you<br><span class="g">at first?</span> 👇')
lst('tip-redflags','Put it back<br>if you see<br><span class="r">this 🚩</span>',
 ['<span class="r">Yellow</span><br>armpit stains','<span class="r">Pilling</span><br>all over','<span class="r">Broken zipper</span><br>you won’t fix','<span class="r">Smoke</span><br>smell','<span class="r">No brand tag</span><br>(hard to price)'],
 'What’s your<br>instant <span class="r">“nope”?</span> 👇')
lst('tip-shipping','Shipping<br>mistakes eating<br><span class="r">your profit 📦</span>',
 ['Not <span class="g">weighing</span><br>before you list','Forgetting the<br><span class="g">box’s weight</span>','Buying mailers<br><span class="g">one at a time</span>','Guessing<br><span class="g">box size</span>','Skipping<br><span class="g">discounted<br>labels</span>'],
 'Which one<br>got <span class="r">you?</span> 👇')
make('tip-solds','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">Stop pricing<br>off <span class="r">ACTIVE</span><br>listings ❌</div></div>
<div class="sc" data-a="1.5" data-b="3.3"><div class="big a pop" style="font-size:100px"><span class="r">Active</span> =<br>what sellers<br><span class="m">hope</span> to get</div></div>
<div class="sc" data-a="3.3" data-b="5.1"><div class="big a pop" style="font-size:100px"><span class="g">Sold</span> =<br>what buyers<br><span class="g">actually paid</span></div></div>
<div class="sc" data-a="5.1" data-b="7.1"><div class="pill a">On eBay</div><div class="big a" data-d="0.1" style="font-size:96px">Filters →<br><span class="g">Sold items</span></div></div>
<div class="sc" data-a="7.1" data-b="9.3"><div class="big a pop" style="font-size:92px">Price near<br>recent solds,<br><span class="g">adjust for<br>condition</span></div></div>
<div class="sc" data-a="9.3" data-b="11.1"><div class="big a pop" style="font-size:96px">Do you check<br><span class="g">solds</span> first? 👇</div></div>
''',END,11.1,13.8)
