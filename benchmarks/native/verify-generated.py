import sys,json,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent/'benchmark-runtime'))
import quickjs
code=Path(sys.argv[1]).read_text(encoding='utf-8')
ctx=quickjs.Context();ctx.set_time_limit(2);ctx.set_memory_limit(16*1024*1024)
cases=[([],0,dict(subtotalCents=0,discountCents=0,shippingCents=0,totalCents=0)),([dict(priceCents=1500,quantity=2)],0,dict(subtotalCents=3000,discountCents=0,shippingCents=500,totalCents=3500)),([dict(priceCents=10000,quantity=1)],0,dict(subtotalCents=10000,discountCents=0,shippingCents=0,totalCents=10000)),([dict(priceCents=10000,quantity=1)],10,dict(subtotalCents=10000,discountCents=1000,shippingCents=500,totalCents=9500)),([dict(priceCents=999,quantity=1)],15,dict(subtotalCents=999,discountCents=149,shippingCents=500,totalCents=1350)),([dict(priceCents=500,quantity=2)],100,dict(subtotalCents=1000,discountCents=1000,shippingCents=0,totalCents=0)),([dict(priceCents=0,quantity=8)],0,dict(subtotalCents=0,discountCents=0,shippingCents=0,totalCents=0)),([dict(priceCents=300,quantity=1),dict(priceCents=300,quantity=2)],0,dict(subtotalCents=900,discountCents=0,shippingCents=500,totalCents=1400))]
start=time.perf_counter();passed=0;errors=[]
try:
 ctx.eval(code)
 for i,(items,discount,expected) in enumerate(cases):
  result=ctx.eval('JSON.stringify(summarizeCart('+json.dumps(items)+','+str(discount)+'))')
  if json.loads(result)==expected:passed+=1
  else:errors.append('case_'+str(i+1))
 for items,discount in [([dict(priceCents=-1,quantity=1)],0),([dict(priceCents=1,quantity=1.5)],0),([],101)]:
  ok=ctx.eval('(()=>{try{summarizeCart('+json.dumps(items)+','+str(discount)+');return false}catch(e){return e instanceof RangeError}})()')
  if ok:passed+=1
  else:errors.append('validation')
 if ctx.eval('(()=>{const a=[{priceCents:1500,quantity:2}];const before=JSON.stringify(a);summarizeCart(a,10);return before===JSON.stringify(a)})()'):passed+=1
 else:errors.append('mutation')
except Exception:errors.append('execution_error_or_limit')
# Separate regression discovered by the native Swarm reviewer. Preserve the original 12-case score.
precision=dict(passed=0,total=1,errors=[])
try:
 result=json.loads(ctx.eval('JSON.stringify(summarizeCart([{priceCents:9007199254740990,quantity:1}],50))'))
 expected=dict(subtotalCents=9007199254740990,discountCents=4503599627370495,shippingCents=0,totalCents=4503599627370495)
 if result==expected:precision['passed']=1
 else:precision['errors'].append('safe_integer_discount_precision')
except Exception:precision['errors'].append('execution_error_or_limit')
print(json.dumps(dict(passed=passed,total=12,errors=errors,precisionRegression=precision,executionMs=round((time.perf_counter()-start)*1000,2))))
