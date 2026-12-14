src=open('/home/claude/mk/templates/sources/build-tips.py').read()
exec(src[:src.index("lst('tip-photos'")])
# Dec 13 batch (Mon-Wed Dec 14-16). Fees from shared/fees.ts:
# eBay 13.25%+$0.40, Mercari 10%, Poshmark 20% (>=$15), StockX ~12%.
make('math-ebay-18','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">Thrifted it: $3.<br>Sold it: $18.<br><span class="r">Profit? 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="6.6"><div class="pill a">Example flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold on eBay</span><span class="v">$18.00</span></div>
<div class="row a" data-d="0.6"><span>eBay fee (~13%)</span><span class="v minus">−$2.79</span></div>
<div class="row a" data-d="1.4"><span>Label you paid</span><span class="v minus">−$5.00</span></div>
<div class="row a" data-d="2.2"><span>Thrift cost</span><span class="v minus">−$3.00</span></div>
<div class="row a" data-d="3.0"><span>Mailer</span><span class="v minus">−$0.50</span></div>
<div class="row a" data-d="3.8" style="font-size:66px"><span>You keep</span><span class="v tot">$6.71</span></div>
</div></div>
<div class="sc" data-a="6.6" data-b="8.8"><div class="big a pop" style="font-size:100px">“$15 profit”<br>was really<br><span class="r">$6.71</span></div><div class="sub a" data-d="0.4">Fees + shipping eat cheap flips.</div></div>
<div class="sc" data-a="8.8" data-b="10.4"><div class="big a pop" style="font-size:96px">Did you<br><span class="g">guess close?</span> 👇</div></div>
''',END,10.4,13.1)

make('cmp-80','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">Same $80 sale.<br>Which app<br><span class="r">pays you most? 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="6.4"><div class="pill a">Approx. fee only</div><div class="card">
<div class="row a" data-d="0.0"><span>Poshmark (20%)</span><span class="v">$64.00</span></div>
<div class="row a" data-d="1.0"><span>eBay (~13%)</span><span class="v">$69.00</span></div>
<div class="row a" data-d="2.0" style="font-size:62px"><span>Mercari (10%)</span><span class="v tot">$72.00</span></div>
</div><div class="tag a" data-d="2.4" style="color:#9fb3ab">Example. Rates vary by category & promos.</div></div>
<div class="sc" data-a="6.4" data-b="8.8"><div class="big a pop" style="font-size:96px">But on Posh<br>the <span class="g">buyer pays<br>shipping</span> 📦</div><div class="sub a" data-d="0.4">On eBay & Mercari it’s often you.</div></div>
<div class="sc" data-a="8.8" data-b="10.6"><div class="big a pop" style="font-size:96px">Lowest fee ≠<br><span class="g">most profit</span></div></div>
<div class="sc" data-a="10.6" data-b="12.2"><div class="big a pop" style="font-size:96px">Where do you<br><span class="g">sell most?</span> 👇</div></div>
''',END,12.2,14.9)

make('math-stockx-150','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">$150 sneaker<br>sale on StockX.<br><span class="r">You keep…? 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="6.2"><div class="pill a">Example flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold for</span><span class="v">$150.00</span></div>
<div class="row a" data-d="0.7"><span>StockX fees (~12%)</span><span class="v minus">−$18.00</span></div>
<div class="row a" data-d="1.5"><span>Sneaker cost</span><span class="v minus">−$95.00</span></div>
<div class="row a" data-d="2.3" style="font-size:66px"><span>You keep</span><span class="v tot">$37.00</span></div>
</div><div class="tag a" data-d="2.6" style="color:#9fb3ab">Example. Fees vary by seller level.</div></div>
<div class="sc" data-a="6.2" data-b="8.4"><div class="big a pop" style="font-size:100px">$55 “profit”<br>on paper.<br><span class="r">$37 real.</span></div></div>
<div class="sc" data-a="8.4" data-b="10.2"><div class="big a pop" style="font-size:96px">Did you<br><span class="g">guess close?</span> 👇</div></div>
''',END,10.2,12.9)

make('lot-bin-60','''
<div class="sc" data-a="0" data-b="1.5"><div class="big a pop">$60 bin haul.<br>20 items.<br><span class="r">One sold for $25.<br>Profit? 👇</span></div></div>
<div class="sc" data-a="1.5" data-b="3.3"><div class="big a pop" style="font-size:100px">$60 ÷ 20 =<br><span class="g">$3 per item</span></div></div>
<div class="sc" data-a="3.3" data-b="7.9"><div class="pill a">Example flip</div><div class="card">
<div class="row a" data-d="0.0"><span>Sold on Mercari</span><span class="v">$25.00</span></div>
<div class="row a" data-d="0.6"><span>Mercari fee (10%)</span><span class="v minus">−$2.50</span></div>
<div class="row a" data-d="1.3"><span>Label you paid</span><span class="v minus">−$6.00</span></div>
<div class="row a" data-d="2.0"><span>Item’s share of bin</span><span class="v minus">−$3.00</span></div>
<div class="row a" data-d="2.7"><span>Mailer</span><span class="v minus">−$0.50</span></div>
<div class="row a" data-d="3.4" style="font-size:66px"><span>You keep</span><span class="v tot">$13.00</span></div>
</div></div>
<div class="sc" data-a="7.9" data-b="10.1"><div class="big a pop" style="font-size:92px">ProfitPad<br><span class="g">splits the bin cost</span><br>across every item</div></div>
''','Every flip,<br><span class="g">real profit</span>',10.1,12.8)

lst('tip-money','Stop doing this<br>with your<br><span class="r">flip money 🙅</span>',
 ['Mixing it with<br><span class="g">personal</span><br>spending','Losing<br><span class="g">receipts</span>','Forgetting what<br>the <span class="g">bin cost</span>','Spending it all<br>before <span class="g">tax time</span>'],
 'Which one<br>got <span class="r">you?</span> 👇')

lst('tax-dec31','Before Dec 31,<br>flippers<br><span class="g">do this ✅</span>',
 ['Count your<br><span class="g">unsold<br>inventory</span>','Total your<br><span class="g">mileage log</span>','Download<br><span class="g">sales & fee<br>reports</span>','Save every<br><span class="g">supply receipt</span>'],
 'Not tax advice.<br><span class="g">Bring it to<br>your tax pro</span> 🧾')
