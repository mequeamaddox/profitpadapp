src=open('/home/claude/mk/templates/sources/build.py').read()
exec(src[:src.index("make('math-posh'")])
END='Follow for more<br><span class="g">flipping tips</span>'
# Dec 9 batch: lean into the "guess what you keep" reseller-math format (best avg watch time Dec 6-9).
# Fees from shared/fees.ts: eBay 13.25%+$0.40, Depop 3.3%+$0.45, Etsy 9.5%+$0.45.

make('math-ebay-32','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">Thrifted it<br>for $4.<br><span class="r">Sold for $32.</span><br><span class="g">Profit? 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="6.6"><div class="pill a">Example eBay flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold for</span><span class="v">$32.00</span></div>
<div class="row a" data-d="0.6"><span>eBay fee (~13%)</span><span class="v minus">−$4.64</span></div>
<div class="row a" data-d="1.4"><span>Shipping label</span><span class="v minus">−$5.25</span></div>
<div class="row a" data-d="2.2"><span>Thrift cost</span><span class="v minus">−$4.00</span></div>
<div class="row a" data-d="3.0"><span>Mailer</span><span class="v minus">−$0.50</span></div>
<div class="row a" data-d="3.8" style="font-size:66px"><span>Profit</span><span class="v tot">$17.61</span></div>
</div></div>
<div class="sc" data-a="6.6" data-b="8.8"><div class="big a pop" style="font-size:104px">Not $28.<br><span class="g">$17.61.</span></div><div class="sub a" data-d="0.4">Still a 440% return on $4 🔥</div></div>
<div class="sc" data-a="8.8" data-b="10.4"><div class="big a pop" style="font-size:96px">Would you<br><span class="g">flip it?</span> 👇</div></div>
''',END,10.4,13.1)

make('math-depop-30','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">$30 Depop sale.<br><span class="r">Guess what<br>you keep 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="6.0"><div class="pill a">Example flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold for</span><span class="v">$30.00</span></div>
<div class="row a" data-d="0.7"><span>Depop fee (~5%)</span><span class="v minus">−$1.44</span></div>
<div class="row a" data-d="1.5"><span>Thrift cost</span><span class="v minus">−$6.00</span></div>
<div class="row a" data-d="2.3"><span>Mailer</span><span class="v minus">−$0.50</span></div>
<div class="row a" data-d="3.1" style="font-size:66px"><span>You keep</span><span class="v tot">$22.06</span></div>
</div><div class="tag a" data-d="3.4" style="color:#9fb3ab">Example. Buyer paid shipping. Fees vary.</div></div>
<div class="sc" data-a="6.0" data-b="8.2"><div class="big a pop" style="font-size:100px">Same sale on<br>Poshmark?<br><span class="r">$17.50</span></div><div class="sub a" data-d="0.4">20% fee vs ~5%</div></div>
<div class="sc" data-a="8.2" data-b="9.8"><div class="big a pop" style="font-size:96px">Where do you<br><span class="g">sell most?</span> 👇</div></div>
''',END,9.8,12.5)

make('math-etsy-50','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">$50 Etsy sale.<br><span class="r">Guess what<br>you keep 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="6.6"><div class="pill a">Example vintage flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold for</span><span class="v">$50.00</span></div>
<div class="row a" data-d="0.6"><span>Etsy fees (~10%)</span><span class="v minus">−$5.20</span></div>
<div class="row a" data-d="1.4"><span>Shipping label</span><span class="v minus">−$6.00</span></div>
<div class="row a" data-d="2.2"><span>Item cost</span><span class="v minus">−$12.00</span></div>
<div class="row a" data-d="3.0"><span>Box + tissue</span><span class="v minus">−$1.00</span></div>
<div class="row a" data-d="3.8" style="font-size:66px"><span>You keep</span><span class="v tot">$25.80</span></div>
</div></div>
<div class="sc" data-a="6.6" data-b="8.6"><div class="big a pop" style="font-size:96px">ProfitPad<br><span class="g">fills in the fee</span><br>for you</div><div class="sub a" data-d="0.4">eBay, Poshmark, Mercari, Etsy…</div></div>
<div class="sc" data-a="8.6" data-b="10.4"><div class="big a pop" style="font-size:92px">Real profit on<br><span class="g">every sale</span>,<br>by marketplace</div></div>
''','Every flip,<br><span class="g">real profit</span>',10.4,13.1)
