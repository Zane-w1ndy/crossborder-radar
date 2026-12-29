const assert=require("assert"),fs=require("fs"),vm=require("vm");
const html=fs.readFileSync("dist/index.html","utf8"),script=html.split("<script>")[1].split("</script>")[0],w={};
vm.runInNewContext(script,{window:w,globalThis:w,console,Date,JSON,Math,Number,String,Array,Object,Map,Set,RegExp,parseInt,parseFloat});
const c=w.__ecCore;let pass=0;function t(name,fn){try{fn();pass++;console.log("PASS "+name)}catch(e){console.error("FAIL "+name+"\n"+e.stack);process.exitCode=1}}
const m={id:"t",currency:"CNY",exchangeRate:1.2,exchangeDirection:"CNY_TO_LOCAL",commissionRate:.1,baseShipping:0,perKgFee:0,priceMin:1,priceMax:200,effectiveDate:"2026-01-01"};
// P2-9 业务口径更新：目标反推价向上取整到分，85.71 低于 K/(1-佣金-目标净利率)，故期望值由 85.71 改为 85.72。
t("利润公式 K60 P100 佣金10%",()=>{const r=c.calculateProfit({price:100,purchasePrice:50,weightKg:2,market:m});assert.strictEqual(r.K,60);assert.strictEqual(r.netProfit,30);assert.strictEqual(r.targets["20"],85.72)});
t("利润边界拒绝",()=>{assert(!c.calculateProfit({price:0,purchasePrice:1,weightKg:0,market:m}).ok);assert(!c.calculateProfit({price:1,purchasePrice:1,weightKg:0,market:{...m,commissionRate:1}}).ok);const r=c.calculateProfit({price:10,purchasePrice:50,weightKg:0,market:m});assert(r.ok&&r.negativeGrossMargin)});
t("双向汇率",()=>{assert(Math.abs(c.resolveExchangeRate({...m,exchangeRate:7.2,exchangeDirection:"LOCAL_TO_CNY"})-1/7.2)<1e-12)});
t("权重不等100拒算",()=>{const r=c.computeWeightedScore({demand:1,competition:2,logistics:3},{demand:40,competition:30,logistics:29});assert.strictEqual(r.errorCode,"invalid_weights")});
t("缺维度无等级",()=>{const r=c.computeWeightedScore({demand:1,competition:null,logistics:3},{demand:40,competition:30,logistics:30});assert.strictEqual(r.ok,false);assert.strictEqual(r.grade,undefined)});
t("规则分档位",()=>{assert.strictEqual(c.ruleGrade(59),"直接放弃");assert.strictEqual(c.ruleGrade(60),"谨慎考虑");assert.strictEqual(c.ruleGrade(70),"可以测款");assert.strictEqual(c.ruleGrade(80),"强烈推荐");assert.strictEqual(c.ruleGrade(90),"强烈推荐")});
t("规则满分90和待补不缩放",()=>{const r=c.computeRuleScore({price:100,purchasePrice:1,weightKg:.5,sales30:1000,rating:4.7,competitorCount:5,riskLevel:"low"},m,c.calculateProfit({price:100,purchasePrice:1,weightKg:0,market:m}));assert.strictEqual(r.score,90);const z=c.computeRuleScore({price:100,riskLevel:"low"},m,{ok:false});assert(z.items.some(x=>x.status==="pending"));assert(z.score<90)});
t("CSV公式注入",()=>{const s=c.toCsv([["a"],["=SUM(A1)"]]);assert(s.includes("\"'=SUM(A1)\""))});
t("CSV校验错误行不入库",()=>{const h="market,store,productId,title,price,sales,rating,ratingCount,weightKg,source,captureTime,notes";const r=c.parseCompetitorImport([h,"us,s,C1,ok,9,2,4.5,1,.5,manual,2026-12-27,","us,s,C2,bad,9,2,6,1,.5,manual,2026-12-27,"].join("\n"),"csv");assert.strictEqual(r.rows.length,1);assert(r.errors.length)});
t("竞品去重覆盖",()=>{const r=c.mergeCompetitors([{market:"us",productId:"x",captureTime:"2026-12-27",title:"a"}],[{market:"us",productId:"x",captureTime:"2026-12-27",title:"b"}]);assert.strictEqual(r.length,1);assert.strictEqual(r[0].title,"b")});
t("旧状态迁移",()=>{const s=c.migrateState({schemaVersion:2,products:[{id:"old",name:"旧",price:9,sales:2}]});assert.strictEqual(s.schemaVersion,3);assert.strictEqual(s.sources.demo.products[0].source,"demo");assert.strictEqual(s.sources.imported.products.length,0);assert.strictEqual(s.markets.length,8)});
t("损坏状态备份恢复",()=>{const v={"commerceos-demo-state-v3":"{bad"},st={getItem:k=>v[k]??null,setItem:(k,x)=>v[k]=x},s=c.loadStateFromStorage(st,"commerceos-demo-state-v3",123);assert.strictEqual(s.schemaVersion,3);assert.strictEqual(v["commerceos-demo-state-v3-broken-123"],"{bad")});
t("空数据隐藏结论",()=>{assert.strictEqual(c.emptyConclusion([],"结论"),"");assert(c.emptyStateHtml("商品").includes("暂无商品"))});
t("快照只记录当天且缺日为空",()=>{const s=c.defaultState(),d=Date.parse("2026-12-27T12:00:00Z");assert(c.ensureTodaySnapshot(s,"demo",d));const n=s.sources.demo.snapshots.length;assert(!c.ensureTodaySnapshot(s,"demo",d));assert.strictEqual(s.sources.demo.snapshots.length,n);assert.strictEqual(c.aggregateSnapshots(s.sources.demo.snapshots,7,d).filter(x=>x.sales!==null).length,1)});
t("报告字段转义",()=>{const r=c.buildHtmlReport({source:"已导入",markets:[m],products:[{id:"x",name:"<img src=x>",marketId:"t",price:100,purchasePrice:50,weightKg:0}],competitors:[]});assert(!r.includes("<img src=x"));assert(r.includes("&lt;img"))});
t("数组旧状态也能迁移",()=>{const s=c.migrateState([{id:"array-old",name:"数组旧商品",price:8}]);assert.strictEqual(s.sources.demo.products[0].id,"array-old")});

// 只用生产入口做状态恢复，在存储替身中观察写入顺序和失败路径。
const key="commerceos-demo-state-v3",when=Date.parse("2026-12-27T12:00:00Z");
function storageFor(current,failAt){
  const data=new Map([[key,JSON.stringify(current)]]),writes=[];
  return {writes,get length(){return data.size},key:i=>Array.from(data.keys())[i]??null,
    getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),setItem(k,v){
    writes.push(k);
    if(writes.length===failAt)throw new Error("存储空间不足");
    data.set(k,v)
  }}
}
const comp={market:"us",store:"店",productId:"I1",title:"竞品",price:12,sales:3,rating:4.5,ratingCount:2,weightKg:.5,source:"手工",captureTime:"2026-12-27",notes:""};
t("恢复拒绝损坏 JSON、空对象、旧版与无版本文件，原状态零写入",()=>{
  const current=c.defaultState(),before=JSON.stringify(current),store=storageFor(current);
  for(const raw of ["{bad","{}","null","[]",'{"products":[]}',JSON.stringify({...current,schemaVersion:2})]){
    const r=c.restoreState(raw,current,store,when);
    assert(!r.ok&&r.message);
  }
  assert.strictEqual(store.writes.length,0);
  assert.strictEqual(JSON.stringify(current),before);
  assert.strictEqual(store.getItem(key),before);
});
t("恢复拒绝缺分区、坏数组、非法市场和无效权重",()=>{
  const current=c.defaultState(),store=storageFor(current);
  for(const edit of [
    s=>delete s.sources.imported,s=>s.sources.demo.products={},s=>s.activeSource="other",
    s=>s.markets[0].commissionRate=1,s=>s.markets[0].exchangeRate="1",
    s=>s.markets=[],s=>s.settings.weights={demand:150,competition:-50,logistics:0},
    s=>s.sources.demo.products[0].price="100",s=>s.sources.demo.products[0].source="imported",
    s=>s.sources.imported.competitors.push(null),s=>s.sources.demo.snapshots.push({date:"2026-12-27"})
  ]){
    const s=c.defaultState();edit(s);
    assert.strictEqual(c.restoreState(JSON.stringify(s),current,store,when).ok,false,String(edit))
  }
  assert.strictEqual(store.writes.length,0)
});
t("恢复按层级拒绝白名单外的字段",()=>{
  const current=c.defaultState(),store=storageFor(current);
  for(const select of [s=>s,s=>s.settings,s=>s.settings.weights,s=>s.markets[0],s=>s.sources,s=>s.sources.demo,
      s=>s.sources.demo.products[0],s=>s.sources.imported.competitors[0],s=>s.sources.demo.snapshots[0]]){
    const s=c.defaultState();
    c.ensureTodaySnapshot(s,"demo",when);
    c.importCompetitors(s,JSON.stringify([comp]),"json");
    select(s).unexpected="x";
    assert(!c.restoreState(JSON.stringify(s),current,store,when).ok,String(select))
  }
  assert.strictEqual(store.writes.length,0)
});
t("完整 v3 文件先备份再写新状态，保留来源和参数",()=>{
  const current=c.defaultState(),before=JSON.stringify(current),store=storageFor(current),next=c.defaultState();
  c.ensureTodaySnapshot(next,"demo",when);
  c.importCompetitors(next,JSON.stringify([comp]),"json");
  next.settings.weights={demand:10,competition:0,logistics:90};
  const r=c.restoreState(JSON.stringify(next),current,store,when);
  assert(r.ok,r.message);
  assert.deepStrictEqual(store.writes,[key+"-before-restore",key]);
  assert.strictEqual(store.getItem(store.writes[0]),before);
  assert.strictEqual(store.getItem(key),JSON.stringify(r.state));
  assert.strictEqual(r.state.activeSource,"imported");
  assert.strictEqual(r.state.sources.imported.competitors[0].title,"竞品");
  assert.strictEqual(r.state.settings.weights.logistics,90);
  assert.strictEqual(JSON.stringify(current),before)
});
t("备份失败或新状态写入失败均不替换当前状态",()=>{
  const current=c.defaultState(),before=JSON.stringify(current),next=c.defaultState();
  next.sources.demo.products.length=0;
  for(const failAt of [1,2]){
    const store=storageFor(current,failAt);
    const r=c.restoreState(JSON.stringify(next),current,store,when);
    assert(!r.ok&&r.message&&!r.state);
    assert.strictEqual(store.writes.length,failAt);
    assert.strictEqual(store.getItem(key),before);
    assert.strictEqual(JSON.stringify(current),before)
  }
});
t("禁用 localStorage 属性或读操作时启动并使用内存存储",()=>{
  for(const host of [{get localStorage(){throw new Error("禁止访问")}},
      {localStorage:{getItem(){throw new Error("禁止读取")}}}]){
    const session=c.openSession(host,when);
    assert(session.memory&&session.state.sources.demo.products.length);
    const r=c.restoreState(JSON.stringify(c.defaultState()),session.state,session.storage,when);
    assert(r.ok,r.message);
    assert.strictEqual(session.storage.getItem(key),JSON.stringify(r.state))
  }
});
t("v2.1 渠道、上下架、待优化、标签和需求来源迁移后可再次恢复",()=>{
  const legacy={schemaVersion:2,products:["on","off","warn"].map((status,i)=>({
    id:"old"+i,name:"旧商品",channel:"淘宝 / 1688",status,tag:"标签",icon:"☆",price:12,
    sales:5,fromNeed:"耐用",sourceNeedId:"need-1"
  }))};
  const old=c.loadStateFromStorage({getItem:k=>k==="commerceos-demo-state-v1"?JSON.stringify(legacy):null},key,when);
  const result=c.restoreState(JSON.stringify(old),c.defaultState(),storageFor(c.defaultState()),when);
  assert(result.ok,result.message);
  const ps=c.migrateState(result.state).sources.demo.products;
  assert.strictEqual(ps.map(p=>p.status).join(","),"active,inactive,warn");
  assert(ps.every(p=>p.channel==="淘宝 / 1688"&&p.tag==="标签"&&p.icon==="☆"&&p.sourceNeedId==="need-1"&&p.fromNeed==="耐用"&&p.sales30===5))
});
t("竞品 JSON 逐行跳过非对象与非法字段，保留后续有效行",()=>{
  const bad=[null,3,false,"x",[],{...comp,price:{}},{...comp,title:[]}];
  const result=c.parseCompetitorImport(JSON.stringify([...bad,comp]),"json");
  assert.strictEqual(result.errors.length,bad.length);
  assert(result.errors[0].includes("第 1 行"));
  assert.strictEqual(result.rows.length,1);
  assert.strictEqual(result.rows[0].productId,"I1")
});
t("从演示区导入竞品只写已导入区并切换，重复导入仍去重",()=>{
  const s=c.defaultState();
  s.sources.demo.competitors.push({...comp,title:"原演示"});
  const before=JSON.stringify(s.sources.demo);
  c.importCompetitors(s,JSON.stringify([null,comp]),"json");
  assert.strictEqual(s.activeSource,"imported");
  assert.strictEqual(s.sources.imported.competitors[0].title,"竞品");
  c.importCompetitors(s,c.toCsv([Object.keys(comp),Object.values({...comp,title:"更新"})]),"csv");
  assert.strictEqual(s.sources.imported.competitors.length,1);
  assert.strictEqual(s.sources.imported.competitors[0].title,"更新");
  assert.strictEqual(JSON.stringify(s.sources.demo),before)
});
t("全部竞品无效时不切换也不写入",()=>{
  const s=c.defaultState(),before=JSON.stringify(s);
  assert.strictEqual(c.importCompetitors(s,"[null]","json").errors.length,1);
  assert.strictEqual(JSON.stringify(s),before)
});

const dims={demand:100,competition:0,logistics:0},shippingMarket={...m,baseShipping:5,perKgFee:5};
const scored={id:"T",name:"测试",marketId:"t",price:100,purchasePrice:50,weightKg:2,demandScore:10,competitorCount:2};
const custom={demand:0,competition:0,logistics:100};
t("权重拒绝 150/-50/0、越界及不精确合计",()=>{
  for(const values of [[150,-50,0],[100.1,0,-.1],[40,30,30.00001]]){
    const [demand,competition,logistics]=values;
    const r=c.computeWeightedScore(dims,{demand,competition,logistics});
    assert(!r.ok&&r.errorCode==="invalid_weights"&&r.score===undefined&&r.grade===undefined)
  }
});
t("权重拒绝空白、空值、布尔值和非有限数",()=>{
  for(const logistics of [""," ",null,undefined,[],false,"NaN",Infinity,NaN]){
    const w={demand:100,competition:0,logistics};
    assert.strictEqual(c.parseWeights(w),null);
    assert.strictEqual(c.computeWeightedScore(dims,w).errorCode,"invalid_weights")
  }
});
t("权重允许有效的 0、100 和小数，按表单原值校验",()=>{
  const w=c.parseWeights({demand:"100",competition:"0",logistics:"0"});
  assert.strictEqual(c.computeWeightedScore(dims,w).score,100);
  assert.strictEqual(c.computeWeightedScore(dims,{demand:12.5,competition:87.5,logistics:0}).score,12.5)
});
t("采购价变动只影响成本与利润，不改变物流规则分和加权物流分",()=>{
  const values=[0,50,100].map(purchasePrice=>c.evaluateProduct({...scored,purchasePrice},shippingMarket,custom));
  assert.strictEqual(values[1].profit.K,75);
  assert(values[0].profit.netProfit>values[2].profit.netProfit);
  for(const result of values){
    const shipping=result.rule.items.find(i=>i.label==="物流成本占比");
    assert.strictEqual(shipping.score,10);
    assert(shipping.evidence.includes("15.0%"));
    assert.strictEqual(result.dims.logistics,85);
    assert.strictEqual(result.weighted.score,85)
  }
});
t("物流占比独立于缺失采购价，缺重量时仍待补",()=>{
  const missingBuy=c.evaluateProduct({...scored,purchasePrice:null},shippingMarket,custom);
  assert(!missingBuy.profit.ok);
  assert.strictEqual(missingBuy.dims.logistics,85);
  const missingWeight=c.evaluateProduct({...scored,weightKg:null},shippingMarket,custom);
  assert.strictEqual(missingWeight.dims.logistics,null);
  assert(!missingWeight.weighted.ok)
});
t("CSV 与页面使用相同自定义权重、物流占比和参数快照",()=>{
  const view=c.evaluateProduct(scored,shippingMarket,custom);
  const q=c.buildReportRows([scored],[],[shippingMarket],"演示数据",custom);
  const get=name=>q.rows[1][q.headers.indexOf(name)];
  assert.strictEqual(get("加权分"),view.weighted.score);
  assert.strictEqual(get("加权等级"),"S");
  assert.strictEqual(get("规则分"),view.rule.score);
  assert(get("评分明细").includes("物流成本占售价 15.0%"));
  const snapshot=JSON.parse(get("参数快照"));
  assert.deepStrictEqual(snapshot.weights,custom);
  assert.strictEqual(snapshot.baseShipping,5);
  assert(c.toCsv(q.rows).includes('""logistics"":100'))
});
t("HTML 报告显示自定义分数、等级及权重快照",()=>{
  const html=c.buildHtmlReport({products:[scored],markets:[shippingMarket],source:"已导入",weights:custom});
  assert(html.includes("<td>85</td><td>S</td>"));
  assert(html.includes("物流 100%"));
  assert(html.includes("&quot;logistics&quot;:100"))
});
t("佣金 60% 保留净利、保本价和两个可达目标价",()=>{
  const market={...m,commissionRate:.6},r=c.calculateProfit({...scored,market});
  assert(r.ok);
  assert.strictEqual(r.netProfit,-20);
  assert.strictEqual(r.breakEvenPrice,150);
  assert.strictEqual(r.targets[20],300);
  assert.strictEqual(r.targets[30],600);
  assert.strictEqual(r.targets[40],null);
  const q=c.buildReportRows([scored],[],[market],"演示数据",custom);
  assert.strictEqual(q.rows[1][q.headers.indexOf("目标价40%")],"—");
  assert(c.buildHtmlReport({products:[scored],markets:[market]}).includes("<td>600</td><td>—</td>"))
});
t("佣金 70%、80% 及接近 100% 的目标边界独立判定",()=>{
  for(const fee of [.7,.8,.999]){
    const r=c.calculateProfit({...scored,market:{...m,commissionRate:fee}});
    assert(r.ok&&Number.isFinite(r.breakEvenPrice)&&Number.isFinite(r.netProfit));
    assert.strictEqual(r.targets[20],fee===.7?600:null);
    assert.strictEqual(r.targets[30],null);
    assert.strictEqual(r.targets[40],null)
  }
});
t("零佣金合法，负运费和无效佣金仍整体拒绝",()=>{
  assert(c.calculateProfit({...scored,market:{...m,commissionRate:0}}).ok);
  for(const patch of [{commissionRate:null},{commissionRate:-.1},{commissionRate:1.1},{baseShipping:-1},{perKgFee:-1}]){
    assert(!c.calculateProfit({...scored,market:{...m,...patch}}).ok)
  }
});
t("快照排除空值、空字符串与非数值，保留真实零销量",()=>{
  const date="2026-12-27";
  const rows=[null,undefined,"",false,[],NaN,"坏值",Infinity].map(sales=>({date,sales,price:null,rating:""}));
  const empty=c.aggregateSnapshots(rows,1,when)[0];
  assert.strictEqual(empty.price,null);
  assert.strictEqual(empty.sales,null);
  assert.strictEqual(empty.rating,null);
  rows.push({date,sales:0,rating:5},{date,sales:"20",price:12});
  const valid=c.aggregateSnapshots(rows,1,when)[0];
  assert.strictEqual(valid.sales,10);
  assert.strictEqual(valid.rating,5);
  assert.strictEqual(valid.price,12)
});
t("任一期缺销量或上期为零时环比为空，当期真实零可为负100%",()=>{
  const previous=[{sales:20}],zero=[{sales:0}];
  for(const missing of [[],[{sales:null}],[{},null,{sales:"N/A"}]]){
    assert.strictEqual(c.compareSnapshots(missing,previous).current,null);
    assert.strictEqual(c.compareSnapshots(missing,previous).delta,null);
    assert.strictEqual(c.compareSnapshots(previous,missing).delta,null)
  }
  assert.strictEqual(c.compareSnapshots(previous,zero).delta,null);
  assert.strictEqual(c.compareSnapshots(zero,previous).delta,-100);
  assert.strictEqual(c.compareSnapshots([{sales:30}],previous).delta,50)
});
t("均价按币种合并多个市场，排除缺价与未知币种",()=>{
  const products=[{marketId:"us",price:10},{marketId:"other",price:20},{marketId:"jp",price:1400},
    {marketId:"us",price:null},{marketId:"us",price:""},{marketId:"unknown",price:50},{marketId:"jp",price:"缺失"}];
  const result=c.priceMeans(products,[{id:"us",currency:"USD"},{id:"other",currency:"usd"},{id:"jp",currency:"JPY"}]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(result)),[{currency:"USD",average:15,count:2},{currency:"JPY",average:1400,count:1}]);
  assert.strictEqual(c.priceMeans(products,[]).length,0)
});
t("首日近 7 天趋势绘制一个有效圆点，空图保留空态入口",()=>{
  const s=c.defaultState();
  c.ensureTodaySnapshot(s,"demo",when);
  const points=c.aggregateSnapshots(s.sources.demo.snapshots,7,when);
  const svg=c.line(points);
  assert.strictEqual((svg.match(/<circle /g)||[]).length,1);
  assert(svg.includes("2026-12-27"));
  assert.strictEqual(c.line(c.aggregateSnapshots([],7,when)),"")
});
t("缺日断线，零值与孤立数据点均可见",()=>{
  const svg=c.line([{sales:0},{sales:null},{sales:20},{sales:30}]);
  assert.strictEqual((svg.match(/<circle /g)||[]).length,3);
  assert.strictEqual((svg.match(/ L /g)||[]).length,1)
});
t("权重小数精确合计，既不误拒 100 也不放过微量超额",()=>{
  const good=c.computeWeightedScore(dims,{demand:"33.3",competition:"33.4",logistics:"33.3"});
  assert(good.ok);
  assert.strictEqual(good.score,33.3);
  assert.strictEqual(c.parseWeights({demand:10.1,competition:89.9,logistics:1e-15}),null);
  assert.strictEqual(c.parseWeights({demand:"99.9999999",competition:"1e-7",logistics:0}).logistics,0)
});
t("旧存储包含越界权重时仍保留商品并回到有效默认值",()=>{
  const s=c.defaultState();
  s.settings.weights={demand:150,competition:-50,logistics:0};
  s.sources.demo.products[0].name="自有商品";
  const restored=c.openSession({localStorage:storageFor(s)},when).state;
  assert.strictEqual(restored.sources.demo.products[0].name,"自有商品");
  assert.strictEqual(restored.settings.weights.demand,40);
  assert(c.computeWeightedScore(dims,restored.settings.weights).ok)
});
t("恢复前保存的 JSON 可以重新导入并取回原始商品",()=>{
  const current=c.defaultState(),next=c.defaultState(),store=storageFor(current);
  current.sources.demo.products[0].name="备份商品";
  next.sources.demo.products.length=0;
  const first=c.restoreState(JSON.stringify(next),current,store,when);
  assert(first.ok,first.message);
  assert.strictEqual(first.state.sources.demo.products.length,0);
  const second=c.restoreState(store.getItem(key+"-before-restore"),first.state,store,when);
  assert(second.ok,second.message);
  assert.strictEqual(second.state.sources.demo.products[0].name,"备份商品")
});
// ===================== Plus 复审 P1 / P2 回归测试 =====================
function ruleCompleteProduct(){return{price:100,purchasePrice:1,weightKg:.5,sales30:1000,rating:4.7,competitorCount:5,riskLevel:"low",demandScore:88}}
t("P1-1 反向汇率市场表单回填与编辑保存往返后方向及利润不变",()=>{
  const s=c.defaultState(),old={...m,name:"反向市场",id:"rev",currency:"USD",exchangeRate:7.2,exchangeDirection:"LOCAL_TO_CNY",rateText:"1 USD = 7.2 CNY"};
  s.markets.push(old);
  const html=c.marketForm(old);
  assert(/<option value="LOCAL_TO_CNY" selected>/.test(html),html);
  assert(!/<option value="CNY_TO_LOCAL" selected>/.test(html));
  const before=c.calculateProfit({price:100,purchasePrice:50,weightKg:1,market:old});
  const r=c.saveMarketFormValues({...old},s,old);
  assert(r.ok,r.message);
  assert.strictEqual(s.markets.find(x=>x.id==="rev").exchangeDirection,"LOCAL_TO_CNY");
  const after=c.calculateProfit({price:100,purchasePrice:50,weightKg:1,market:s.markets.find(x=>x.id==="rev")});
  assert.strictEqual(after.netProfit,before.netProfit);
  assert(/<option value="CNY_TO_LOCAL" selected>/.test(c.marketForm({})),"缺省方向应为 CNY_TO_LOCAL");
});
t("P1-2 normMarket 拒绝空汇率空费率且不转 0 不回退预设",()=>{
  const base={...m,name:"测试市场",commissionRate:.1};
  for(const patch of [{exchangeRate:""},{exchangeRate:"   "},{exchangeRate:null},{exchangeRate:undefined},
      {commissionRate:""},{commissionRate:" "},{commissionRate:null},{commissionRate:undefined},
      {baseShipping:null},{perKgFee:""},{priceMin:""},{priceMax:null}]){
    assert.strictEqual(c.normMarket({...base,...patch}),null,JSON.stringify(patch));
  }
  assert.strictEqual(c.normMarket({...base,commissionRate:0}).commissionRate,0,"合法零佣金必须保留");
  assert.strictEqual(c.normMarket({...base,exchangeRate:9.876}).exchangeRate,9.876);
  const v=c.validateMarketValues({...base,commissionRate:""});
  assert(!v.ok&&v.field==="mf",JSON.stringify(v));
});
t("P1-2 市场保存纯入口遇空值原子拒绝且旧状态不变",()=>{
  const s=c.defaultState(),old=s.markets[0],before=JSON.stringify(s);
  for(const patch of [{commissionRate:null},{exchangeRate:""},{commissionRate:""},{baseShipping:null}]){
    const r=c.saveMarketFormValues({...old,...patch},s,old);
    assert(!r.ok&&r.field&&r.message,JSON.stringify(r));
    assert.strictEqual(JSON.stringify(s),before);
  }
});
t("P1-3 normProduct 缺失风险保留 null 且表单提供待补选项",()=>{
  const p=c.normProduct({id:"x",name:"缺风险商品"},"demo",0);
  assert.strictEqual(p.riskLevel,null);
  const form=c.productForm(p,{markets:c.DEFAULT_MARKETS});
  assert(/<option value="" selected>待补（未选择）<\/option>/.test(form),form);
  const high=c.productForm({...p,riskLevel:"high"},{markets:c.DEFAULT_MARKETS});
  assert(/<option value="high" selected>高<\/option>/.test(high));
});
t("P1-3 缺风险或需求时规则返回数据不足与待补清单，齐全后正常评级且导出同步",()=>{
  const full=c.computeRuleScore(ruleCompleteProduct(),m,c.calculateProfit({price:100,purchasePrice:1,weightKg:.5,market:m}));
  assert(full.ok&&!full.insufficient&&full.grade==="强烈推荐",JSON.stringify(full));
  const missRisk={...ruleCompleteProduct(),riskLevel:null},rr=c.computeRuleScore(missRisk,m,c.calculateProfit({price:100,purchasePrice:1,weightKg:.5,market:m}));
  assert(rr.insufficient&&rr.grade===c.INSUFFICIENT_GRADE);
  assert(!["直接放弃","谨慎考虑","可以测款","强烈推荐"].includes(rr.grade));
  assert(rr.pendingItems.includes("风险扣减"));
  const riskItem=rr.items.find(i=>i.label==="风险扣减");
  assert(riskItem.status==="pending"&&riskItem.score===null);
  const missDemand=c.computeRuleScore({...ruleCompleteProduct(),demandScore:null},m,c.calculateProfit({price:100,purchasePrice:1,weightKg:.5,market:m}));
  assert(missDemand.insufficient&&missDemand.pendingItems.includes("需求热度"));
  const prod={id:"P-INS",name:"待补商品",marketId:"t",price:100,purchasePrice:1,weightKg:.5,sales30:1000,rating:4.7,competitorCount:5,riskLevel:null,demandScore:88};
  const q=c.buildReportRows([prod],[],[m],"演示数据",c.DEFAULT_MARKETS),gi=name=>q.headers.indexOf(name);
  assert.strictEqual(q.rows[1][gi("规则档位")],c.INSUFFICIENT_GRADE);
  assert(q.rows[1][gi("评分明细")].includes("待补")&&!q.rows[1][gi("评分明细")].includes("null/"));
  const rep=c.buildHtmlReport({products:[prod],markets:[m],source:"演示数据"});
  assert(rep.includes(c.INSUFFICIENT_GRADE)&&rep.includes("待补"));
  const sel=c.buildSelectionReport({products:[prod],markets:[m],source:"演示数据"});
  assert(sel.html.includes(c.INSUFFICIENT_GRADE)&&sel.html.includes("待补：风险扣减"));
});
t("P1-3 风险为 null 的完整 v3 备份可通过恢复与迁移校验",()=>{
  const current=c.defaultState(),next=c.defaultState(),store=storageFor(current);
  next.sources.demo.products[0].riskLevel=null;next.sources.demo.products[0].status="draft";
  const r=c.restoreState(JSON.stringify(next),current,store,when);
  assert(r.ok,r.message);
  assert.strictEqual(r.state.sources.demo.products[0].riskLevel,null);
  assert.strictEqual(c.migrateState(r.state).sources.demo.products[0].riskLevel,null);
});
t("P1-4 被商品引用的市场 ID 表单禁用且逻辑拒绝改名，未引用市场可改",()=>{
  const s=c.defaultState(),us=s.markets.find(x=>x.id==="us"),au=s.markets.find(x=>x.id==="au");
  s.markets.push({...m,id:"free",name:"自由市场"});
  assert(c.isMarketReferenced(s,"us"));
  assert(/<input id="mi"[^>]*disabled/.test(c.marketForm(us,{idLocked:c.isMarketReferenced(s,"us")})));
  const r=c.saveMarketFormValues({...us,id:"us-renamed"},s,us);
  assert(!r.ok&&r.field==="mi"&&r.message.includes("ID 已被引用不可改"),JSON.stringify(r));
  assert(s.markets.some(x=>x.id==="us")&&!s.markets.some(x=>x.id==="us-renamed"));
  assert(c.saveMarketFormValues({...s.markets.find(x=>x.id==="free"),id:"free2",commissionRate:.1},s,s.markets.find(x=>x.id==="free")).ok);
  assert(au&&c.saveMarketFormValues({...au,commissionRate:.11},s,au).ok);
});
t("P1-4 被快照或竞品引用的商品 ID 禁止改名并禁用输入框",()=>{
  const s=c.defaultState(),src=s.sources.demo,p1=src.products[0],p2=src.products[1];
  src.snapshots.push({date:"2026-12-27",productId:p1.id,price:p1.price,sales:1,rating:5,source:"demo"});
  src.competitors.push({...comp,productId:p2.id});
  assert(c.isProductReferenced(s,p1.id)&&c.isProductReferenced(s,p2.id));
  assert(/<input id="pi"[^>]*disabled/.test(c.productForm(p1,{markets:s.markets,idLocked:true})));
  for(const prod of [p1,p2]){
    const r=c.saveProductFormValues({...prod,id:prod.id+"-NEW"},s,prod,"demo");
    assert(!r.ok&&r.field==="pi"&&r.message.includes("ID 已被引用不可改"),JSON.stringify(r));
  }
  src.snapshots.length=0;src.competitors.length=0;
  assert(c.saveProductFormValues({...p1,id:"P1-RENAMED"},s,p1,"demo").ok);
  assert(src.products.some(x=>x.id==="P1-RENAMED"));
});
t("P1-5 compKey JSON 编码消除竖线碰撞，旧 localStorage 迁移精确去重不丢碰撞对",()=>{
  const a={market:"a|b",productId:"c",captureTime:"2026-12-27",title:"第一条"},
    b={market:"a",productId:"b|c",captureTime:"2026-12-27",title:"第二条"};
  assert.strictEqual(c.legacyCompKey(a),c.legacyCompKey(b));
  assert.notStrictEqual(c.compKey(a),c.compKey(b));
  let list=c.mergeCompetitors([a,b],[{...a,title:"更新第一条"}]);
  assert.strictEqual(list.length,2);
  assert(list.some(x=>x.title==="更新第一条")&&list.some(x=>x.title==="第二条"));
  const raw=JSON.stringify({schemaVersion:3,markets:c.DEFAULT_MARKETS,sources:{demo:{products:[],competitors:[a,b,{...a,title:"重复a"}],snapshots:[]},imported:{products:[],competitors:[],snapshots:[]}}});
  const st={getItem:k=>k==="commerceos-demo-state-v3"?raw:null,setItem(){}};
  const loaded=c.loadStateFromStorage(st,"commerceos-demo-state-v3",when);
  assert.strictEqual(loaded.sources.demo.competitors.length,2);
  assert(c.compKey(a)!==c.legacyCompKey(a));
});
t("P1-6 CSV 未闭合引号报起始行号、拒绝异常段并明确提示跳过范围",()=>{
  const h="market,store,productId,title,price,sales,rating,ratingCount,weightKg,source,captureTime,notes";
  const ok="us,s,OK1,正常,9,2,4.5,10,.5,manual,2026-12-27,ok";
  const text=[h,ok,'us,s,BAD,"未闭合备注,1,2',ok.replace("OK1","TAIL")].join("\n");
  const parsed=c.parseCsv(text);
  assert.strictEqual(parsed.rows.length,2,"只保留表头与首条完整行");
  assert.strictEqual(parsed.errors.length,1);
  assert(parsed.errors[0].includes("第 3 行")&&parsed.errors[0].includes("引号未闭合"),parsed.errors[0]);
  const r=c.parseCompetitorImport(text,"csv");
  assert.strictEqual(r.rows.length,1);
  assert.strictEqual(r.rows[0].productId,"OK1");
  assert(r.errors.some(e=>e.includes("第 3 行")));
});
t("P1-6 CSV 列数不匹配逐行报错，后续字段错误行号仍对应物理行",()=>{
  const h="market,store,productId,title,price,sales,rating,ratingCount,weightKg,source,captureTime,notes";
  const ok="us,s,GOOD,正常,9,2,4.5,10,.5,manual,2026-12-27,ok";
  const text=[h,"us,s,SHORT,缺列",ok,"us,s,LONG,多列,9,2,4.5,10,.5,manual,2026-12-27,ok,EXTRA",
    "us,s,BADR,评分错,9,2,6,10,.5,manual,2026-12-27,ok",""].join("\n");
  const p=c.parseCsv(text);
  assert.strictEqual(p.rows.length,3,"表头 + 列数正确的两行（其中一行字段值评分非法交由导入校验拒绝）");
  assert.deepStrictEqual(Array.from(p.lineNumbers),[1,3,5]);
  assert(p.errors.some(e=>e.includes("第 2 行")&&e.includes("列数不匹配")),JSON.stringify(p.errors));
  assert(p.errors.some(e=>e.includes("第 4 行")&&e.includes("列数不匹配")));
  const imp=c.parseCompetitorImport(text,"csv");
  assert.strictEqual(imp.rows.length,1);
  assert(imp.errors.some(e=>e.includes("第 5 行无效")),JSON.stringify(imp.errors));
  const st=c.defaultState(),res=c.importCompetitors(st,text,"csv");
  assert.strictEqual(st.sources.imported.competitors.length,1);
  assert.strictEqual(res.errors.length,3);
});
t("P1-7 renderOverview 数据模型在零商品时独立展示竞品与市场统计",()=>{
  const bucket={products:[],snapshots:[],competitors:[{market:"us"},{market:"us"},{market:"jp"}]};
  const v=c.overviewView(bucket,c.DEFAULT_MARKETS,{demand:40,competition:30,logistics:30},when,7);
  assert.strictEqual(v.productCount,0);
  assert.strictEqual(v.competitorCount,3);
  assert(/竞品记录<\/span><div class="value">3<\/div>/.test(v.metrics),v.metrics);
  assert(v.metrics.includes("市场数")&&v.summary.includes("竞品统计：共 <b>3</b> 条记录"));
  assert(v.summary.includes("us：2 条")&&v.summary.includes("jp：1 条"));
  assert(v.summary.includes("暂无商品数据")&&v.metrics.includes("暂无商品，不出利润统计"));
});
t("P2-8 computeWeightedScore 统一舍入后再分级且显示导出一致",()=>{
  const w={demand:100,competition:0,logistics:0};
  for(const [raw,score,grade] of [[84.996,85,"S"],[69.96,70,"A"],[54.96,55,"B"]]){
    const r=c.computeWeightedScore({demand:raw,competition:0,logistics:0},w);
    assert(r.ok&&r.score===score&&r.grade===grade,JSON.stringify(r));
  }
  const prod={id:"ROUND",name:"舍入",marketId:"t",price:100,purchasePrice:10,weightKg:.5,demandScore:84.996,competitorCount:0,riskLevel:"low",sales30:2000,rating:5};
  const q=c.buildReportRows([prod],[],[m],"演示数据",w);
  assert.strictEqual(q.rows[1][q.headers.indexOf("加权分")],85);
  assert.strictEqual(q.rows[1][q.headers.indexOf("加权等级")],"S");
  assert(c.buildHtmlReport({products:[prod],markets:[m],source:"演示数据",weights:w}).includes("<td>85</td><td>S</td>"));
});
t("P2-9 保本价与目标反推价向上取整到分且不低于实际门槛",()=>{
  const mk={id:"cny",currency:"CNY",exchangeRate:1,exchangeDirection:"CNY_TO_LOCAL",commissionRate:.1,baseShipping:0,perKgFee:0};
  const r=c.calculateProfit({price:10,purchasePrice:1,weightKg:0,market:mk});
  assert(r.ok&&r.breakEvenPrice===1.12,JSON.stringify(r));
  const below=c.calculateProfit({price:1.11,purchasePrice:1,weightKg:0,market:mk});
  assert(below.ok&&below.negativeGrossMargin&&below.netMargin<0,"低于保本价一分时，未舍入的净利率应为负");
  for(const tVal of [20,30,40]){
    const tp=r.targets[tVal];
    assert(Number.isFinite(tp),"可达目标必须给出价格："+tVal);
    const margin=(tp*(1-mk.commissionRate)-r.K)/tp;
    assert(margin>=tVal/100-1e-9,"目标净利率未达标: "+tVal+" "+tp);
    const prior=c.calculateProfit({price:(Math.round(tp*100)-1)/100,purchasePrice:1,weightKg:0,market:mk});
    assert(prior.ok&&prior.netMargin<tVal/100,"少一分不应达到目标净利率："+tVal);
  }
  assert(r.breakEvenPrice*(1-mk.commissionRate)-r.K>=-1e-9);
});
t("P2-10 dateOnly 与竞品导入严格拒绝 2026-02-30 并报告行号",()=>{
  for(const bad of ["2026-02-30","2026-02-29","2026-13-01","2026-00-10","2026-1-1","2026/02/03",""])assert.strictEqual(c.dateOnly(bad),"",bad);
  assert.strictEqual(c.dateOnly("2024-02-29"),"2024-02-29");
  assert.strictEqual(c.dateOnly("2028-02-29"),"2028-02-29");
  assert.strictEqual(c.normMarket({...m,effectiveDate:"2026-02-30"}),null);
  const h="market,store,productId,title,price,sales,rating,ratingCount,weightKg,source,captureTime,notes";
  const r=c.parseCompetitorImport([h,"us,s,BADDATE,坏日期,9,2,4.5,1,.5,manual,2026-02-30,","us,s,GOOD2,好日期,9,2,4.5,1,.5,manual,2024-02-29,"].join("\n"),"csv");
  assert.strictEqual(r.rows.length,1);
  assert.strictEqual(r.rows[0].productId,"GOOD2");
  assert(r.errors.some(e=>e.includes("第 2 行")&&e.includes("采集时间")),JSON.stringify(r.errors));
});
t("P2-11 csvSafeCell 数值原样输出且字符串剥离前导空白控制符后防公式",()=>{
  assert.strictEqual(c.csvSafeCell(-20),"-20");
  assert.strictEqual(c.csvSafeCell(-0.125),"-0.125");
  assert.strictEqual(c.csvSafeCell(0),"0");
  for(const attack of ["=SUM(A1)","  =1+1","\t=SUM(1)","\n+1+1","\r-2+3"," @cmd","+cmd","-2+3"]){
    const cell=c.csvSafeCell(attack);
    assert(cell.startsWith('"\'')&&cell.endsWith('"'),attack+" -> "+cell);
  }
  assert.strictEqual(c.csvSafeCell("普通文本"),'"普通文本"');
  assert.strictEqual(c.csvSafeCell(NaN),'"NaN"');
});
t("P2-12 radar 逐项展示真实分、缺失项单独待补且不全时不绘制多边形",()=>{
  const r=c.radar({demand:80,competition:null,logistics:55});
  assert.strictEqual(r.svg,"");
  assert(!r.table.includes("polygon"));
  assert(r.table.includes("<td>需求</td><td>80</td>")&&r.table.includes("<td>物流</td><td>55</td>"));
  assert.strictEqual((r.table.match(/待补/g)||[]).length,1,r.table);
  assert(r.message.includes("竞争"));
  const full=c.radar({demand:80,competition:60,logistics:55});
  assert(full.svg.includes("<polygon")&&full.table.includes("<td>60</td>"));
});
// ===================== Plus r3 二次复审 4 项回归测试 =====================
t("r3-P2-9 去掉固定容差：成本 1.000000000001 费率 0 保本价严格不低于真实成本",()=>{
  const mk={id:"cny",currency:"CNY",exchangeRate:1,exchangeDirection:"CNY_TO_LOCAL",commissionRate:0,baseShipping:0,perKgFee:0};
  const r=c.calculateProfit({price:10,purchasePrice:1.000000000001,weightKg:0,market:mk});
  assert(r.ok&&r.breakEvenPrice>=1.000000000001,JSON.stringify(r));
  assert.strictEqual(r.breakEvenPrice,1.01);
  assert(r.breakEvenPrice*1-1.000000000001>=0,"保本价实际净利润必须非负");
  // 带佣金时的脏浮点门槛同样由真实净利不等式兜底验证
  const feeCase=c.calculateProfit({price:10,purchasePrice:1.000000000001,weightKg:0,market:{...mk,commissionRate:.1}});
  assert(feeCase.breakEvenPrice*(1-.1)-1.000000000001>=0,feeCase.breakEvenPrice);
});
t("r3-P2-9 精确整分门槛与 K60 目标价不被多抬一分钱",()=>{
  const r=c.calculateProfit({price:100,purchasePrice:50,weightKg:2,market:m});
  assert.strictEqual(r.targets[20],85.72);
  const exact=c.calculateProfit({price:100,purchasePrice:50,weightKg:0,market:{...m,baseShipping:0,commissionRate:.6}});
  assert.strictEqual(exact.breakEvenPrice,150);
  assert.strictEqual(exact.targets[20],300);
  assert.strictEqual(exact.targets[30],600);
  assert.strictEqual(c.ceilCentToMeet(2.3,price=>price>=2.3),2.3,"已满足条件的整分候选直接保留");
});
t("r3-P2-10 dateOnly 对带 T 或空格时间后缀也先校验日期部分不滚动",()=>{
  for(const bad of ["2026-02-30T00:00:00Z","2026-02-30 12:00:00","2026-13-01T08:00:00Z","2024-02-30T23:59:59Z"])
    assert.strictEqual(c.dateOnly(bad),"",bad);
  assert.strictEqual(c.dateOnly("2026-02-28T12:00:00Z"),"2026-02-28");
  assert.strictEqual(c.dateOnly("2024-02-29 12:00:00"),"2024-02-29");
  const s=c.defaultState(),bad=JSON.parse(JSON.stringify(s));bad.lastUpdated="2026-02-30T00:00:00Z";
  const st=storageFor(s);
  assert.strictEqual(c.restoreState(JSON.stringify(bad),s,st,when).ok,false);
  assert.strictEqual(st.writes.length,0);
});
t("r3-P2-10 合法 ISO 时间戳与备份 lastUpdated 正常解析并可恢复",()=>{
  assert.strictEqual(c.dateOnly("2026-12-27T23:30:00Z"),"2026-12-27");
  assert.strictEqual(c.dateOnly("2026-12-27T23:30:00+08:00"),"2026-12-27");
  assert.strictEqual(c.dateOnly("2026-12-27T"),"");
  const s=c.defaultState(),st=storageFor(s),r=c.restoreState(JSON.stringify(s),s,st,when);
  assert(r.ok,r.message);
  assert.strictEqual(c.dateOnly(r.state.lastUpdated),"2026-12-27");
});
t("新增P1 汇率 1e-7 的市场经恢复→再次迁移数量与汇率完整保留",()=>{
  const s=c.defaultState(),beforeCount=s.markets.length;
  s.markets[0].exchangeRate=1e-7;s.markets[0].exchangeDirection="CNY_TO_LOCAL";
  assert(c.normMarket(s.markets[0])!==null&&c.normMarket(s.markets[0]).exchangeRate===1e-7);
  const st=storageFor(s),r=c.restoreState(JSON.stringify(s),s,st,when);
  assert(r.ok,r.message);
  assert.strictEqual(r.state.markets.length,beforeCount);
  const again=c.migrateState(JSON.parse(st.getItem(key)));
  assert.strictEqual(again.markets.length,beforeCount);
  assert.strictEqual(again.markets[0].exchangeRate,1e-7);
  assert(!again.marketIssues);
});
t("新增P1 非法市场在恢复与迁移中显式报告名称和原因，绝不静默消失",()=>{
  const base=c.defaultState(),badName="异常小汇率市场";
  const input=JSON.parse(JSON.stringify(base));
  input.markets.push({...input.markets[1],id:"bad-m",name:badName,exchangeRate:0});
  const withReport=c.migrateStateWithReport(input);
  assert.strictEqual(withReport.state.markets.length,base.markets.length,"合法市场一个不少全部保留");
  assert.strictEqual(withReport.droppedMarkets.length,1);
  assert.strictEqual(withReport.droppedMarkets[0].name,badName);
  assert(withReport.droppedMarkets[0].reason&&withReport.droppedMarkets[0].reason.includes("汇率"));
  const migrated=c.migrateState(input);
  assert(Array.isArray(migrated.marketIssues)&&migrated.marketIssues[0].name===badName);
  assert(!Object.prototype.hasOwnProperty.call(JSON.parse(JSON.stringify(migrated)),"marketIssues"),"非枚举提示字段不污染备份 schema");
  const st=storageFor(base),r=c.restoreState(JSON.stringify(input),base,st,when);
  assert.strictEqual(r.ok,false);
  assert(r.message.includes(badName)&&r.message.includes("汇率"),r.message);
  assert.strictEqual(st.writes.length,0,"非法备份拒绝时不写存储");
});
t("新增P1 穿透评论与手选类目按商品隔离且忽略遗留未分作用域字段",()=>{
  const tools={penetrate:{reviewText:"旧全局泄漏：质量差",category:"pet"}},A={id:"A",name:"甲商品"},B={id:"B",name:"乙商品"},ps=[A,B];
  let ctx=c.switchPenetrateContext(tools,"demo",ps,"A");
  assert.strictEqual(ctx.reviewText,"");assert.strictEqual(ctx.category,"");
  c.setPenetrateInput(tools,"demo","A",{reviewText:"包装破损，物流慢",category:"beauty"});
  ctx=c.switchPenetrateContext(tools,"demo",ps,"B");
  assert.strictEqual(ctx.productId,"B");
  assert.strictEqual(ctx.reviewText,"");assert.strictEqual(ctx.category,"","切到 B 不得沿用 A 的评论或类目");
  c.setPenetrateInput(tools,"demo","B",{reviewText:"尺寸偏小",category:"pet"});
  ctx=c.switchPenetrateContext(tools,"demo",ps,"A");
  assert(ctx.reviewText==="包装破损，物流慢"&&ctx.category==="beauty","切回 A 恢复 A 自己的输入");
  assert.strictEqual(c.getPenetrateInput(tools,"demo","B").reviewText,"尺寸偏小");
});
t("新增P1 穿透切源隔离且选品报告只取当前来源当前商品输入",()=>{
  const tools={penetrate:{reviewText:"全局残留：包装破损",category:"beauty"}};
  const pA={id:"SAME-1",name:"普通收纳袋",marketId:"us",price:100,purchasePrice:30,weightKg:.5,sales30:200,rating:4.6,competitorCount:10,demandScore:80,riskLevel:"low"},
    pB={id:"SAME-1",name:"普通桌面垫",marketId:"us",price:80,purchasePrice:25,weightKg:.4,sales30:150,rating:4.5,competitorCount:8,demandScore:70,riskLevel:"low"};
  c.setPenetrateInput(tools,"demo","SAME-1",{reviewText:"包装破损，物流慢",category:"beauty"});
  let ctx=c.switchPenetrateContext(tools,"imported",[pB],"SAME-1");
  assert.strictEqual(ctx.reviewText,"");assert.strictEqual(ctx.category,"");
  const reportB=c.buildScopedSelectionReport({products:[pB],productId:ctx.productId,source:"已导入",generatedAt:"2026-12-28T00:00:00.000Z",markets:c.DEFAULT_MARKETS,weights:{demand:40,competition:30,logistics:30},competitors:[],tools:tools,sourceId:"imported"});
  assert(reportB.html.includes("已导入")&&!reportB.html.includes("物流包装")&&!reportB.html.includes("美妆个护"));
  assert(!reportB.csv.includes("美妆个护")&&!reportB.csv.includes("物流包装"),reportB.csv.slice(0,600));
  ctx=c.switchPenetrateContext(tools,"demo",[pA],"SAME-1");
  assert.strictEqual(ctx.reviewText,"包装破损，物流慢");
  const reportA=c.buildScopedSelectionReport({products:[pA],productId:ctx.productId,source:"演示数据",generatedAt:"2026-12-28T00:00:00.000Z",markets:c.DEFAULT_MARKETS,weights:{demand:40,competition:30,logistics:30},competitors:[],tools:tools,sourceId:"demo"});
  assert(reportA.html.includes("物流包装")&&reportA.html.includes("美妆个护")&&reportA.csv.includes("美妆个护"));
});
// ===================== Plus r4 最终收敛 2 项回归测试 =====================
t("r4-P1-1 佣金 0.7999999999999999 的 20% 目标返回不可计算且不出现天文数字",()=>{
  const mkBad={...m,commissionRate:0.7999999999999999};
  const r=c.calculateProfit({price:100,purchasePrice:1,weightKg:0,market:mkBad});
  assert(r.ok&&r.targets[20]===null,JSON.stringify(r));
  assert(!JSON.stringify(r).includes("9007199254740992"));
  assert(r.targetCodes[20]==="overflow"&&r.targetReasons[20].includes("超出可计算范围"));
  const prod={id:"EXT1",name:"极端佣金",marketId:"t",price:100,purchasePrice:1,weightKg:0,demandScore:80,competitorCount:5,riskLevel:"low",sales30:100,rating:4.5};
  const q=c.buildReportRows([prod],[],[mkBad],"演示数据",{demand:40,competition:30,logistics:30});
  assert.strictEqual(q.rows[1][q.headers.indexOf("目标价20%")],"超出可计算范围");
  const html=c.buildHtmlReport({products:[prod],markets:[mkBad],source:"演示数据"});
  assert(html.includes("超出可计算范围")&&!html.includes("9007199254740992"));
  const exactZero=c.computeFloorPrice(100,0,0.8,0.2);
  assert(!exactZero.ok&&exactZero.price===null&&exactZero.code==="unreachable"&&exactZero.reason.includes("无法保本"),JSON.stringify(exactZero));
  assert.strictEqual(c.ceilCentToMeet(10,()=>false),null,"循环后谓词仍为 false 必须返回不可计算 null");
});
t("r4-P1-1 K=1e307 保本价为 null 非 Infinity，费率 0.6 + 佣金 0.5 明确无法保本",()=>{
  const mk0={...m,commissionRate:0,baseShipping:1e307,perKgFee:0};
  const r=c.calculateProfit({price:100,purchasePrice:0,weightKg:0,market:mk0});
  assert(r.ok&&r.breakEvenPrice===null&&!Number.isFinite(r.breakEvenPrice),JSON.stringify(r));
  assert(r.breakEvenCode==="overflow"&&r.breakEvenReason.includes("超出可计算范围"));
  const prod={id:"EXT2",name:"巨额成本",marketId:"t",price:100,purchasePrice:0,weightKg:0,demandScore:80,competitorCount:5,riskLevel:"low",sales30:100,rating:4.5};
  const csv=c.toCsv(c.buildReportRows([prod],[],[mk0],"演示数据",{demand:40,competition:30,logistics:30}).rows);
  assert(!csv.includes("Infinity")&&csv.includes("超出可计算范围"),csv.slice(0,500));
  const sumOver=c.computeFloorPrice(100,0.6,0.5,0);
  assert(!sumOver.ok&&sumOver.price===null&&sumOver.code==="unreachable"&&sumOver.reason.includes("无法保本"));
});
t("r4-P1-1 正常保本价与目标价数值保持完全不变",()=>{
  const profitAt=price=>c.calculateProfit({price,purchasePrice:50,weightKg:2,market:m});
  const target=profitAt(100).targets[20];
  assert.strictEqual(target,85.72);
  const mk0={...m,exchangeRate:1,commissionRate:0,baseShipping:0,perKgFee:0};
  assert.strictEqual(c.calculateProfit({price:10,purchasePrice:1.000000000001,weightKg:0,market:mk0}).breakEvenPrice,1.01);
  assert(profitAt(85.71).netMargin<.2,"85.71 仍不能达到 20% 净利率");
  assert(profitAt(target).netMargin>=.2,"反推价必须达到 20% 净利率");
});
t("r4-P1-2 旧版未分域评论类目迁移到首商品作用域并备份，自动保存往返不丢失",()=>{
  const legacyText="旧版评论全文：包装破损质量差，原样保留",legacyCat="pet";
  const legacyStore={penetrate:{productId:null,reviewText:legacyText,category:legacyCat}},ctx={sourceId:"demo",products:[{id:"P-FIRST"}]};
  const migrated=c.migrateToolsObject(legacyStore,ctx);
  const scoped=c.getPenetrateInput(migrated,"demo","P-FIRST");
  assert.strictEqual(scoped.reviewText,legacyText);assert.strictEqual(scoped.category,legacyCat);
  assert.strictEqual(migrated.penetrate.legacyBackup.length,1);
  assert.strictEqual(migrated.penetrate.legacyBackup[0].reviewText,legacyText);
  assert.strictEqual(migrated.penetrate.legacyBackup[0].category,legacyCat);
  // 模拟初始化后 renderPenetrate 自动 saveTools 写回 localStorage，再加载并再次保存
  const autoSaved=JSON.stringify(migrated);
  const reloaded=c.migrateToolsObject(JSON.parse(autoSaved),ctx);
  const againSaved=JSON.stringify(reloaded);
  assert(againSaved.includes(legacyText)&&againSaved.includes(legacyCat),"序列化往返后旧评论与类目仍在结果中");
  assert.strictEqual(reloaded.penetrate.legacyBackup.length,1,"迁移幂等不重复追加备份");
  assert.strictEqual(c.getPenetrateInput(reloaded,"demo","P-FIRST").reviewText,legacyText);
});
t("r4-P1-2 带明确来源与商品 ID 的旧输入归入该来源商品作用域且不串入当前区",()=>{
  const legacy={penetrate:{productId:"IMP-OLD-1",sourceId:"imported",reviewText:"已导入区旧评论-尺寸偏小",category:"electronics"}};
  const migrated=c.migrateToolsObject(legacy,{sourceId:"demo",products:[{id:"DEMO-1"}]});
  const inImported=c.getPenetrateInput(migrated,"imported","IMP-OLD-1"),inDemo=c.getPenetrateInput(migrated,"demo","DEMO-1");
  assert.strictEqual(inImported.reviewText,"已导入区旧评论-尺寸偏小");
  assert.strictEqual(inImported.category,"electronics");
  assert.strictEqual(inDemo.reviewText,"");
  assert.strictEqual(migrated.penetrate.legacyBackup[0].sourceId,"imported");
});
t("r4-P1-2 无商品可归属时旧输入完整存入 unassigned 与 legacyBackup 且不被清空",()=>{
  const legacy={penetrate:{reviewText:"暂无商品时的旧评论-异味刺鼻",category:"baby"}},ctx={sourceId:"demo",products:[]};
  const m1=c.migrateToolsObject(legacy,ctx);
  assert.strictEqual(m1.penetrate.unassigned.length,1);
  assert.strictEqual(m1.penetrate.unassigned[0].reviewText,"暂无商品时的旧评论-异味刺鼻");
  assert.strictEqual(m1.penetrate.legacyBackup[0].assigned,false);
  const m2=c.migrateToolsObject(JSON.parse(JSON.stringify(m1)),ctx);
  assert.strictEqual(m2.penetrate.unassigned.length,1);
  assert.strictEqual(m2.penetrate.unassigned[0].category,"baby");
  assert(JSON.stringify(m2.penetrate).includes("暂无商品时的旧评论-异味刺鼻"));
});
t("r5-P1 表单汇率解析与校验规则一致：1e-7 小汇率可保存改名，0 和负值明确拒绝",()=>{
  assert.strictEqual(c.parseMarketRateInput("1e-7"),1e-7);
  assert.strictEqual(c.parseMarketRateInput("0.0000001"),1e-7);
  assert.strictEqual(c.parseMarketRateInput(""),null);
  assert.throws(()=>c.parseMarketRateInput("0"),(e)=>e.fieldId==="mr");
  assert.throws(()=>c.parseMarketRateInput("-0.5"),(e)=>e.fieldId==="mr");
  assert.throws(()=>c.parseMarketRateInput("abc"),(e)=>e.fieldId==="mr");
  for(const r of [1e-7,1e-10,1e-6,0.5,7.8]){
    assert.strictEqual(typeof c.parseMarketRateInput(String(r)),"number");
  }
});
t("r5-P1 恢复后的 1e-7 小汇率市场经表单保存路径只改名称也能成功且汇率不丢",()=>{
  const backup=c.defaultState(),current=c.defaultState(),storage=storageFor(current);
  backup.sources.demo.products=[];
  backup.markets=[{...backup.markets[0],id:"M-SMALL",name:"测试小汇率",currency:"USD",exchangeRate:1e-7,exchangeDirection:"CNY_TO_LOCAL",commissionRate:0.05,baseShipping:1,perKgFee:2,priceMin:1,priceMax:100}];
  const restored=c.restoreState(JSON.stringify(backup),current,storage,when);
  assert.strictEqual(restored.ok,true,restored.message);
  const session=c.openSession({localStorage:storage},when),s=session.state,base=s.markets[0];
  assert.strictEqual(session.memory,false);
  // R2-P1-01 统一市场 ID，仍以旧版大写 ID 输入，验证落盘和重新加载后的规范值。
  assert.strictEqual(JSON.parse(storage.getItem(key)).markets[0].id,"m-small");
  assert.strictEqual(base.id,"m-small");assert.strictEqual(base.exchangeRate,1e-7);
  const before=s.markets.length;
  const r=c.saveMarketFormValues({...base,name:"只改了名称",exchangeRate:c.parseMarketRateInput(String(base.exchangeRate))},s,base);
  assert.strictEqual(r.ok,true);
  assert.strictEqual(s.markets.length,before);
  assert.strictEqual(s.markets[0].exchangeRate,1e-7);
  assert.strictEqual(s.markets[0].name,"只改了名称");
});
// A-v3.2 独立复审。用内存中的页面元素和下载接收器驱动单文件的实际事件处理函数。
function reviewPage(state=c.defaultState(),savedTools,storageOverride,browser={}){
  const elements=new Map(),downloads=[],storage=storageOverride||storageFor(state);
  if(savedTools)storage.setItem(key+"-tools",JSON.stringify(savedTools));
  function element(selector){
    if(!elements.has(selector))elements.set(selector,{
      value:"",innerHTML:"",textContent:"",style:{},classList:{add(){},remove(){},toggle(){}},
      insertAdjacentHTML(where,content){this.innerHTML+=content},addEventListener(){},querySelectorAll(){return[]}
    });
    return elements.get(selector)
  }
  const document={head:element("head"),body:element("body"),querySelector:element,getElementById:id=>element("#"+id),
    querySelectorAll(){return[]},addEventListener(){},createElement(tag){
      assert.strictEqual(tag,"a");return{click(){downloads.push({name:this.download,text:this.href})}}
    }};
  const window={localStorage:storage,confirm:browser.confirm};
  vm.runInNewContext(script,{...browser,window,document,console,Date,clearTimeout(){},setTimeout(){},
    Blob:class{constructor(parts){this.text=parts.join("")}},URL:{createObjectURL:blob=>blob.text,revokeObjectURL(){}}});
  return{element,downloads,storage}
}
t("A-P1-01 点击计费只用 CVR，CTR 仅影响曝光转化",()=>{
  const input={ctr:.02,cvr:.1,cpc:1,price:100,grossMargin:.4},r=c.estimateAds(input);
  assert.strictEqual(r.ok,true);
  assert.deepStrictEqual([r.clickPerOrder,r.adCostPerOrder,r.netPerOrder,r.actualRoas,r.actualAcos,r.breakEvenCpc,r.profitable],[10,10,30,10,10,4,true]);
  assert.strictEqual(r.funnel,.002);
  const changed=c.estimateAds({...input,ctr:.04});
  assert.strictEqual(changed.funnel,.004);
  for(const field of ["clickPerOrder","adCostPerOrder","netPerOrder","actualRoas","breakEvenCpc"])assert.strictEqual(changed[field],r[field]);
  assert.strictEqual(c.estimateAds({...input,cpc:5}).profitable,false);
  assert.strictEqual(c.estimateAds({...input,cvr:0}).ok,false);
  assert(c.REPORT_METHODS.some(x=>x.includes("CPC ÷ CVR")));
  const {element}=reviewPage();
  for(const [id,value] of [["adCvr","10"],["adCpc","1"]]){const field=element("#"+id);field.value=value;field.oninput()}
  assert.match(element("#adResult").innerHTML,/CPC ÷ CVR.*10 次点击/);
  assert.match(element("#adResult").innerHTML,/客单价 × 毛利率 × CVR/);
  assert.doesNotMatch(html,/CPC ÷（CTR × CVR）|毛利率 × CTR × CVR/);
});
t("A-P1-02 搜索 B 时选品 HTML 和 CSV 仍导出 A",()=>{
  const s=c.defaultState(),base=s.sources.demo.products[0];
  s.sources.demo.products=[{...base,id:"B",name:"乙商品"},{...base,id:"A",name:"甲商品"}];
  const {element,downloads}=reviewPage(s);
  element("#pnProduct").value="A";element("#pnProduct").onchange();
  element("#reportSearch").value="B";element("#reportSearch").oninput();
  assert.match(element("#reportPreview").innerHTML,/乙商品/);
  assert.doesNotMatch(element("#reportPreview").innerHTML,/甲商品/);
  element("#exportSelectionHtml").onclick();element("#exportSelectionCsv").onclick();
  assert.deepStrictEqual(downloads.map(x=>x.name.split(".").pop()),["html","csv"]);
  for(const file of downloads){assert.match(file.text,/甲商品/);assert.doesNotMatch(file.text,/乙商品/)}
  element("#exportCsv").onclick();assert.match(downloads[2].text,/乙商品/);assert.doesNotMatch(downloads[2].text,/甲商品/);
});
t("A-P1-02 指定 A 缺失时阻止两种下载并提示重选",()=>{
  const s=c.defaultState(),base=s.sources.demo.products[0],b={...base,id:"B",name:"乙商品"};
  for(const productId of ["A",null,""])assert.strictEqual(c.buildScopedSelectionReport({products:[b],productId,sourceId:"demo",tools:{}}),null,"找不到当前商品时不得回退首条");
  s.sources.demo.products=[{...base,id:"A"},b];
  const {element,downloads}=reviewPage(s);
  element("#pnProduct").value="A";element("#pnProduct").onchange();
  element("#productBody").onclick({target:{closest:()=>({dataset:{action:"delete-product",id:"A"}})}});
  for(const button of ["#exportSelectionHtml","#exportSelectionCsv"]){
    element("#toast").textContent="";element(button).onclick();
    assert.strictEqual(downloads.length,0);assert.match(element("#toast").textContent,/重新选择/);
  }
  element("#pnProduct").value="B";element("#pnProduct").onchange();element("#exportSelectionCsv").onclick();
  assert.match(downloads[0].text,/乙商品/);
});
function competitorHistory(){
  return Array.from({length:10},(_,i)=>({...comp,productId:"A",sales:10,price:i===9?90:1,captureTime:"2026-01-"+String(i+1).padStart(2,"0")})).reverse()
}
t("A-P1-03 单品十天仅算一个竞品，卡片和报告共用最新价格",()=>{
  const history=competitorHistory(),r=c.top10Concentration(history);
  assert.strictEqual(r.count,1);assert.strictEqual(r.ok,false);assert.strictEqual(r.share,null);
  const s=c.defaultState(),x=s.sources.demo;
  x.competitors=history.concat({...history[0],market:"jp",price:1000});
  const report=c.buildSelectionReport({products:[x.products[0]],competitors:x.competitors,generatedAt:"2026-01-12T00:00:00Z"});
  const {element}=reviewPage(s);
  for(const view of [element("#pnCards").innerHTML,report.html]){
    assert.match(view,/独立竞品 1 个/);assert.match(view,/统计日期 2026-01-10/);
    assert.match(view,/P25[^]*?90[^]*?P50[^]*?90[^]*?P75[^]*?90/);
  }
  assert.match(report.csv,/,90,90,90,/);assert.match(report.csv,/,1,"2026-01-10"/);
});
t("A-P1-03 乱序历史按市场和商品 ID 取最新销量",()=>{
  const history=competitorHistory(),latest=history[0];
  const rows=history.concat({...latest,market:"jp",sales:5},Array.from({length:9},(_,i)=>({...latest,productId:"X"+i,sales:10})));
  rows.push({...latest,market:" US ",captureTime:"2026-01-11",sales:20},{...latest,captureTime:"2026-02-30",sales:900});
  const r=c.top10Concentration(rows);
  assert.strictEqual(r.ok,true);assert.strictEqual(r.count,11);assert.strictEqual(r.total,115);assert.strictEqual(r.top10Sum,110);
  assert.strictEqual(r.share,110/115);assert.strictEqual(r.asOf,"2026-01-11");
  assert.strictEqual(c.top10Concentration(rows.concat({...latest,captureTime:"2026-01-12",sales:null})).share,null);
});
t("A-P1-04 10.001 优于 10.004，万件节省 30 元",()=>{
  const offer={supplier:"A",supplyPrice:10.004,freightPerUnit:0,moq:10000,paymentDays:0};
  const r=c.compareSuppliers([offer,{...offer,supplier:"B",supplyPrice:10.001}]);
  assert.strictEqual(r.best.supplier,"B");assert.strictEqual(r.best.landedCost,10.001);
  assert.strictEqual(r.rows[0].rank,2);assert.strictEqual(r.rows[0].diffFromBest,.003);
  assert.strictEqual(r.rows[0].firstBatch-r.best.firstBatch,30);
  assert.match(c.supplierCsv(r),/,10\.004,100040,0\.003,/);
  const tied=c.compareSuppliers([{...offer,supplyPrice:.1,freightPerUnit:.2},{...offer,supplier:"B",supplyPrice:.3,paymentDays:30}]);
  assert.strictEqual(tied.best.supplier,"A");assert.strictEqual(tied.rows[1].diffFromBest,0);
});
t("A-P1-05 价格带缺失或倒置不加分且不评级",()=>{
  const p=ruleCompleteProduct(),pr=c.calculateProfit({...p,market:m});assert(pr.ok);
  for(const patch of [{priceMin:null},{priceMax:null},{priceMin:""},{priceMax:""},{priceMin:" "},{priceMin:201},{priceMin:-1}]){
    const r=c.computeRuleScore(p,{...m,...patch},pr);
    assert.strictEqual(r.score,82);assert.strictEqual(r.grade,"数据不足，暂不评级");
    assert.deepStrictEqual(Array.from(r.pendingItems),["市场价格带"]);
    assert.strictEqual(r.items.find(x=>x.label==="市场价格带").score,null);
  }
  assert.strictEqual(c.computeRuleScore({...p,price:"100"},{...m,priceMin:"9",priceMax:"100"},pr).score,90);
});
t("A-P2-01 84.95 加权得 85 分 S 级，临界线下不进位",()=>{
  for(const [value,score,grade] of [[84.95,85,"S"],[84.94999999999999,84.9,"A"],[69.95,70,"A"],[54.95,55,"B"]]){
    const r=c.computeWeightedScore({demand:value,competition:value,logistics:value},{demand:40,competition:30,logistics:30});
    assert.strictEqual(r.score,score);assert.strictEqual(r.grade,grade);
  }
  const r=c.computeWeightedScore({demand:84.9,competition:85,logistics:85},{demand:50,competition:16.7,logistics:33.3});
  assert.strictEqual(r.score,85);assert.strictEqual(r.grade,"S");
});
t("A-P2-02 1.467 按 10% 佣金保本价恰为 1.63",()=>{
  const exact=c.computeFloorPrice(1.467,0,.1,0);
  assert.strictEqual(exact.price,1.63);assert.strictEqual(exact.den,.9);
  assert.strictEqual(c.computeFloorPrice(1.467000000001,0,.1,0).price,1.64);
  assert.strictEqual(c.computeFloorPrice(1.467,.02,.03,.05).price,1.63);
  const r=c.calculateProfit({...ruleCompleteProduct(),purchasePrice:1.467,market:{...m,exchangeRate:1}});
  assert.strictEqual(r.breakEvenPrice,1.63);
  for(const [purchasePrice,exchangeRate,exchangeDirection] of [[1.467,1,"CNY_TO_LOCAL"],[4.401,3,"LOCAL_TO_CNY"]]){
    const input={purchasePrice,weightKg:0,market:{...m,exchangeRate,exchangeDirection}};
    const check=c.calculateProfit({...input,price:exact.price});
    assert.strictEqual(check.breakEvenPrice,1.63);assert.strictEqual(check.negativeGrossMargin,false);
    assert.strictEqual(check.netMargin,0);assert.strictEqual(check.netProfit,0);
    const below=c.calculateProfit({...input,price:1.62});
    assert(below.ok&&below.negativeGrossMargin&&below.netMargin<0,"1.62 仍然亏损，1.63 才是最小保本价");
  }
  const split=c.calculateProfit({price:.3,purchasePrice:.1,weightKg:0,market:{...m,baseShipping:.2,commissionRate:0,exchangeRate:1}});
  assert.strictEqual(split.breakEvenPrice,.3);assert.strictEqual(split.negativeGrossMargin,false);
  assert.strictEqual(c.computeFloorPrice(1e-7,0,0,0).price,.01);
});
t("A-P2-03 非法时间后缀与 24 点拒绝解析和恢复",()=>{
  const s=c.defaultState(),st=storageFor(s);
  for(const bad of ["2026-01-01 12:00:00 (junk)","2026-01-01T24:00:00Z","2026-02-30T00:00:00Z","2026-01-01T10:60:00Z","2026-01-01T12:00:60Z","2026-01-01T12:00:00+24:00","2026-01-01T12:00:00+08:60"]){
    assert.strictEqual(c.dateOnly(bad),"",bad);
    assert.strictEqual(c.restoreState(JSON.stringify({...s,lastUpdated:bad}),s,st,when).ok,false,bad);
  }
  assert.strictEqual(st.writes.length,0);
  assert.strictEqual(c.dateOnly("2026-01-01 00:01:00"),"2026-01-01");
  assert.strictEqual(c.dateOnly("2026-01-01T00:01:00.123+08:00"),"2025-12-31");
  assert.strictEqual(c.dateOnly("2026-01-01T23:59:59-03:30"),"2026-01-02");
  assert(c.restoreState(JSON.stringify({...s,lastUpdated:"2026-01-01T00:01:00.123Z"}),s,st,when).ok);
});
t("A-P2-04 异常引号明示拒绝第 2 至 3 行，保留合法多行",()=>{
  const bad='a,b\n1,"oops\n2,"valid"\n3,c\n',r=c.parseCsv(bad);
  assert.deepStrictEqual(Array.from(r.lineNumbers),[1,4]);
  assert.deepStrictEqual(Array.from(r.rows,row=>Array.from(row)),[["a","b"],["3","c"]]);
  assert.strictEqual(r.errors.length,1);assert.match(r.errors[0],/第 2 行至第 3 行.*闭合引号.*已拒绝/);
  const good=c.parseCsv('a,b\r\n1,"first\r\nsecond"\r\n2,"valid"\r\n3,c');
  assert.strictEqual(good.errors.length,0);
  assert.deepStrictEqual(Array.from(good.rows,row=>Array.from(row)),[["a","b"],["1","first\nsecond"],["2","valid"],["3","c"]]);
  assert.deepStrictEqual(Array.from(good.lineNumbers),[1,2,4,5]);
  assert.match(c.parseCsv('a,b\n1,"oops\n2,c\n').errors[0],/第 2 行至第 3 行.*引号未闭合/);
});
t("A-P2-04 矩阵部分导入只写入合法尾行，全部异常时保留原矩阵",()=>{
  const {element,storage}=reviewPage(),input=element("#mxImportText"),button=element("#mxImportBtn");
  const tail={...comp,title:"尾行样本"},bad=[Object.keys(tail).join(","),'1,"oops','2,"valid"'].join("\n");
  input.value=bad+"\n"+Object.values(tail).join(",");button.onclick();
  assert.match(element("#mxImportMsg").innerHTML,/部分导入[^]*第 2 行至第 3 行/);
  assert.match(element("#mxBody").innerHTML,/data-k="name"[^>]*value="尾行样本"/);
  const saved=storage.getItem(key+"-tools");
  assert.deepStrictEqual(JSON.parse(saved).matrix.rows,[{name:"尾行样本",market:"us",currency:"USD",price:12,sales:3,rating:4.5,ratingCount:2,weightKg:.5}]);
  input.value=bad;button.onclick();
  assert.match(element("#mxImportMsg").innerHTML,/未导入.*保留原矩阵[^]*第 2 行至第 3 行/);
  assert.strictEqual(storage.getItem(key+"-tools"),saved);
  assert.match(element("#mxBody").innerHTML,/value="尾行样本"/);
});
t("A-P2-05 反推拒绝空费率，允许显式零",()=>{
  for(const args of [[60,"",null,0],[60,null,0,0],[60,0,"",0],[60,0,0," "],[60,0,undefined,0],[60,false,0,0],[60,NaN,0,0],[null,0,0,0]]){
    const r=c.computeFloorPrice(...args);
    assert.strictEqual(r.ok,false);assert.strictEqual(r.price,null);assert.strictEqual(r.code,"invalid_input");
  }
  assert.strictEqual(c.computeFloorPrice(60,0,0,0).price,60);
  assert.strictEqual(c.computeFloorPrice(60,"0","0","0").price,60);
});
t("A-P2-06 矩阵缺重量提示待补，仅闭合完整竞品",()=>{
  const partial={name:"缺重样本",price:10,sales:20,rating:4.5,ratingCount:3};
  const one=c.scoreMatrix([partial]);assert.strictEqual(one.ok,true);
  assert.strictEqual(one.metrics.find(m=>m.key==="weightKg").scores[0],null);
  assert.match(one.radar,/缺重样本.*待补.*轻量便携/);
  assert.doesNotMatch(one.radar,/<polygon/);
  const mixed=c.scoreMatrix([partial,{...partial,name:"完整样本",weightKg:.4}]);
  assert.strictEqual((mixed.radar.match(/<polygon/g)||[]).length,1);
  assert.match(mixed.radar,/<title>完整样本<\/title>/);assert.doesNotMatch(mixed.radar,/<title>缺重样本/);
  assert.match(mixed.radar,/缺重样本.*待补.*轻量便携/);
  const tagged=c.scoreMatrix([{...partial,name:"<b>缺重</b>"}]);
  assert.match(tagged.radar,/&lt;b&gt;缺重&lt;\/b&gt;.*待补/);assert.doesNotMatch(tagged.radar,/<b>缺重/);
});
t("A-P2-07 美日混市拒绝比较，单市场保留币种至导出",()=>{
  const us={...comp,market:"us",price:10,title:"美国样本"},jp={...comp,market:"jp",price:1000,title:"日本样本"};
  const bad=c.scoreMatrix([us,jp]);
  assert.strictEqual(bad.ok,false);assert.match(bad.message,/同一市场/);
  assert.strictEqual(bad.metrics.length,0);assert.strictEqual(bad.radar,"");
  assert.strictEqual(c.scoreMatrix([us,{...us,currency:"JPY"}]).ok,false);
  const {element,storage,downloads}=reviewPage(),input=element("#mxImportText"),button=element("#mxImportBtn");
  input.value=JSON.stringify([us]);button.onclick();
  const saved=storage.getItem(key+"-tools"),row=c.migrateToolsObject(JSON.parse(saved)).matrix.rows[0];
  assert.strictEqual(row.market,"us");assert.strictEqual(row.currency,"USD");
  assert.match(element("#mxTable").innerHTML,/美国样本/);assert.match(element("#mxTable").innerHTML,/USD/);
  input.value=JSON.stringify([us,jp]);button.onclick();
  assert.match(element("#mxImportMsg").innerHTML,/同一市场/);assert.strictEqual(storage.getItem(key+"-tools"),saved);
  input.value=JSON.stringify([us,us,us,us,us,jp]);button.onclick();
  assert.match(element("#mxImportMsg").innerHTML,/同一市场/);assert.strictEqual(storage.getItem(key+"-tools"),saved);
  input.value=c.toCsv([[...Object.keys(us),"币种"],[...Object.values(us),"JPY"]]);button.onclick();
  assert.match(element("#mxImportMsg").innerHTML,/同一币种/);assert.strictEqual(storage.getItem(key+"-tools"),saved);
  input.value=JSON.stringify([{...us,currency:"JPY"}]);button.onclick();
  assert.match(element("#mxImportMsg").innerHTML,/同一币种/);assert.strictEqual(storage.getItem(key+"-tools"),saved);
  element("#mxExport").onclick();assert.match(downloads[0].text,/"us"/);assert.match(downloads[0].text,/"USD"/);
  assert.doesNotMatch(downloads[0].text,/日本样本/);
  input.value=c.toCsv([Object.keys(jp),Object.values(jp)]);button.onclick();
  assert.match(element("#mxTable").innerHTML,/日本样本/);assert.match(element("#mxTable").innerHTML,/JPY/);
  element("#mxAddRow").onclick();
  const added=JSON.parse(storage.getItem(key+"-tools")).matrix.rows[1];
  assert.strictEqual(added.market,"jp");assert.strictEqual(added.currency,"JPY");
  assert.match(element("#mxTable").innerHTML,/日本样本/);
});
t("A-P2-08 100% waterproof 整段剔除禁用词，保留商品型号",()=>{
  const r=c.optimizeTitle("100% waterproof","wechat");
  assert.strictEqual(r.ok,true);assert(r.original.banned.includes("100%"));
  assert.deepStrictEqual(Array.from(r.keywords),["waterproof"]);assert(r.blocked.some(x=>x.word==="100%"));
  assert.strictEqual(r.candidates.length,3);
  for(const candidate of r.candidates){
    assert.doesNotMatch(candidate.text,/100/);assert.match(candidate.text,/waterproof/);
    assert.strictEqual(candidate.total,1);assert.strictEqual(candidate.covered,1);assert.strictEqual(candidate.coveragePct,100);
  }
  const combined=c.optimizeTitle("全网最低100%waterproof 100% X100 VX","xiaohongshu");
  assert.deepStrictEqual(Array.from(combined.keywords),["waterproof","x100"]);
  assert.strictEqual(c.optimizeTitle("100%","wechat").ok,false);
});
// Plus 二次复审。覆盖实际保存、迁移、导入、计算及导出入口。
t("R2-P1-01 市场建档和编辑统一 ID，跨币种碰撞零写入",()=>{
  const s=c.defaultState(),us=s.markets.find(x=>x.id==="us"),before=JSON.stringify(s);
  for(const old of [null,us]){
    const result=c.saveMarketRecord(s,{...us,id:" US ",currency:"JPY"},old);
    assert.strictEqual(result.ok,false);assert.strictEqual(result.field,"mi");
    assert.strictEqual(result.message,"市场 ID 与现有市场仅大小写不同，禁止跨币种重复建档");
    assert.strictEqual(JSON.stringify(s),before);
  }
  assert.strictEqual(c.saveMarketRecord(s,{...us,id:"US"},null).ok,false);
  const newMarket=c.saveMarketRecord(s,{...us,id:" NewMarket ",name:"新市场"},null);
  assert(newMarket.ok,newMarket.message);assert.strictEqual(newMarket.market.id,"newmarket");
  assert.strictEqual(c.saveMarketRecord(s,{...newMarket.market,id:"US",currency:"JPY"},newMarket.market).ok,false);
  const edited=c.saveMarketRecord(s,{...newMarket.market,id:" Next "},newMarket.market);
  assert(edited.ok,edited.message);assert.strictEqual(edited.market.id,"next");
  const prod=c.saveProductRecord(s,{id:"mixed",name:"测试",marketId:" NEXT "},null,"demo");
  assert(prod.ok,prod.message);assert.strictEqual(prod.product.marketId,"next");assert(c.isMarketReferenced(s,"NEXT"));
});
t("R2-P1-01 竞品 JSON 和 CSV 校验币种，日元不能覆盖美元",()=>{
  const s=c.defaultState(),us={...comp,market:" US ",currency:" usd "},jp={...us,market:"US",currency:"JPY",price:1500};
  const both=c.importCompetitors(s,JSON.stringify([us,jp]),"json");
  assert.strictEqual(both.errors.length,1);assert.match(both.errors[0],/第 2 行.*币种/);
  assert.strictEqual(both.rows.length,1);assert.strictEqual(both.rows[0].market,"us");
  const before=JSON.stringify(s);
  for(const [format,text] of [["json",JSON.stringify([jp])],["csv",c.toCsv([[...Object.keys(comp),"币种"],[...Object.values({...comp,market:" US ",price:1500}),"JPY"]])]]){
    const r=c.importCompetitors(s,text,format);
    assert.strictEqual(r.rows.length,0);assert.match(r.errors[0],/币种/);assert.strictEqual(JSON.stringify(s),before);
  }
  const rows=s.sources.imported.competitors,top=c.top10Concentration(rows,"us",s.markets),mx=c.scoreMatrix(rows,s.markets);
  assert.strictEqual(top.prices.p50,12);assert.strictEqual(mx.ok,true);
  assert.deepStrictEqual(Array.from(mx.competitors,x=>[x.market,x.currency,x.price]),[["us","USD",12]]);
  for(const currency of [null,123,{},"", "JPY"])assert.strictEqual(c.parseCompetitorImport(JSON.stringify([{...jp,currency}]),"json").rows.length,0);
  const custom=c.saveMarketRecord(s,{...s.markets[0],id:"ABC",currency:"CAD"},null);
  assert(custom.ok,custom.message);
  assert.strictEqual(c.importCompetitors(s,JSON.stringify([{...us,market:" ABC ",currency:"cad"}]),"json").rows[0].market,"abc");
});
t("R2-P1-01 存档恢复规范化引用，冲突配置和重复竞品拒绝写入",()=>{
  const s=c.defaultState(),store=storageFor(s),next=c.defaultState();
  next.markets[0].id=" US ";next.sources.demo.products[0].marketId="Us";
  next.sources.imported.competitors=[{...comp,market:" US ",currency:"USD"}];
  for(const edit of [v=>v.markets.push({...v.markets[0],id:"us",currency:"JPY"}),v=>v.sources.imported.competitors.push(comp),v=>v.sources.imported.competitors[0].currency="JPY"]){
    const bad=JSON.parse(JSON.stringify(next));edit(bad);
    const r=c.restoreState(JSON.stringify(bad),s,store,when);assert.strictEqual(r.ok,false);assert.match(r.message,/市场 ID|重复记录|币种/);
  }
  assert.strictEqual(store.writes.length,0);
  const result=c.restoreState(JSON.stringify(next),s,store,when);assert(result.ok,result.message);
  for(const state of [JSON.parse(store.getItem(key)),c.migrateState(next)]){
    assert.strictEqual(state.markets[0].id,"us");assert.strictEqual(state.sources.demo.products[0].marketId,"us");
    assert.strictEqual(state.sources.imported.competitors[0].market,"us");
  }
});
t("R2-P1-01 旧存档迁移隔离冲突市场，备份保留原始记录",()=>{
  const s=c.defaultState();s.markets.push({...s.markets[0],id:"US",currency:"JPY"});
  s.sources.demo.competitors=[comp,{...comp,market:"US",price:1500},{...comp,market:"JP",price:2000}];
  c.ensureTodaySnapshot(s,"demo",when);
  const ids=s.sources.demo.products.filter(p=>p.marketId==="us").map(p=>p.id);
  assert(ids.length>0&&ids.length<s.sources.demo.snapshots.length);
  const before=JSON.stringify(s),store=storageFor(s),session=c.openSession({localStorage:store},when);
  assert(session.marketIssues.some(x=>/市场 ID.*冲突/.test(x.reason)));
  assert.strictEqual(store.getItem(key+"-broken-"+when),before);
  assert(!session.state.markets.some(m=>m.id==="us"));
  assert(!session.state.sources.demo.products.some(p=>p.marketId==="us"));
  const snapshots=session.state.sources.demo.snapshots;
  assert.strictEqual(snapshots.length,s.sources.demo.snapshots.length-ids.length);
  assert(!snapshots.some(z=>ids.includes(z.productId)));
  assert.deepStrictEqual(Array.from(session.state.sources.demo.competitors,x=>[x.market,x.price]),[["jp",2000]]);
});
t("R2-P1-01 隔离前原档可下载，缓存矩阵不能绕过缺失的市场配置",()=>{
  const s=c.defaultState();s.markets.push({...s.markets[0],id:"US",currency:"JPY"});
  const rows=[{market:"US",currency:"USD",price:1500},{market:"us",currency:"USD",price:12}];
  const {element,downloads}=reviewPage(s,{matrix:{rows}});
  assert.match(element("#mxTable").innerHTML,/市场配置/);element("#mxExport").onclick();assert.strictEqual(downloads.length,0);
  assert.match(element("#overviewConclusion").innerHTML,/市场 ID 冲突.*下载隔离前存档/);
  element("#downloadQuarantine").onclick();assert.deepStrictEqual(JSON.parse(downloads[0].text),JSON.parse(JSON.stringify(s)));
});
t("R2-P1-01 旧档混币先校验再去重，备份失败不覆盖原档",()=>{
  const s=c.defaultState();s.sources.imported.competitors=[comp,{...comp,market:"US",currency:"JPY",price:1500}];
  const before=JSON.stringify(s),store=storageFor(s,1),session=c.openSession({localStorage:store},when);
  assert.strictEqual(session.memory,true);assert.match(session.marketIssues[0].reason,/币种/);
  const rows=session.state.sources.imported.competitors;
  assert.strictEqual(rows.length,1);assert.strictEqual(rows[0].price,12);
  session.storage.setItem(key,JSON.stringify(session.state));assert.strictEqual(store.getItem(key),before);
});
t("R2-P1-01 统计与报告遇歧义配置或冲突币种拒算",()=>{
  const s=c.defaultState(),rows=[comp,{...comp,market:"US",price:1500}],products=s.sources.demo.products.slice(0,1);
  for(const currency of ["JPY","USD"]){
    const markets=s.markets.concat({...s.markets[0],id:" US ",currency});
    const mx=c.scoreMatrix(rows,markets),top=c.top10Concentration(rows,"us",markets),report=c.buildSelectionReport({products,competitors:rows,markets});
    for(const result of [mx,top,report,c.priceMeans(products,markets)]){assert.strictEqual(result.ok,false);assert.match(result.message,/市场 ID.*冲突/)}
    assert.strictEqual(mx.metrics.length,0);assert.strictEqual(top.prices.p50,null);assert.strictEqual(top.count,0);
    const parsed=c.parseCompetitorImport(JSON.stringify(rows),"json",true,markets);
    assert.strictEqual(parsed.rows.length,0);assert.match(parsed.errors[0],/冲突/);
  }
  const top=c.top10Concentration([comp,{...rows[1],currency:"JPY"}],"us",s.markets);
  assert.strictEqual(top.prices.ok,false);assert.match(top.message,/币种/);
});
t("R2-P1-01 矩阵整批拒绝混币，保留已保存矩阵",()=>{
  const {element,storage}=reviewPage(),input=element("#mxImportText"),button=element("#mxImportBtn");
  input.value=JSON.stringify([{...comp,market:" US ",currency:"usd"}]);button.onclick();
  const saved=storage.getItem(key+"-tools");assert.strictEqual(JSON.parse(saved).matrix.rows[0].market,"us");
  input.value=JSON.stringify([comp,{...comp,market:"US",price:1500,currency:"JPY"}]);button.onclick();
  assert.match(element("#mxImportMsg").innerHTML,/未导入.*同一币种/);assert.strictEqual(storage.getItem(key+"-tools"),saved);
});
t("R2-P1-01 JSON 自带市场配置须唯一且与目标币种一致",()=>{
  const s=c.defaultState(),us=s.markets.find(m=>m.id==="us"),other={...us,id:" US ",currency:"JPY"};
  c.importCompetitors(s,JSON.stringify([comp]),"json");
  const before=JSON.stringify(s),competitors=[{...comp,market:"US",price:1500}];
  for(const [markets,reason] of [[[us,other],/市场 ID.*冲突/],[[other],/币种/],[[{id:"us"}],/币种/],[[s.markets.find(m=>m.id==="jp")],/市场/]]){
    const file=JSON.stringify({markets,competitors});
    for(const r of [c.importCompetitors(s,file,"json"),c.parseCompetitorImport(file,"json",true,s.markets)]){
      assert.strictEqual(r.rows.length,0);assert.match(r.errors[0],reason);
    }
    assert.strictEqual(JSON.stringify(s),before);
  }
  const good=c.importCompetitors(s,JSON.stringify({markets:[{id:" Us ",currency:"usd"}],competitors:[comp]}),"json");
  assert.strictEqual(good.errors.length,0);assert.strictEqual(good.rows[0].currency,"USD");
  const p=s.sources.demo.products.find(x=>x.marketId==="us"),opts={products:[p],productId:p.id,markets:s.markets,competitors:s.sources.imported.competitors};
  const report=c.buildScopedSelectionReport(opts);
  assert(report.ok,report.message);assert.match(report.html,/P50 12 /);assert.match(report.csv,/,12,12,12,/);
  const rejected=c.buildScopedSelectionReport({...opts,competitors:[comp,{...competitors[0],currency:"JPY"}]});
  assert.strictEqual(rejected.ok,false);assert.match(rejected.message,/币种/);
  assert.strictEqual(rejected.html,undefined);assert.strictEqual(rejected.csv,undefined);
});
t("R2-P1-01 JSON 币种别名与 CSV 重复币种列不能绕过校验",()=>{
  const s=c.defaultState(),jp={...comp,market:"US",price:1500},before=JSON.stringify(s);
  const csv=c.toCsv([[...Object.keys(comp),"currency","币种"],[...Object.values(jp),"USD","JPY"]]);
  const files=[["csv",csv],["json",JSON.stringify({currency:"JPY",competitors:[jp]})]];
  for(const extra of [{Currency:"JPY"},{币种:"JPY"},{currency:"USD",币种:"JPY"}])files.push(["json",JSON.stringify([{...jp,...extra}])]);
  for(const [format,file] of files){
    const r=c.importCompetitors(s,file,format);assert.strictEqual(r.rows.length,0);assert.match(r.errors[0],/币种/);
    assert.strictEqual(JSON.stringify(s),before);
  }
});
t("R2-P1-01 JSON 与 CSV 重复市场字段拒绝覆盖已有美元价格",()=>{
  const s=c.defaultState(),jp={...comp,market:"jp",price:1500};
  c.importCompetitors(s,JSON.stringify([comp]),"json");
  const before=JSON.stringify(s),csv=c.toCsv([[...Object.keys(comp),"市场"],[...Object.values(jp)," US "]]);
  for(const [format,file] of [["csv",csv],["json",JSON.stringify([{...jp,market:"US",市场:"jp"}])]]){
    const r=c.importCompetitors(s,file,format);
    assert.strictEqual(r.rows.length,0);assert.match(r.errors[0],/市场.*重复/);assert.strictEqual(JSON.stringify(s),before);
  }
  assert.strictEqual(c.top10Concentration(s.sources.imported.competitors,"us",s.markets).prices.p50,12);
});
t("R2-P1-01 指定市场的矩阵区分省略币种与显式非法币种",()=>{
  const s=c.defaultState(),usd={...comp,currency:"USD"};
  for(const currency of [null,"", "  ", ["USD"],123]){
    const rows=[usd,{...comp,market:" US ",price:1500,currency}];
    for(const input of [rows,c.migrateToolsObject({matrix:{rows}}).matrix.rows]){
      const r=c.scoreMatrix(input,s.markets);
      assert.strictEqual(r.ok,false);assert.match(r.message,/币种/);assert.strictEqual(r.metrics.length,0);
    }
  }
  const legacy=c.migrateToolsObject({matrix:{rows:[comp]}}),ok=c.scoreMatrix(legacy.matrix.rows,s.markets);
  assert(ok.ok,ok.message);assert.strictEqual(ok.competitors[0].currency,"USD");
});
t("R2-P1-01 手工编辑竞品保留原币种，禁止直接跨币种改市场",()=>{
  const s=c.defaultState(),old={...comp,market:"jp",currency:"JPY",price:1500};
  s.activeSource="imported";s.sources.imported.competitors=[old];
  const {element,storage}=reviewPage(s),before=storage.getItem(key);
  element("#competitorBody").onclick({target:{closest:()=>({dataset:{action:"edit-comp",key:c.compKey(old)}})}});
  const fields={cm:" US ",cs:old.store,cid:old.productId,ct:"修改标题",cp:old.price,csl:old.sales,cr:old.rating,crc:old.ratingCount,cw:old.weightKg,cso:old.source,cd:old.captureTime,cn:""};
  for(const [id,value] of Object.entries(fields))element("#"+id).value=String(value);
  element("#modalConfirm").onclick();assert.match(element("#toast").textContent,/币种/);assert.strictEqual(storage.getItem(key),before);
  element("#cm").value=" JP ";element("#modalConfirm").onclick();
  assert.deepStrictEqual(JSON.parse(storage.getItem(key)).sources.imported.competitors,[{...old,title:"修改标题"}]);
});
t("R2-P1-01 Top10 跨市场销量可汇总，价格分位数须按市场计算",()=>{
  const s=c.defaultState(),rows=Array.from({length:10},(_,i)=>({...comp,productId:String(i),currency:"USD"}));
  rows.push({...comp,market:"JP",currency:"JPY",price:1500});
  const all=c.top10Concentration(rows);
  assert.strictEqual(all.ok,true);assert.strictEqual(all.count,11);assert.strictEqual(all.total,33);
  assert.strictEqual(all.prices.ok,false);assert.strictEqual(all.prices.p50,null);assert.match(all.prices.message,/市场/);
  for(const [id,price] of [[" US ",12],["jp",1500]])assert.strictEqual(c.top10Concentration(rows,id,s.markets).prices.p50,price);
});
t("R2-P1-01 重建冲突市场并重载后，旧矩阵仍隔离直到重新导入",()=>{
  const s=c.defaultState();s.markets.push({...s.markets[0],id:"US",currency:"JPY"});
  const rows=[{...comp,market:"US",currency:"USD",price:1500},{...comp,currency:"USD"}];
  const {element,storage,downloads}=reviewPage(s,{matrix:{rows}});
  element("#addMarket").onclick();
  const fields={mi:"us",mn:"美国",mc:"USD",mr:"1",md:"CNY_TO_LOCAL",mf:"10",ms:"0",mk:"0",mmin:"0",mmax:"100",mdate:"2026-01-01"};
  for(const [id,value] of Object.entries(fields))element("#"+id).value=value;
  element("#modalConfirm").onclick();const saved=JSON.parse(storage.getItem(key));
  assert.deepStrictEqual(saved.markets.filter(m=>m.id==="us").map(m=>m.currency),["USD"]);
  element("#mxExport").onclick();assert.strictEqual(downloads.length,0);
  const again=reviewPage(saved,JSON.parse(storage.getItem(key+"-tools")));
  assert.match(again.element("#mxTable").innerHTML,/冲突/);again.element("#mxExport").onclick();assert.strictEqual(again.downloads.length,0);
  again.element("#mxImportText").value=JSON.stringify([comp]);again.element("#mxImportBtn").onclick();again.element("#mxExport").onclick();
  assert.strictEqual(again.downloads.length,1);assert.match(again.downloads[0].text,/USD/);assert.doesNotMatch(again.downloads[0].text,/1500/);
});
t("R2-P1-01 缓存矩阵先校验第六行币种再截取前五行",()=>{
  const rows=Array.from({length:6},(_,i)=>({...comp,market:i===5?"US":"us",currency:i===5?"JPY":"USD"}));
  const {element,downloads}=reviewPage(c.defaultState(),{matrix:{rows}});
  assert.match(element("#mxTable").innerHTML,/同一币种/);element("#mxExport").onclick();assert.strictEqual(downloads.length,0);
  rows[5].currency="USD";
  const good=reviewPage(c.defaultState(),{matrix:{rows}});
  assert.strictEqual(Array.from(good.element("#mxBody").innerHTML.matchAll(/<tr data-i=/g)).length,5);
  good.element("#mxExport").onclick();assert.strictEqual(good.downloads.length,1);
});
t("R2-P1-02 广告精确保本为正零，分以下盈亏仍按原值判定",()=>{
  const input={ctr:.02,cvr:.03,price:100,grossMargin:.11,cpc:.33};
  const r=c.estimateAds(input);assert(r.ok,r.message);
  assert.deepStrictEqual([r.grossPerOrder,r.adCostPerOrder,r.netPerOrder,r.breakEvenCpc,r.profitable],[11,11,0,.33,true]);
  assert.match(r.message,/恰好保本/);
  for(const [cpc,profitable,word] of [[.32999999999999996,true,/净利为正/],[.33000000000000007,false,/净利为负/]]){
    const near=c.estimateAds({...input,cpc});assert(near.ok,near.message);
    assert.strictEqual(near.profitable,profitable);assert.strictEqual(near.netPerOrder,0);assert.match(near.message,word);
  }
});
t("R2-P1-02 广告表单保本和亏损的提示与颜色一致",()=>{
  const {element}=reviewPage();
  function set(id,value){const field=element("#ad"+id);field.value=value;field.oninput()}
  set("Ctr","2");set("Cvr","3");set("Margin","11");set("Price","100");set("Cpc","0.33");
  const result=element("#adResult");
  assert.match(result.innerHTML,/预计每单净利<\/h3><div [^>]*var\(--green\)[^>]*>0<\/div>/);
  assert.match(result.innerHTML,/恰好保本/);assert.doesNotMatch(result.innerHTML,/notice warn/);
  set("Cpc","0.34");assert.match(result.innerHTML,/预计每单净利<\/h3><div [^>]*var\(--red\)/);
  assert.match(result.innerHTML,/notice warn.*净利为负/);
  set("Margin","10.3");set("Cvr","0.9");set("Cpc","0.0927");assert.match(result.innerHTML,/恰好保本/);
});
t("R2-P2-01 佣金表单 10.3% 和 0.9% 保存后售价 10 恰好保本",()=>{
  for(const [mf,rate,cost] of [["10.3",.103,8.97],["0.9",.009,9.91]]){
    const {element,storage}=reviewPage();element("#addMarket").onclick();
    const fields={mi:" PCT ",mn:"表单测试",mc:"USD",mr:"1",md:"CNY_TO_LOCAL",mf,ms:"0",mk:"0",mmin:"0",mmax:"100",mdate:"2026-01-01"};
    for(const [id,value] of Object.entries(fields))element("#"+id).value=value;
    element("#modalConfirm").onclick();
    const market=JSON.parse(storage.getItem(key)).markets.find(m=>m.id==="pct");
    assert(market,element("#toast").textContent);assert.strictEqual(market.commissionRate,rate);
    assert(c.marketForm(market).includes('id="mf" type="number" step="any" value="'+mf+'"'));
    const order={price:10,purchasePrice:cost,weightKg:0,market},r=c.calculateProfit(order);
    assert(r.ok,r.message);assert.strictEqual(r.breakEvenPrice,10);assert.strictEqual(r.netMargin,0);
    assert.strictEqual(r.netProfit,0);assert.strictEqual(r.negativeGrossMargin,false);
    assert.strictEqual(c.calculateProfit({...order,price:9.99}).negativeGrossMargin,true);
  }
});
t("R2-P2-01 百分比移位支持符号、小数和指数，拒绝空值及非法输入",()=>{
  for(const [text,expected] of [["-10.3",-.103],[" +.9 ",.009],["0",0],["1.",.01],["1.03e1",.103],["1e-7",1e-9],["100",1]])
    assert.strictEqual(c.parsePercentInput(text),expected,text);
  for(const text of ["",null,"   ",".","--3","1.2.3","10%","0x10","1e999"])assert.strictEqual(c.parsePercentInput(text),null,String(text));
});
t("R2-P2-02 型号内的 VX 不命中，独立 VX 仍剔除",()=>{
  for(const [title,model] of [["VX100 waterproof","vx100"],["AVX200 旅行背包","avx200"],["AVX 旅行背包","avx"]]){
    assert.strictEqual(c.findBannedWords(title,"xiaohongshu").length,0);
    const r=c.optimizeTitle(title+" VX vx","xiaohongshu");assert(r.ok,r.error);
    assert.deepStrictEqual(Array.from(r.original.banned),["vx"]);assert.strictEqual(r.keywords[0],model);
    assert(!r.keywords.some(x=>["vx","a","100","200"].includes(x)));
    for(const candidate of r.candidates){assert(candidate.text.includes(model));assert.strictEqual(candidate.banned.length,0)}
  }
  assert.strictEqual(c.optimizeTitle("VX","xiaohongshu").ok,false);
});
t("R2-P2-02 长百分数不切片，独立 100% 剔除并保留 waterproof",()=>{
  for(const n of ["1100%","100.5%","1.100%","100%2","100%.5"])assert.strictEqual(c.findBannedWords(n,"xiaohongshu").length,0,n);
  const r=c.optimizeTitle("1100% waterproof 100% 100.5% 1.100%","xiaohongshu");
  assert.deepStrictEqual(Array.from(r.keywords),["1100","waterproof","100.5","1.100"]);
  assert.deepStrictEqual(Array.from(r.blocked,x=>x.word),["100%"]);
  assert.strictEqual(c.optimizeTitle("100%","xiaohongshu").ok,false);
  assert.deepStrictEqual(Array.from(c.optimizeTitle("waterproof","xiaohongshu").keywords),["waterproof"]);
});
t("R2-P2-03 溢出和不安全整数报价不参与排名或推荐",()=>{
  const offer={supplier:"正常",supplyPrice:12,freightPerUnit:1,moq:2,paymentDays:0};
  const bad=[{supplyPrice:1e308,freightPerUnit:1e308},{supplyPrice:1e308,freightPerUnit:0},{supplyPrice:1e12,freightPerUnit:.001},
    {supplyPrice:1,moq:1e12+1},{moq:Number.MAX_SAFE_INTEGER+1},{paymentDays:Number.MAX_SAFE_INTEGER+1}].map((v,i)=>({...offer,supplier:"异常"+i,...v}));
  const r=c.compareSuppliers(bad);assert.strictEqual(r.ok,false);assert.strictEqual(r.best,null);assert.strictEqual(r.ranking.length,0);
  for(const row of r.rows){
    assert.strictEqual(row.valid,false);assert.match(row.error,/范围|上限|安全整数/);
    assert.deepStrictEqual([row.landedCost,row.firstBatch,row.diffFromBest,row.rank],[null,null,null,null]);
  }
  const mixed=c.compareSuppliers(bad.concat(offer,{...offer,supplier:"上限",supplyPrice:1e12,freightPerUnit:0,moq:1}));
  assert.strictEqual(mixed.validCount,2);assert.strictEqual(mixed.best.supplier,"正常");
  assert.deepStrictEqual(Array.from(mixed.ranking,x=>[x.rank,x.diffFromBest]),[[1,0],[2,1e12-13]]);
  assert.doesNotMatch(c.supplierCsv(mixed),/Infinity|NaN/);
});
t("R2-P2-04 UTC 跨四位年份拒绝解析和恢复，合法边界保留",()=>{
  const s=c.defaultState(),store=storageFor(s);
  for(const x of ["9999-12-31T23:59:00-01:00","0000-01-01T00:00:00+01:00"]){
    for(const v of [x,new Date(x),Date.parse(x)])assert.strictEqual(c.dateOnly(v),"",x);
    assert.strictEqual(c.restoreState(JSON.stringify({...s,lastUpdated:x}),s,store,when).ok,false);
  }
  assert.strictEqual(store.writes.length,0);
  assert.strictEqual(c.dateOnly("9999-12-31T22:59:59-01:00"),"9999-12-31");
  assert.strictEqual(c.dateOnly("0000-01-01T01:00:00+01:00"),"0000-01-01");
});
// A-01 竞品 CSV 表头须按规范字段判重，不能让后列覆盖前列。
{
  const fields=[...Object.keys(comp),"currency"],values=[...Object.values(comp),"USD"];
  const chinese=["市场","店铺","商品编号","标题","价格","销量","评分","评分数","重量","来源","采集时间","备注","币种"];
  function priceCsv(first,second){
    return "market,store,productId,title,"+first+","+second+",sales,rating,ratingCount,weightKg,source,captureTime\n"+
      "us,s,I1,ok,10,99,3,4.5,2,.5,manual,2026-12-27";
  }
  for(const second of ["价格","price"])t("A-01 WB 拒绝第 5、6 列 price,"+second,()=>{
    const result=c.parseCompetitorImport(priceCsv("price",second),"csv");
    assert.strictEqual(result.rows.length,0);
    assert.deepStrictEqual(Array.from(result.errors),["表头重复：price 同时出现在第 5 列（price）与第 6 列（"+second+"）"]);
  });
  t("A-01 大小写和空格归一后保留所有冲突列的原名",()=>{
    const csv=c.toCsv([[...fields," Price ","PRICE","rating_count"],[...values,10,99,3]]);
    const r=c.parseCompetitorImport(csv,"csv");
    assert.strictEqual(r.rows.length,0);
    assert(r.errors.includes("表头重复：price 同时出现在第 5 列（price）与第 14 列（ Price ）与第 15 列（PRICE）"));
    assert(r.errors.includes("表头重复：ratingCount 同时出现在第 8 列（ratingCount）与第 16 列（rating_count）"));
  });
  t("A-01 逐一拒绝 13 个规范字段的中英文重复列",()=>{
    fields.forEach((field,i)=>{
      const csv=c.toCsv([[...fields,chinese[i]],[...values,values[i]]]);
      const r=c.parseCompetitorImport(csv,"csv");
      assert.strictEqual(r.rows.length,0,field);
      const label=field==="market"?"市场列重复":field==="currency"?"币种列重复":"表头重复";
      assert.deepStrictEqual(Array.from(r.errors),[label+"："+field+" 同时出现在第 "+(i+1)+" 列（"+field+"）与第 14 列（"+chinese[i]+"）"]);
    });
  });
  t("A-01 矩阵遇重量别名重复整批拒绝",()=>{
    const csv=c.toCsv([[...fields,"weight_kg"],[...values,1],[...values,2]]);
    const r=c.parseCompetitorImport(csv,"csv",true,c.defaultState().markets);
    assert.strictEqual(r.rows.length,0);
    assert.match(r.errors[0],/weightKg.*第 9 列（weightKg）.*第 14 列（weight_kg）/);
  });
  for(const [name,headers] of [["英文",fields],["中文",chinese]])t("A-01 "+name+"单列正常导入且忽略空列和前缀",()=>{
    const csv=c.toCsv([[...headers,""," ","price_usd","sales_note"],[...values,"","",99,999]]);
    const r=c.parseCompetitorImport(csv,"csv");
    assert.strictEqual(r.errors.length,0);
    assert.strictEqual(r.rows.length,1);
    assert.deepStrictEqual({...r.rows[0]},{...comp,currency:"USD"});
  });
  t("A-01 重复表头不覆盖同键竞品或切换数据源",()=>{
    const s=c.defaultState();
    assert.strictEqual(c.importCompetitors(s,JSON.stringify([comp]),"json").rows.length,1);
    s.activeSource="demo";
    const existing=s.sources.imported.competitors,before=JSON.stringify(s);
    const r=c.importCompetitors(s,priceCsv("price","价格"),"csv");
    assert.strictEqual(s.sources.imported.competitors,existing);
    assert.strictEqual(JSON.stringify(s),before);
    assert.strictEqual(r.rows.length,0);
    assert.match(r.errors[0],/表头重复：price/);
  });
}
// FC-R2-20261228 A21–A30：竞品导入别名冲突、跨店保留、统计、严格数字、商品计数、编号 trim、仅内存保存与文件上限。
{
  const H="market,store,productId,title,price,sales,rating,ratingCount,weightKg,source,captureTime,notes";
  const line=(o)=>["us",o.store==null?"店A":o.store,o.productId==null?"I1":o.productId,o.title==null?"标题":o.title,o.price==null?"12":o.price,o.sales==null?"3":o.sales,o.rating==null?"4.5":o.rating,o.ratingCount==null?"2":o.ratingCount,o.weightKg==null?".5":o.weightKg,o.source==null?"手工":o.source,o.captureTime==null?"2026-12-27":o.captureTime,o.notes==null?"":o.notes].join(",");
  const csvOf=(...rows)=>[H].concat(rows).join("\n");
  t("A21 JSON 行内业务别名归一后冲突拒绝并显示两个字段名，CSV 与普通导入正常",()=>{
    const s=c.defaultState(),before=JSON.stringify(s);
    const pairs=[["价格",99,"price"],["Price",99,"price"],["销量",9,"sales"],["评分数",9,"ratingCount"],["重量kg",1,"weightKg"],["商品编号","X2","productId"],["采集时间","2026-12-28","captureTime"],["标题","另一标题","title"],["店铺","店B","store"],["来源","别的来源","source"]];
    for(const [alias,value,field] of pairs){
      const r=c.importCompetitors(s,JSON.stringify([{...comp,[alias]:value}]),"json");
      assert.strictEqual(r.rows.length,0,alias);
      assert.match(r.errors[0],/第 1 行无效/);
      assert.match(r.errors[0],/字段重复/);
      assert(r.errors[0].includes("「"+field+"」")&&r.errors[0].includes("「"+alias+"」"),r.errors[0]);
      assert(r.errors[0].includes("都对应字段 "+field),r.errors[0]);
    }
    assert.match(c.parseCompetitorImport(JSON.stringify([comp,{...comp,productId:"I2","价格":99}]),"json",false,s.markets).errors[0],/第 2 行无效[^]*字段重复/);
    assert.match(c.importCompetitors(s,JSON.stringify([{...comp,"市场":"jp"}]),"json").errors[0],/市场字段重复/);
    assert.match(c.importCompetitors(s,JSON.stringify([{...comp,currency:"USD","币种":"EUR"}]),"json").errors[0],/币种字段重复/);
    assert.strictEqual(JSON.stringify(s),before,"冲突不得写入或切换来源");
    const matrix=c.parseCompetitorImport(JSON.stringify([{...comp,price:10,"价格":99}]),"json",true,s.markets);
    assert.strictEqual(matrix.rows.length,0);assert.match(matrix.errors[0],/字段重复/);
    // 普通 CSV 导入正常
    const fromCsv=c.importCompetitors(s,csvOf(line({store:"店A",productId:"C1"})),"csv");
    assert.strictEqual(fromCsv.errors.length,0);assert.strictEqual(fromCsv.rows[0].productId,"C1");
    // 仅出现单一中文别名时按规范字段读取
    const s2=c.defaultState(),only={...comp};delete only.price;only["价格"]=15;delete only.title;only["标题"]="中文标题";only.productId="ONLY1";
    const one=c.importCompetitors(s2,JSON.stringify([only]),"json");
    assert.strictEqual(one.errors.length,0,JSON.stringify(one.errors));
    assert.strictEqual(one.rows[0].price,15);assert.strictEqual(one.rows[0].title,"中文标题");
    assert.strictEqual(s2.sources.imported.competitors[0].price,15);
  });
  t("A22 同市场同商品同日跨店不静默覆盖，同店更新保持",()=>{
    const s=c.defaultState();
    const r1=c.importCompetitors(s,JSON.stringify([{...comp,store:"店A",price:10}]),"json");
    assert.deepStrictEqual([r1.added,r1.updated],[1,0]);
    const r2=c.importCompetitors(s,JSON.stringify([{...comp,store:"店B",price:20}]),"json");
    assert.deepStrictEqual([r2.added,r2.updated],[1,0],"跨店同商品同日应新增而不是覆盖");
    let rows=s.sources.imported.competitors;
    assert.strictEqual(rows.length,2);
    assert.deepStrictEqual(rows.map(x=>[x.store,x.price]).sort(),[["店A",10],["店B",20]]);
    const r3=c.importCompetitors(s,JSON.stringify([{...comp,store:"店A",price:11}]),"json");
    assert.deepStrictEqual([r3.added,r3.updated],[0,1],"同店更新保持");
    rows=s.sources.imported.competitors;
    assert.strictEqual(rows.length,2);
    assert.strictEqual(rows.find(x=>x.store==="店A").price,11);
    assert.strictEqual(rows.find(x=>x.store==="店B").price,20);
    // 备份校验接受跨店两条
    const next=c.defaultState();next.activeSource="imported";next.sources.imported.competitors=rows;
    const restored=c.restoreState(JSON.stringify(next),c.defaultState(),storageFor(c.defaultState()),when);
    assert.strictEqual(restored.ok,true,restored.message);
  });
  t("A23 导入分别统计新增、覆盖、冲突与跳过，重复导入不报新增",()=>{
    const s=c.defaultState();
    const csv=csvOf(line({store:"店A",productId:"I1",price:10}),line({store:"店B",productId:"I2",price:20}),line({store:"店A",productId:"I3",price:"0x10"}),line({store:"店A",productId:"I4",sales:"1.5"}));
    const r=c.importCompetitors(s,csv,"csv");
    assert.deepStrictEqual([r.added,r.updated,r.conflicts,r.skipped],[2,0,0,2]);
    assert.strictEqual(r.errors.length,2);
    assert.strictEqual(s.sources.imported.competitors.length,2);
    const again=c.importCompetitors(s,csv,"csv");
    assert.deepStrictEqual([again.added,again.updated,again.conflicts,again.skipped],[0,2,0,2],"重复导入不得报新增");
    assert.strictEqual(s.sources.imported.competitors.length,2);
    // 旧键冲突：历史旧记录带首尾空格，新行去空格后同键 → 冲突不覆盖
    s.sources.imported.competitors.push({...comp,store:"店C",productId:"OLD ",title:"旧记录"});
    const r3=c.importCompetitors(s,JSON.stringify([{...comp,store:"店C",productId:"OLD",title:"新记录"}]),"json");
    assert.deepStrictEqual([r3.added,r3.updated,r3.conflicts,r3.skipped,r3.merged],[0,0,1,0,0]);
    assert(r3.errors.some(e=>e.includes("首尾空格")&&e.includes("OLD ")),JSON.stringify(r3.errors));
    assert.strictEqual(s.sources.imported.competitors.find(x=>x.productId==="OLD ").title,"旧记录");
    assert.strictEqual(s.sources.imported.competitors.some(x=>x.title==="新记录"),false);
  });
  t("A24 价格文本拒绝进制前缀，十进制 16.00 正常",()=>{
    for(const bad of ["0x10","0X10","0b10","0o10","0x1p4"]){
      for(const format of ["json","csv"]){
        const s=c.defaultState();
        const input=format==="json"?JSON.stringify([{...comp,price:bad}]):csvOf(line({price:bad}));
        const r=c.importCompetitors(s,input,format);
        assert.strictEqual(r.rows.length,0,format+" "+bad);
        assert.match(r.errors[0],/价格/);
        assert.strictEqual(s.sources.imported.competitors.length,0);
      }
    }
    const ok=c.parseCompetitorImport(JSON.stringify([{...comp,price:"16.00"}]),"json");
    assert.strictEqual(ok.errors.length,0,JSON.stringify(ok.errors));
    assert.strictEqual(ok.rows[0].price,16);
    assert.strictEqual(c.parseDecimalNumber("0x10"),null);
    assert.strictEqual(c.parseDecimalNumber("16.00"),16);
    assert.strictEqual(c.parseDecimalNumber("2.5e1"),25);
    assert.strictEqual(c.parseDecimalNumber("-3"),-3);
    // 表单保存路径同样拒绝进制前缀（价格字段）
    const p=c.saveProductRecord(c.defaultState(),{id:"HEX",name:"进制",marketId:"us",price:"0x10"},null,"demo");
    assert.strictEqual(p.ok,false);assert.match(p.message,/有效数字/);
  });
  t("A25 销量与评分数安全整数校验，边界两侧",()=>{
    const max=9007199254740991;
    for(const field of ["sales","ratingCount"]){
      const label=field==="sales"?"销量":"评分数";
      for(const good of [String(max+1).slice(0,16),max]){}
      const okStr=c.parseCompetitorImport(JSON.stringify([{...comp,[field]:String(max)}]),"json");
      assert.strictEqual(okStr.rows.length,1,field+" max 文本应合法");
      assert.strictEqual(okStr.rows[0][field],max);
      const okNum=c.parseCompetitorImport(JSON.stringify([{...comp,[field]:max}]),"json");
      assert.strictEqual(okNum.rows.length,1,field+" max 数字应合法");
      assert.strictEqual(okNum.rows[0][field],max);
      const okBelow=c.parseCompetitorImport(JSON.stringify([{...comp,[field]:max-1}]),"json");
      assert.strictEqual(okBelow.rows.length,1);
      for(const bad of [String(max+1).slice(0,16),String(max+2),"9007199254740992","9007199254740993","9999999999999999",1e21]){
        const r=c.parseCompetitorImport(JSON.stringify([{...comp,[field]:bad}]),"json");
        assert.strictEqual(r.rows.length,0,field+" "+bad);
        assert.match(r.errors[0],new RegExp(label));
      }
      // JSON 数字 9007199254740993 解析后为 9007199254740992（非安全整数）→ 拒绝
      const numOver=c.parseCompetitorImport(JSON.stringify([{...comp,[field]:9007199254740993}]),"json");
      assert.strictEqual(numOver.rows.length,0);assert.match(numOver.errors[0],new RegExp(label));
    }
    const csvGood=csvOf(line({sales:"9007199254740991",ratingCount:"9007199254740991"}));
    const rg=c.parseCompetitorImport(csvGood,"csv");
    assert.strictEqual(rg.errors.length,0,JSON.stringify(rg.errors));
    assert.strictEqual(rg.rows[0].sales,max);assert.strictEqual(rg.rows[0].ratingCount,max);
    const rb=c.parseCompetitorImport(csvOf(line({sales:"9007199254740993"})),"csv");
    assert.strictEqual(rb.rows.length,0);assert.match(rb.errors[0],/销量/);
  });
  t("A26 计数拒绝 1e-500 下溢，显式零与精确零可用",()=>{
    for(const field of ["sales","ratingCount"]){
      const label=field==="sales"?/销量/:/评分数/;
      for(const bad of ["1e-500","1e-400","5e-324","1e-5","1.5"]){
        const r=c.parseCompetitorImport(JSON.stringify([{...comp,[field]:bad}]),"json");
        assert.strictEqual(r.rows.length,0,field+" "+bad);
        assert.match(r.errors[0],label);
      }
      for(const zero of ["0","0.0","0e-500",0]){
        const r=c.parseCompetitorImport(JSON.stringify([{...comp,[field]:zero}]),"json");
        assert.strictEqual(r.rows.length,1,field+" zero "+zero);
        assert.strictEqual(r.rows[0][field],0);
      }
    }
    assert.strictEqual(c.parseCountValue("1e-500"),null);
    assert.strictEqual(c.parseCountValue("0e-500"),0);
    assert.strictEqual(c.parseCountValue("1.5"),null);
    assert.strictEqual(c.parseCountValue("1.5e1"),15);
    assert.strictEqual(c.parseCountValue("1e3"),1000);
    assert.strictEqual(c.parseCountValue("1e400"),null);
    assert.strictEqual(c.parseCountValue("0x10"),null);
    assert.strictEqual(c.parseCountValue(""),undefined);
  });
  t("A27 商品保存与备份恢复共用计数校验，小数计数拒绝、空值待补与评分 4.5 合法",()=>{
    const s=c.defaultState();
    const base={id:"NEW1",name:"测试商品",marketId:"us",price:10};
    for(const [field,label] of [["sales30","销量"],["ratingCount","评分数"],["competitorCount","竞品数"]]){
      for(const bad of [1.2,"1.2","1e-500","9007199254740993","0x10","1e2.5"]){
        const r=c.saveProductRecord(s,{...base,[field]:bad},null,"demo");
        assert.strictEqual(r.ok,false,field+" "+bad);
        assert.match(r.message,new RegExp(label));
      }
      const okMax=c.saveProductRecord(s,{...base,id:"MAX-"+field,[field]:"9007199254740991"});
      assert.strictEqual(okMax.ok,true,JSON.stringify(okMax));
      assert.strictEqual(okMax.product[field],9007199254740991);
      const okZero=c.saveProductRecord(s,{...base,id:"ZERO-"+field,[field]:0});
      assert.strictEqual(okZero.ok,true,JSON.stringify(okZero));
    }
    const empty=c.saveProductRecord(s,{...base,id:"EMPTY",sales30:null,ratingCount:"",rating:4.5,demandScore:"88.5"});
    assert.strictEqual(empty.ok,true,JSON.stringify(empty));
    assert.strictEqual(empty.product.sales30,null);assert.strictEqual(empty.product.ratingCount,null);assert.strictEqual(empty.product.competitorCount,null);
    assert.strictEqual(empty.product.rating,4.5);assert.strictEqual(empty.product.demandScore,88.5);
    for(const patch of [{sales30:1.2},{ratingCount:1.2},{competitorCount:1.2},{sales30:9007199254740992},{ratingCount:9007199254740992},{competitorCount:"1e-500"}]){
      const next=JSON.parse(JSON.stringify(c.defaultState()));
      Object.assign(next.sources.demo.products[0],patch);
      const st=storageFor(c.defaultState());
      const r=c.restoreState(JSON.stringify(next),c.defaultState(),st,when);
      assert.strictEqual(r.ok,false,JSON.stringify(patch));
      assert.strictEqual(st.writes.length,0);
    }
    const goodNext=JSON.parse(JSON.stringify(c.defaultState()));
    goodNext.sources.demo.products[0].rating=4.5;goodNext.sources.demo.products[0].sales30=null;
    const goodRestore=c.restoreState(JSON.stringify(goodNext),c.defaultState(),storageFor(c.defaultState()),when);
    assert.strictEqual(goodRestore.ok,true,goodRestore.message);
  });
  t("A28 竞品商品编号首尾去空格并保留内部空格与前导零，旧键冲突先提示",()=>{
    const r=c.parseCompetitorImport(JSON.stringify([{...comp,productId:"  00A B  "}]),"json");
    assert.strictEqual(r.errors.length,0,JSON.stringify(r.errors));
    assert.strictEqual(r.rows[0].productId,"00A B");
    for(const text of ["商品 ID","productId","商品编号","product_id"]){}
    const s=c.defaultState();
    const first=c.importCompetitors(s,JSON.stringify([{...comp,store:"店A",productId:" a ",price:10}]),"json");
    assert.strictEqual(first.rows[0].productId,"a");assert.strictEqual(first.added,1);
    const again=c.importCompetitors(s,JSON.stringify([{...comp,store:"店A",productId:"a",price:11}]),"json");
    assert.deepStrictEqual([again.added,again.updated],[0,1],"带空格的 a 与 a 归一到同一记录");
    assert.strictEqual(s.sources.imported.competitors.length,1);
    assert.strictEqual(s.sources.imported.competitors[0].price,11);
    assert.strictEqual(c.compKey({...comp,store:"店A",productId:" a "}),c.compKey({...comp,store:"店A",productId:"a"}));
    assert.notStrictEqual(c.compKey({...comp,store:"店A",productId:"a"}),c.compKey({...comp,store:"店A",productId:"A"}));
    // 历史旧记录带首尾空格：新导入去空格后同键 → 先提示冲突，不覆盖旧记录
    const legacyState=c.defaultState();
    legacyState.sources.imported.competitors=[{...comp,store:"店A",productId:"OLD ",price:10,title:"旧记录"}];
    const conflict=c.importCompetitors(legacyState,JSON.stringify([{...comp,store:"店A",productId:"OLD",price:20,title:"新记录"}]),"json");
    assert.deepStrictEqual([conflict.conflicts,conflict.merged,conflict.added,conflict.updated],[1,0,0,0]);
    assert(conflict.errors.some(e=>e.includes("首尾空格")&&e.includes("OLD ")),JSON.stringify(conflict.errors));
    assert.strictEqual(legacyState.sources.imported.competitors.length,1);
    assert.strictEqual(legacyState.sources.imported.competitors[0].title,"旧记录");
  });
  t("A29 存储配额不足时持续显示仅内存保存提示，不被成功 toast 覆盖",()=>{
    const s=c.defaultState(),before=JSON.stringify(s),data=new Map([[key,JSON.stringify(s)]]),writes=[];
    let failing=false;
    const storage={writes,getItem:k=>data.get(k)??null,setItem(k,v){writes.push(k);if(failing)throw new Error("存储空间不足");data.set(k,v)}};
    const {element}=reviewPage(s,undefined,storage);
    const bootWrites=writes.length;
    assert.strictEqual(element("#memoryWarn").hidden,true,"初始本地存储正常时不显示内存提示");
    failing=true;
    element("#addProduct").onclick();
    element("#pn").value="配额测试";element("#pi").value="QUOTA1";element("#pm").value="us";element("#pp").value="10";
    element("#modalConfirm").onclick();
    assert(storage.writes.length>bootWrites,"保存时必须尝试写入存储（配额不足抛错）");
    assert.strictEqual(element("#memoryWarn").hidden,false);
    assert.match(element("#memoryWarn").innerHTML,/仅内存保存/);
    assert.match(element("#memoryWarn").innerHTML,/导出状态 JSON 备份/);
    assert.match(element("#toast").textContent,/仅内存保存/);
    assert.doesNotMatch(element("#toast").textContent,/商品已新增/);
    // 后续保存类操作的成功提示不能覆盖内存保存提醒
    element("#weightDemand").value="40";element("#weightCompetition").value="30";element("#weightLogistics").value="30";
    element("#applyWeights").onclick();
    assert.match(element("#toast").textContent,/仅内存保存/);
    assert.strictEqual(element("#memoryWarn").hidden,false);
    // 内存中的修改仍然生效（仅未落盘）：QUOTA1 此刻尚未写入存储，恢复保存后再核对
    assert.strictEqual(JSON.parse(storage.getItem(key)).sources.demo.products.some(p=>p.id==="QUOTA1"),false);
    // 存储恢复正常后再次保存成功，横幅消失且 toast 恢复普通成功提示
    failing=false;
    element("#addProduct").onclick();
    element("#pn").value="恢复后";element("#pi").value="QUOTA2";element("#pm").value="us";element("#pp").value="10";
    element("#modalConfirm").onclick();
    assert.strictEqual(element("#memoryWarn").hidden,true);
    assert.match(element("#toast").textContent,/商品已新增/);
    assert.notStrictEqual(storage.getItem(key),before);
    const saved=JSON.parse(storage.getItem(key));
    assert.strictEqual(saved.sources.demo.products.some(p=>p.id==="QUOTA1"),true,"仅内存保存的商品在存储恢复后一并落盘");
    assert.strictEqual(saved.sources.demo.products.some(p=>p.id==="QUOTA2"),true);
  });
  t("A30 超限文件在读取前拦截且不改动当前数据，错误首屏 20 条并可查看完整明细",()=>{
    const err=c.fileSizeError({size:c.MAX_IMPORT_BYTES+1},"竞品文件");
    assert.match(err,/过大/);assert.match(err,/未读取也未改动当前数据/);
    assert.strictEqual(c.fileSizeError({size:c.MAX_IMPORT_BYTES},"竞品文件"),"");
    const errors=Array.from({length:35},(_,i)=>"第 "+(i+1)+" 行无效：销量");
    const h=c.errorDetailsHtml(errors);
    assert.strictEqual((h.match(/<div>· /g)||[]).length,20,"首屏仅显示前 20 条");
    assert.match(h,/<details>/);
    assert.match(h,/查看全部 35 条完整明细/);
    assert.match(h,/第 35 行无效/);
    assert(!c.errorDetailsHtml(errors.slice(0,5)).includes("<details>"));
    const evil=c.errorDetailsHtml(["<img src=x onerror=1>"]);
    assert(!evil.includes("<img"));assert(evil.includes("&lt;img"));
    // 导入 UI：超限文件不进入 FileReader（vm 内未定义 FileReader，若读取会抛错），且状态不变
    const s=c.defaultState(),{element,storage}=reviewPage(s),bootWrites=storage.writes.length;
    assert.strictEqual(vm.runInNewContext("typeof FileReader"),"undefined");
    const input=element("#competitorFile");
    input.files=[{name:"big.json",size:c.MAX_IMPORT_BYTES+1,type:"application/json"}];
    input.onchange();
    assert.match(element("#importMsg").innerHTML,/过大/);
    assert.match(element("#importMsg").innerHTML,/未读取也未改动当前数据/);
    assert.match(element("#toast").textContent,/过大/);
    assert.strictEqual(storage.writes.length,bootWrites,"超限导入不得触发任何存储写入");
    assert.strictEqual(s.sources.imported.competitors.length,0);
    assert.strictEqual(input.value,"");
    // 恢复 UI：超限备份文件同样在读取前拦截
    const backupInput=element("#stateFile");
    backupInput.files=[{name:"big-backup.json",size:c.MAX_IMPORT_BYTES+1,type:"application/json"}];
    backupInput.onchange();
    assert.match(element("#toast").textContent,/状态备份文件过大/);
    assert.strictEqual(storage.writes.length,bootWrites,"超限恢复不得触发任何存储写入");
  });
}

  t("A26 复验 JSON 裸数字先保留原文：1e-500 与 1.00000000000000001 报行错不写入",()=>{
    const rawObj=(field,raw,base)=>{const o={...comp,...(base||{})};delete o[field];return JSON.stringify(o).slice(0,-1)+","+JSON.stringify(field)+":"+raw+"}"};
    const withRaw=(field,raw,base)=>"["+rawObj(field,raw,base)+"]";
    const safe=9007199254740991;
    for(const field of ["sales","ratingCount"]){
      const label=field==="sales"?/销量/:/评分数/;
      for(const raw of ["1e-500","1.00000000000000001"]){
        const text=withRaw(field,raw);
        assert(text.includes(JSON.stringify(field)+":"+raw),"用例必须保持裸数字写法："+text);
        // 普通导入与矩阵导入两条路径：两个异常裸数都要报行错且不产出记录
        for(const forMatrix of [false,true]){
          const r=c.parseCompetitorImport(text,"json",forMatrix,c.defaultState().markets);
          assert.strictEqual(r.rows.length,0,field+" "+raw+" 不得写入");
          assert.strictEqual(r.errors.length,1,JSON.stringify(r.errors));
          assert(label.test(r.errors[0])&&/第 1 行无效/.test(r.errors[0]),JSON.stringify(r.errors));
        }
        // 普通导入状态路径：同键覆盖行与新键行都报行错，不新增、不覆盖、不改动已有竞品
        const s=c.defaultState();
        c.importCompetitors(s,withRaw("sales","7",{store:"旧店",productId:"OLD1",title:"旧标题",ratingCount:"8"}),"json");
        const before=JSON.stringify(s.sources.imported.competitors);
        const pair="["+rawObj(field,raw,{store:"旧店",productId:"OLD1",title:"新标题"})+","+rawObj(field,raw,{store:"新店",productId:"NEW1"})+"\n]";
        const r=c.importCompetitors(s,pair,"json");
        assert.strictEqual(r.rows.length,0,field+" "+raw);
        assert.deepStrictEqual([r.added,r.updated,r.conflicts,r.merged],[0,0,0,0],field+" "+raw);
        assert.strictEqual(r.skipped,2);
        assert.strictEqual(r.errors.length,2);
        assert(r.errors.every(e=>label.test(e)&&/第 \d+ 行无效/.test(e)),JSON.stringify(r.errors));
        assert.strictEqual(JSON.stringify(s.sources.imported.competitors),before,"异常裸数不得改动已有竞品："+field+" "+raw);
      }
      // 合法裸数字 0、1、1.0（及 0.0、1e3、安全整数）仍按原值通过普通与矩阵两条路径
      for(const [raw,expect] of [[0,0],[1,1],["1.0",1],["0.0",0],["1e3",1000],[String(safe),safe]]){
        for(const forMatrix of [false,true]){
          const r=c.parseCompetitorImport(withRaw(field,raw),"json",forMatrix,c.defaultState().markets);
          assert.strictEqual(r.errors.length,0,field+" "+raw+" 矩阵="+forMatrix+" "+JSON.stringify(r.errors));
          assert.strictEqual(r.rows.length,1);
          assert.strictEqual(r.rows[0][field],expect,field+" "+raw);
        }
      }
    }
    // 合法值写入状态仍正常（新增 1 条）
    const s=c.defaultState();
    const ok=c.importCompetitors(s,withRaw("sales","1.0",{productId:"OK1"}),"json");
    assert.deepStrictEqual([ok.added,ok.skipped,ok.rows[0].sales],[1,0,1]);
    // 矩阵 UI：异常裸数不写入、原矩阵保留，并提示对应字段的行错
    const {element,storage}=reviewPage(),input=element("#mxImportText"),button=element("#mxImportBtn");
    input.value=JSON.stringify([{...comp,title:"矩阵底样"}]);button.onclick();
    const saved=storage.getItem(key+"-tools");
    for(const [field,raw,label] of [["sales","1e-500",/销量/],["sales","1.00000000000000001",/销量/],["ratingCount","1e-500",/评分数/],["ratingCount","1.00000000000000001",/评分数/]]){
      input.value=withRaw(field,raw);button.onclick();
      assert.match(element("#mxImportMsg").innerHTML,/未导入，已保留原矩阵[^]*第 1 行无效/);
      assert.match(element("#mxImportMsg").innerHTML,label);
      assert.strictEqual(storage.getItem(key+"-tools"),saved,field+" "+raw+" 不得改写已保存矩阵");
    }
  });
  t("A26 复验 无 context.source 的旧浏览器回退扫描仍保留裸数字原文",()=>{
    const realParse=JSON.parse,rawObj=(field,raw,base)=>{const o={...comp,...(base||{})};delete o[field];return JSON.stringify(o).slice(0,-1)+","+JSON.stringify(field)+":"+raw+"}"};
    const withRaw=(field,raw,base)=>"["+rawObj(field,raw,base)+"]";
    // 模拟旧引擎：reviver 只收到 key、value 两个参数，第三参恒为 undefined
    JSON.parse=function(text,reviver){return typeof reviver==="function"?realParse(text,function(k,v){return reviver(k,v,undefined)}):realParse(text)};
    try{
      for(const field of ["sales","ratingCount"]){
        const label=field==="sales"?/销量/:/评分数/;
        for(const raw of ["1e-500","1.00000000000000001"]){
          for(const forMatrix of [false,true]){
            const r=c.parseCompetitorImport(withRaw(field,raw),"json",forMatrix,c.defaultState().markets);
            assert.strictEqual(r.rows.length,0,"回退 "+field+" "+raw+" 矩阵="+forMatrix);
            assert(r.errors.length===1&&label.test(r.errors[0])&&/第 1 行无效/.test(r.errors[0]),JSON.stringify(r.errors));
          }
        }
        for(const [raw,expect] of [[0,0],[1,1],["1.0",1],[String(9007199254740991),9007199254740991]]){
          const r=c.parseCompetitorImport(withRaw(field,raw),"json",false,c.defaultState().markets);
          assert.strictEqual(r.errors.length,0,field+" "+raw+" "+JSON.stringify(r.errors));
          assert.strictEqual(r.rows.length,1);assert.strictEqual(r.rows[0][field],expect);
        }
      }
      // 非业务数字、带转义引号与冒号的字符串、别名键各自按原语义处理，不被回退扫描误改
      const mixed='[{"market":"us","store":"店","productId":"M1","title":"含 \\"sales\\":1e-500 文本","price":12,"sales":3,"rating":4.5,"ratingCount":2,"weightKg":0.5,"source":"手工","captureTime":"2026-12-27","notes":"x","extra":{"num":1e-500}}]';
      const ok=c.parseCompetitorImport(mixed,"json",false,c.defaultState().markets);
      assert.strictEqual(ok.errors.length,0,JSON.stringify(ok.errors));assert.strictEqual(ok.rows.length,1);
      assert.strictEqual(ok.rows[0].title,'含 "sales":1e-500 文本');assert.strictEqual(ok.rows[0].weightKg,0.5);
      assert.strictEqual(ok.rows[0].sales,3);
      const alias=c.parseCompetitorImport('[{"market":"us","store":"店","productId":"A1","title":"别名","price":12,"销量":1e-500,"rating":4.5,"评分数":2,"weightKg":0.5,"source":"手工","captureTime":"2026-12-27"}]',"json",false,c.defaultState().markets);
      assert.strictEqual(alias.rows.length,0);assert.match(alias.errors[0],/销量/);
      const top=c.parseCompetitorImport(JSON.stringify({markets:c.defaultState().markets.slice(0,1),competitors:[comp]}),"json",false,c.defaultState().markets);
      assert.strictEqual(top.errors.length,0,JSON.stringify(top.errors));assert.strictEqual(top.rows.length,1);
      // 普通导入入口走同一回退路径：合法行照常入库、异常裸数行不写入
      const s=c.defaultState();
      const imported=c.importCompetitors(s,withRaw("ratingCount","1.00000000000000001",{productId:"FB1"}),"json");
      assert.deepStrictEqual([imported.added,imported.skipped,s.sources.imported.competitors.length],[0,1,0]);
    }finally{JSON.parse=realParse}
  });
// R3：只给需要读取本地文件的用例提供 FileReader，沿用实际的恢复、保存和下载事件。
function filePage(state,tools,storage,confirm){
  return reviewPage(state,tools,storage,{confirm,FileReader:class{
    readAsText(file,encoding){assert.strictEqual(encoding,"UTF-8");this.result=file.content;this.onload()}
  }})
}
function loadJsonFile(page,selector,content){
  const input=page.element(selector);
  input.files=[{name:"local.json",size:Buffer.byteLength(content),content}];input.onchange()
}
t("R3-P1-01 换币恢复后立即及刷新均禁导出，合法重导解除隔离",()=>{
  const before=c.defaultState(),next=c.defaultState(),old={name:"oldUSD",market:" US ",price:12};
  next.markets.find(m=>m.id==="us").currency="JPY";
  const page=filePage(before,{matrix:{rows:[old]}});
  page.element("#mxExport").onclick();assert.match(page.downloads.pop().text,/"币种","USD"/);
  loadJsonFile(page,"#stateFile",JSON.stringify(next));
  const {storage}=page;
  assert.strictEqual(JSON.parse(storage.getItem(key)).markets.find(m=>m.id==="us").currency,"JPY");
  function blocked(p){
    p.element("#mxExport").onclick();assert.strictEqual(p.downloads.length,0);
    assert.match(p.element("#mxTable").innerHTML,/冲突.*重新导入/);
    const rows=JSON.parse(storage.getItem(key+"-tools")).matrix.rows;
    assert.deepStrictEqual([rows[0].currency,rows[0].price,rows[0].marketConflict],["USD",12,true]);
    assert.strictEqual(c.scoreMatrix(rows,next.markets).metrics.length,0)
  }
  blocked(page);
  const reload=filePage(undefined,undefined,storage);blocked(reload);
  reload.element("#mxImportText").value=JSON.stringify([{...comp,currency:"JPY",price:1500}]);
  reload.element("#mxImportBtn").onclick();reload.element("#mxExport").onclick();
  assert.strictEqual(reload.downloads.length,1);assert.match(reload.downloads[0].text,/"币种","JPY"/);
  assert.match(reload.downloads[0].text,/价格优势（原始值）",1500/);assert.doesNotMatch(reload.downloads[0].text,/oldUSD/);
  assert.strictEqual(JSON.parse(storage.getItem(key+"-tools")).matrix.rows[0].marketConflict,undefined)
});
t("R3-P1-01 原币种先补齐，市场消失后重建仍隔离，纯手填不受影响",()=>{
  const s=c.defaultState(),store=storageFor(s),next=c.defaultState();
  const tools={matrix:{rows:[{market:"US",price:12},{name:"手填",price:9}]},title:{text:"原文"}};
  store.setItem(key+"-tools",JSON.stringify(tools));
  const read=()=>JSON.parse(store.getItem(key+"-tools"));
  const same=c.restoreState(JSON.stringify(s),s,store,when);assert(same.ok,same.message);
  assert.strictEqual(read().matrix.rows[0].currency,"USD");assert(!read().matrix.rows[0].marketConflict);
  next.markets=next.markets.filter(m=>m.id!=="us");next.sources.demo.products=[];
  const removed=c.restoreState(JSON.stringify(next),same.state,store,when);assert(removed.ok,removed.message);
  assert.strictEqual(read().matrix.rows[0].marketConflict,true);
  assert(c.restoreState(JSON.stringify(s),removed.state,store,when).ok);
  assert.strictEqual(c.scoreMatrix([read().matrix.rows[0]],s.markets).ok,false);
  assert.deepStrictEqual(read().matrix.rows[1],tools.matrix.rows[1]);assert.deepStrictEqual(read().title,tools.title)
});
t("R3-P1-01 隔离写入或主档写入失败时保留原矩阵和原状态",()=>{
  const s=c.defaultState(),next=c.defaultState(),raw=JSON.stringify({matrix:{rows:[{market:"us",price:12}]}});
  next.markets[0].currency="JPY";
  for(const failAt of [3,4]){
    const store=storageFor(s,failAt);store.setItem(key+"-tools",raw);
    const r=c.restoreState(JSON.stringify(next),s,store,when);
    assert.strictEqual(r.ok,false);assert.match(r.message,/失败/);
    assert.strictEqual(store.getItem(key),JSON.stringify(s));assert.strictEqual(store.getItem(key+"-tools"),raw)
  }
});
t("R3-P1-02 JSON 同名键整批拒绝，竞品和矩阵零写入",()=>{
  const s=c.defaultState();c.importCompetitors(s,JSON.stringify([comp]),"json");
  const good=JSON.stringify({...comp,productId:"new"}),target=JSON.stringify({...comp,price:1500,currency:"USD"});
  const page=filePage(s,{matrix:{rows:[comp]}}),count=page.storage.writes.length,before=JSON.stringify(s);
  for(const [field,first] of [["currency","JPY"],["market","jp"],["price",12],["productId","other"],["sales",3],["curr\\u0065ncy","JPY"]]){
    const file="["+good+',{ "'+field+'":'+JSON.stringify(first)+","+target.slice(1)+"]";
    const r=c.importCompetitors(s,file,"json");
    assert.deepStrictEqual([r.rows.length,r.added,r.updated,r.merged],[0,0,0,0],field);
    assert.match(r.errors[0],/字段重复/);assert(r.errors[0].includes(field.replace("\\u0065","e")));
    assert.strictEqual(JSON.stringify(s),before);
    loadJsonFile(page,"#competitorFile",file);assert.match(page.element("#importMsg").innerHTML,/字段重复/);
    page.element("#mxImportText").value=file;page.element("#mxImportBtn").onclick();
    assert.match(page.element("#mxImportMsg").innerHTML,/未导入.*字段重复/);assert.strictEqual(page.storage.writes.length,count)
  }
  assert.strictEqual(c.top10Concentration(s.sources.imported.competitors,"us",s.markets).prices.p50,12)
});
t("R3-P1-02 嵌套重复键和备份重复 ID 拒绝，转义文本和不同对象同键合法",()=>{
  const s=c.defaultState(),store=storageFor(s),raw=JSON.stringify(s);
  for(const [name,source,repeated] of [["id",'"id":"us"','"id":"jp","id":"us"'],["currency",'"currency":"USD"','"currency":"JPY","currency":"USD"'],["price",'"price":89','"pr\\u0069ce":10,"price":89']]){
    const file=raw.replace(source,repeated);assert.notStrictEqual(file,raw);
    const r=c.restoreState(file,s,store,when);assert.strictEqual(r.ok,false);assert.match(r.message,/字段重复/);assert(r.message.includes(name))
  }
  assert.strictEqual(store.writes.length,0);
  const row=JSON.stringify(comp);
  for(const file of ['{"markets":[{"id":"jp","id":"us","currency":"USD"}],"competitors":['+row+']}',
      '{"currency":"JPY","currency":"USD","competitors":['+row+']}',
      '[{"extra":[{"a":1,"a":2}],'+row.slice(1)+']']){
    const r=c.parseCompetitorImport(file,"json",false,s.markets);
    assert.strictEqual(r.rows.length,0);assert.match(r.errors[0],/字段重复/)
  }
  const title='说明 "price":1, "price":2 } { \\"currency" : 7',extra=[{price:1},{price:2}];
  const r=c.parseCompetitorImport(JSON.stringify([{...comp,title,extra},{...comp,productId:"second"}]),"json",false,s.markets);
  assert.strictEqual(r.errors.length,0);assert.strictEqual(r.rows.length,2);assert.strictEqual(r.rows[0].title,title)
});
t("R3-P1-02 本机旧档和工具缓存遇重名键时保留原文，禁止沿用末值",()=>{
  const s=c.defaultState(),store=storageFor(s);
  const raw=JSON.stringify(s).replace('"id":"us"','"id":"jp","id":"us"');store.setItem(key,raw);
  const session=c.openSession({localStorage:store},when);
  assert.strictEqual(session.quarantineRaw,raw);assert.match(session.marketIssues[0].reason,/字段重复/);
  const cache='{"matrix":{"rows":[{"market":"us","price":1500,"currency":"JPY","currency":"USD"}]}}';
  const other=storageFor(s);other.setItem(key+"-tools",cache);
  const page=reviewPage(s,undefined,other);
  page.element("#mxExport").onclick();assert.strictEqual(page.downloads.length,0);assert.match(page.element("#mxTable").innerHTML,/重新导入/);
  assert(other.writes.some(k=>k.startsWith(key+"-tools-broken-")&&other.getItem(k)===cache));
  const reload=reviewPage(s,undefined,other);reload.element("#mxExport").onclick();assert.strictEqual(reload.downloads.length,0)
});
t("R3-P1-03 旧档币种别名先校验再去重，统计和报告只用美元 12",()=>{
  for(const extra of [{Currency:"JPY"},{CURRENCY:"JPY"},{币种:"JPY"},{currency:"USD",币种:"JPY"},
      {Currency:"USD",CURRENCY:"USD"},{Currency:null},{币种:["USD"]},{Currency:"未知"},{市场:"jp"}]){
    const s=c.defaultState();s.sources.demo.competitors=[comp,{...comp,market:"US",price:1500,...extra}];
    const store=storageFor(s),session=c.openSession({localStorage:store},when),state=session.state,rows=state.sources.demo.competitors;
    assert.deepStrictEqual(Array.from(rows,x=>x.price),[12],JSON.stringify(extra));
    assert.match(session.marketIssues[0].reason,/市场|币种/);assert.strictEqual(session.quarantineRaw,JSON.stringify(s));
    const q=c.top10Concentration(rows,"us",state.markets).prices;assert.deepStrictEqual([q.p25,q.p50,q.p75],[12,12,12]);
    const report=c.buildSelectionReport({products:state.sources.demo.products.slice(0,1),competitors:rows,markets:state.markets});
    assert.match(report.csv,/,12,12,12,/);assert.match(report.html,/P50 12/);assert.doesNotMatch(report.csv,/1500/)
  }
});
t("R3-P1-03 旧档与矩阵共用市场币种别名，合法单别名保留，冲突禁导出",()=>{
  const s=c.defaultState(),row={...comp," 市场 ":" Us "," Currency ":" usd "};delete row.market;
  s.sources.imported.competitors=[row];
  const state=c.migrateState(s),good=state.sources.imported.competitors[0];
  assert.deepStrictEqual([good.market,good.currency,good.price],["us","USD",12]);
  const page=reviewPage(s,{matrix:{rows:[row]}});page.element("#mxExport").onclick();
  assert.match(page.downloads[0].text,/"市场","us"[\s\S]*"币种","USD"/);
  for(const extra of [{币种:"JPY"},{Currency:"JPY"},{currency:"USD",CURRENCY:"JPY"},{市场:"jp"}]){
    assert.strictEqual(c.scoreMatrix([{...comp,...extra}],s.markets).ok,false);
    assert.strictEqual(c.top10Concentration([{...comp,...extra}],"us",s.markets).prices.p50,null);
    const bad=reviewPage(s,{matrix:{rows:[{...comp,...extra}]}});
    bad.element("#mxExport").onclick();assert.strictEqual(bad.downloads.length,0);
    assert.match(bad.element("#mxTable").innerHTML,/币种|市场/)
  }
});
t("R3-P2-01 百分号前的型号完整保留，独立 100% 仍剔除",()=>{
  for(const model of ["X100","AX100","VX100","1100","100.5"]){
    const title=model+"% waterproof";
    assert.deepStrictEqual(Array.from(c.findBannedWords(title,"xiaohongshu")),[],title);
    const r=c.optimizeTitle(title+" 100%","xiaohongshu");
    assert.deepStrictEqual(Array.from(r.keywords),[model.toLowerCase(),"waterproof"]);
    assert.deepStrictEqual(Array.from(r.blocked,x=>x.word),["100%"])
  }
  assert.deepStrictEqual(Array.from(c.optimizeTitle("100% waterproof","xiaohongshu").keywords),["waterproof"])
});
t("R3-P2-02 残缺重复配置保留唯一有效市场，来源不明记录单独隔离",()=>{
  for(const bad of [{id:"US"},{id:" US ",currency:"JPY"}]){
    const s=c.defaultState();s.markets.unshift(bad);
    const original=s.sources.demo.products[0];s.sources.demo.products.push({...original,id:"confirmed",currency:"USD"});
    c.ensureTodaySnapshot(s,"demo",when);
    s.sources.imported.competitors=[{...comp,Currency:"USD"},{...comp,market:"US",price:1500},{...comp,market:"jp",price:1800}];
    const store=storageFor(s),session=c.openSession({localStorage:store},when),state=session.state;
    assert.strictEqual(state.markets.length,8);assert.deepStrictEqual(Array.from(state.markets.filter(m=>m.id==="us"),m=>m.currency),["USD"]);
    assert.strictEqual(session.quarantineRaw,JSON.stringify(s));
    assert(session.marketIssues.some(x=>x.reason.includes("市场名称")));assert(session.marketIssues.some(x=>/币种.*隔离|隔离.*币种/.test(x.reason)));
    assert.deepStrictEqual(Array.from(state.sources.imported.competitors,x=>[x.market,x.price]),[["us",12],["jp",1800]]);
    for(const [list,field] of [[state.sources.demo.products,"id"],[state.sources.demo.snapshots,"productId"]]){
      assert(!list.some(x=>x[field]===original.id));assert(list.some(x=>x[field]==="confirmed"))
    }
    const page=reviewPage(s,{matrix:{rows:[{market:"US",price:1500}]}});
    page.element("#mxExport").onclick();assert.strictEqual(page.downloads.length,0);
    assert.strictEqual(JSON.parse(page.storage.getItem(key+"-tools")).matrix.rows[0].marketConflict,true)
  }
  const same=c.defaultState();same.markets.push({id:"US",currency:"usd"});same.sources.demo.competitors=[comp];
  const result=c.migrateStateWithReport(same);assert.strictEqual(result.droppedMarkets.length,1);
  assert.strictEqual(result.state.sources.demo.products.length,4);assert.strictEqual(result.state.sources.demo.competitors[0].price,12)
});
t("R3-P2-03 隔离原档跨快照、刷新和恢复可下载，与恢复前备份分开",()=>{
  const s=c.defaultState();s.markets.push({...s.markets[0],id:"US",currency:"JPY"});
  const raw=JSON.stringify(s,null,2),store=storageFor(s);store.setItem(key,raw);
  const first=filePage(undefined,undefined,store);first.element("#recordSnapshot").onclick();
  const saved=store.getItem(key);assert.notStrictEqual(saved,raw);
  function verify(page){
    page.element("#overviewPeriod").onchange();
    assert.match(page.element("#overviewConclusion").innerHTML,/下载隔离前存档/);
    page.element("#downloadQuarantine").onclick();const file=page.downloads.pop();
    assert.match(file.name,/before-quarantine/);assert.strictEqual(file.text,raw)
  }
  const reload=filePage(undefined,undefined,store);verify(reload);
  const next=c.defaultState();next.settings.weights={demand:10,competition:0,logistics:90};
  loadJsonFile(reload,"#stateFile",JSON.stringify(next));assert.strictEqual(JSON.parse(store.getItem(key)).settings.weights.logistics,90);
  verify(reload);reload.element("#exportPrevious").onclick();const previous=reload.downloads.pop();
  assert.match(previous.name,/before-restore/);assert.deepStrictEqual(JSON.parse(previous.text),JSON.parse(saved));
  verify(filePage(undefined,undefined,store))
});
t("R3-P2-03 旧版无索引时找回最近隔离原档，跳过损坏文件和普通备份",()=>{
  const s=c.defaultState(),store=storageFor(s),prefix=key+"-broken-";
  s.markets.push({...s.markets[0],id:"US",currency:"JPY"});
  store.setItem(prefix+"10",JSON.stringify(s));s.sources.demo.competitors=[comp];
  const latest=JSON.stringify(s,null,2);store.setItem(prefix+"20",latest);
  store.setItem(prefix+"30","{bad");store.setItem(key+"-before-restore",JSON.stringify(c.defaultState()));
  const page=reviewPage(undefined,undefined,store);
  page.element("#downloadQuarantine").onclick();assert.strictEqual(page.downloads[0].text,latest);
  assert.deepStrictEqual(JSON.parse(store.getItem(key+"-quarantine")),{time:20,key:prefix+"20"});
  assert.strictEqual(store.getItem(prefix+"30"),"{bad")
});
t("R3-P2-03 仅确认后清除隔离原档，保留当前存档和恢复前备份",()=>{
  const s=c.defaultState();s.sources.demo.competitors=[{...comp,currency:"JPY"}];
  const store=storageFor(s);store.setItem(key+"-before-restore","previous");
  let allow=false,asked=0;
  const page=filePage(undefined,undefined,store,()=>{asked++;return allow});
  page.element("#recordSnapshot").onclick();const saved=store.getItem(key);
  const original=store.writes.find(k=>k.startsWith(key+"-broken-"));assert(original);
  page.element("#clearQuarantine").onclick();assert.strictEqual(asked,1);assert.strictEqual(store.getItem(original),JSON.stringify(s));
  allow=true;page.element("#clearQuarantine").onclick();assert.strictEqual(asked,2);assert.strictEqual(store.getItem(original),null);
  assert.strictEqual(store.getItem(key),saved);assert.strictEqual(store.getItem(key+"-before-restore"),"previous");
  assert.doesNotMatch(reviewPage(undefined,undefined,store).element("#overviewConclusion").innerHTML,/下载隔离前存档/)
});

// v3.4：调用生产代码和现有页面替身，覆盖计算、导出和当前来源切换。
const pricingItem=Object.freeze({...ruleCompleteProduct(),id:"S1",name:"收纳箱",marketId:m.id,purchasePrice:50,demandScore:90,competitorCount:4});
function bandRows(prices,market=m.id,currency=m.currency){
  return prices.map((price,i)=>({...comp,market,currency,price,productId:"C"+i}))
}
t("M1 默认 6×5 逐格对账",()=>{
  const grid=c.profitSensitivityMatrix(pricingItem,m);
  assert.strictEqual(grid.ok,true);
  assert.deepStrictEqual(Array.from(grid.rows,r=>r.change),[-10,-6,-2,2,6,10]);
  assert.deepStrictEqual(Array.from(grid.columns,x=>x.purchasePrice),[45,47.5,50,52.5,55]);
  assert.deepStrictEqual(Array.from(grid.rows,r=>r.price),[90,94,98,102,106,110]);
  assert.strictEqual(grid.rows[0].cells[0].netProfit,27);
  assert.strictEqual(grid.rows[0].cells[0].marginPct,30);
  assert.strictEqual(grid.rows[5].cells[4].netProfit,33);
  for(const row of grid.rows){
    assert.strictEqual(row.cells.length,5);
    row.cells.forEach((cell,i)=>{
      const pr=c.calculateProfit({...pricingItem,market:m,price:row.price,purchasePrice:grid.columns[i].purchasePrice});
      assert.strictEqual(cell.netMargin,pr.netMargin);assert.strictEqual(cell.netProfit,pr.netProfit);
    })
  }
});
t("M2 自定义档位与反向汇率物流",()=>{
  const market={...m,exchangeDirection:"LOCAL_TO_CNY",exchangeRate:2,baseShipping:4,perKgFee:2};
  const grid=c.profitSensitivityMatrix(pricingItem,market,{priceLevels:3,priceStepPct:"2.5",costStepPct:1.25});
  assert.deepStrictEqual(Array.from(grid.rows,r=>r.price),[97.5,100,102.5]);
  assert.deepStrictEqual(Array.from(grid.columns,x=>x.purchasePrice),[48.75,49.375,50,50.625,51.25]);
  assert.strictEqual(grid.rows[1].cells[2].netProfit,60);
  assert.strictEqual(grid.rows[1].cells[2].marginPct,60);
  assert.strictEqual(c.profitSensitivityMatrix(pricingItem,market,{priceLevels:11}).rows.length,11);
});
t("M3 分以下盈亏和精确保本",()=>{
  const item={...pricingItem,price:.1,purchasePrice:.09},market={...m,exchangeRate:1};
  const cells=c.profitSensitivityMatrix(item,market,{priceLevels:1,costStepPct:1}).rows[0].cells;
  assert.deepStrictEqual(Array.from(cells,x=>x.netProfit),[0,0,0,0,0]);
  assert.deepStrictEqual(Array.from(cells,x=>x.status),["盈利","盈利","保本","亏损","亏损"]);
  assert.strictEqual(cells[3].marginPct,-.9);
});
t("M4 非法输入与溢出整表拒算",()=>{
  for(const [p,market,options,code] of [
    ...[0,-1,Infinity,NaN,"0x10","1e-500"].map(price=>[{price},{},{},"invalid_price"]),
    ...[0,-1,null,"0x2",Infinity].map(exchangeRate=>[{}, {exchangeRate},{},"invalid_rate"]),
    ...[0,2,12,13,3.5,"3.00000000000001",null].map(priceLevels=>[{},{},{priceLevels},"invalid_levels"]),
    ...[{costStepPct:0},{priceStepPct:40},{priceStepPct:"0b10"},{costStepPct:51},{priceStepPct:Infinity}].map(o=>[{},{},o,"invalid_step"]),
    [{purchasePrice:-1},{},{},"invalid_cost"],[{weightKg:null},{},{},"invalid_cost"],
    [{},{commissionRate:1},{},"invalid_commission"],[{},{id:"other"},{},"missing_market"],
    [{price:Number.MAX_VALUE},{},{},"invalid_step"],[{price:1e-305},{},{},"out_of_range"]
  ]){
    const r=c.profitSensitivityMatrix({...pricingItem,...p},{...m,...market},options);
    assert.strictEqual(r.ok,false);assert.strictEqual(r.errorCode,code);assert(r.message);
    assert.strictEqual(r.rows.length+r.columns.length,0);assert.strictEqual(c.sensitivityMatrixCsv(r),"");
    assert.doesNotMatch(JSON.stringify(r),/NaN|Infinity/);
  }
});
t("M5 矩阵 CSV 公式防护与负数",()=>{
  const item={...pricingItem,id:" \t+7",name:'=SUM(1,2)\n"商品"',marketId:"-t",purchasePrice:100};
  const csv=c.sensitivityMatrixCsv(c.profitSensitivityMatrix(item,{...m,id:"-t",currency:"@usd"}));
  const parsed=c.parseCsv(csv);
  assert.strictEqual(parsed.errors.length,0);assert.strictEqual(parsed.rows.length,31);
  assert.deepStrictEqual(Array.from(parsed.rows[1].slice(0,4)),["' \t+7","'"+item.name,"'-t","'@USD"]);
  assert.match(csv,/,-10,90,-10,90,-30,-27,"亏损"/);
});
t("M6 三档采购价的 6×3 矩阵与保本边界",()=>{
  const item={...pricingItem,purchasePrice:75};
  const grid=c.profitSensitivityMatrix(item,m,{costLevels:3,costStepPct:10});
  assert.strictEqual(grid.rows.length,6);
  assert.deepStrictEqual(Array.from(grid.columns,col=>col.purchasePrice),[67.5,75,82.5]);
  assert.deepStrictEqual(Array.from(grid.rows,row=>row.cells.length),[3,3,3,3,3,3]);
  assert.deepStrictEqual(Array.from(grid.rows[0].cells,x=>[x.netProfit,x.marginPct,x.status]),[[0,0,"保本"],[-9,-10,"亏损"],[-18,-20,"亏损"]]);
  assert.deepStrictEqual(Array.from(grid.rows[5].cells,x=>x.status),["盈利","盈利","保本"]);
  assert.strictEqual(c.parseCsv(c.sensitivityMatrixCsv(grid)).rows.length,19);
  for(const costLevels of [0,2,4,7,"0x3",null])assert.strictEqual(c.profitSensitivityMatrix(item,m,{costLevels}).errorCode,"invalid_levels");
});
t("B1 四分位插值与边界定位",()=>{
  const rows=bandRows([40,10,30,20]),before=JSON.stringify(rows);
  for(const [price,rank,label] of [[10,12.5,"低于 P25"],[17.5,25,"带内"],[25,50,"带内"],[32.5,75,"带内"],[45,100,"高于 P75"]]){
    const b=c.competitorPriceBands(rows,{...pricingItem,price},[m]).current;
    assert.deepStrictEqual([b.count,b.min,b.p25,b.p50,b.p75,b.max],[4,10,17.5,25,32.5,40]);
    assert.deepStrictEqual([b.percentile,b.position],[rank,label])
  }
  assert.strictEqual(JSON.stringify(rows),before);
  const tiny=c.competitorPriceBands(bandRows([.001,.001]),{...pricingItem,price:.001},[m]).current;
  assert.deepStrictEqual([tiny.p75,tiny.percentile,tiny.position],[.001,50,"带内"]);
});
t("B2 隔离错币缺币和冲突市场",()=>{
  const [row]=bandRows([20]),legacy={...row,price:1000};
  delete legacy.currency;
  const rows=[{...row,market:" T ",currency:" cny "},{...row,currency:"EUR",price:900},legacy,
    {...row,币种:"CNY",price:800},{...row,market:"other",price:7},{...row,market:"bad",price:5}];
  const markets=[m,{...m,id:"other"},{...m,id:"bad"},{...m,id:" BAD ",currency:"EUR"}];
  const r=c.competitorPriceBands(rows,pricingItem,markets);
  assert.strictEqual(r.excluded,4);assert.strictEqual(r.groups.length,2);
  assert.deepStrictEqual([r.current.market,r.current.currency,r.current.count,r.current.max],["t","CNY",1,20]);
  const other=r.groups.find(g=>g.market==="other");
  assert.deepStrictEqual([other.p50,other.position,other.percentile],[7,null,null]);
  assert.strictEqual(c.competitorPriceBands(rows,{...pricingItem,currency:"EUR"},markets).current,null)
});
t("B3 最新采集去重与无效价排除",()=>{
  const [a,b]=bandRows([12,15]),old="2026-03-01";
  const r=c.competitorPriceBands([a,b,{...a,store:"同日后录",price:"18.6"},{...a,captureTime:old,price:1},
    {...a,captureTime:"2026-02-30",price:500},{...b,price:"0x11"},{...b,captureTime:old,price:14}],pricingItem,[m]);
  assert.deepStrictEqual([r.current.count,r.current.min,r.current.max],[1,18.6,18.6]);
  assert.strictEqual(r.excluded,2)
});
t("B4 空组与缺售价不作定位",()=>{
  for(const rows of [[],bandRows([null,-1,Infinity,"1e-500",0])]){
    const r=c.competitorPriceBands(rows,pricingItem,[m]);
    assert(!r.ok&&r.message);assert.strictEqual(r.current,null);assert.strictEqual(r.groups.length,0)
  }
  const r=c.competitorPriceBands(bandRows([12]),{...pricingItem,price:null},[m]);
  assert.deepStrictEqual([r.current.p25,r.current.p75,r.current.percentile,r.current.position],[12,12,null,null]);
  assert.strictEqual(c.competitorPriceBands(bandRows([12],"us","USD"),{marketId:"us",price:10},[]).current,null);
});
const diagnosisInput={product:pricingItem,markets:[m],weights:{demand:40,competition:30,logistics:30},
  source:"演示数据",competitors:bandRows([40,60,80,100])};
t("D1 双评分、利润、保本价与 ACOS",()=>{
  const text=c.buildDiagnosisMarkdown(diagnosisInput);
  for(const expected of ["规则评分 · 85 / 90","加权评分 · 90 / 100（S）","单件利润 · 30 CNY","保本价 · 66.67 CNY",
    "广告保本 ACOS · 30%","P25 55 · 中位数 70 · P75 85","高于 P75，分位 87.5%","请核实溢价依据"])assert(text.includes(expected),expected);
  assert.strictEqual(c.buildDiagnosisMarkdown({...diagnosisInput,weights:{demand:0,competition:100,logistics:0}}).includes("加权评分 · 80 / 100（A）"),true)
});
t("D2 亏损、低价和零预算风险",()=>{
  const low=c.buildDiagnosisMarkdown({...diagnosisInput,product:{...pricingItem,price:50,riskLevel:"high"}});
  assert.match(low,/单件利润 · -15 CNY/);assert.match(low,/低于 P25，请复核利润空间/);
  assert.match(low,/已亏损，无可用预算/);assert.match(low,/标为高风险/);
  const zero=c.buildDiagnosisMarkdown({...diagnosisInput,product:{...pricingItem,purchasePrice:75}});
  assert.match(zero,/广告保本 ACOS · 0%/);assert.match(zero,/恰好保本/);
});
t("D3 缺失数据不补零",()=>{
  const text=c.buildDiagnosisMarkdown({product:pricingItem,competitors:diagnosisInput.competitors});
  for(const key of ["加权评分","规则评分","单件利润","保本价","广告保本 ACOS"])assert(text.includes(key+" · 数据不足"));
  assert.match(text,/缺少同市场同币种/);assert.match(text,/市场参数缺失/);
  assert.doesNotMatch(text,/NaN|Infinity|undefined|null|0%|0 CNY/);
  const partial=c.buildDiagnosisMarkdown({...diagnosisInput,markets:[{...m,exchangeRate:"0x2"}]});
  assert.match(partial,/单件利润 · 数据不足/);assert.match(partial,/高于 P75，分位 87.5%/);
});
t("D4 Markdown 动态字段转义",()=>{
  const marketId="x|[t]",currency="<a>|[]",name="箱|子\r\n# 注入\n`代码` [图](x) <img> &lt; \\*";
  const text=c.buildDiagnosisMarkdown({...diagnosisInput,source:"<b>\u2028## 伪标题",markets:[{...m,id:marketId,currency}],
    product:{...pricingItem,marketId,name,id:"ID\n- [跳转]"}});
  for(const value of ["箱\\|子 \\# 注入","\\`代码\\`","\\[图\\]\\(x\\)","&lt;img&gt; &amp;lt;","ID \\- \\[跳转\\]",
    "&lt;b&gt; \\#\\# 伪标题","x\\|\\[t\\]","&lt;A&gt;\\|\\[\\]"])assert(text.includes(value),value);
  assert.strictEqual(text.split("\n").filter(l=>l.startsWith("#")).length,4);
  assert.doesNotMatch(text,/[<>\r\u2028]|(?<!\\)[|`\[]/);
});
t("U1 面板调步长、导出与非法值拦截",()=>{
  const state=c.defaultState(),market={...m,name:"测试市场",currency:"<x>"};
  state.markets.push(market);
  state.sources.demo.products=[{...pricingItem,purchasePrice:75}];
  state.sources.demo.competitors=bandRows([70,90,100],m.id,market.currency).concat(bandRows([200],"us","USD"),{...comp,market:m.id});
  const {element,downloads}=reviewPage(state);
  const bands=element("#pnBands").innerHTML,grid=element("#pnSensitivity");
  assert.match(bands,/3 个竞品/);assert.match(bands,/高于 P75/);assert.match(bands,/us.*USD/);
  assert.match(bands,/&lt;X&gt;/);assert.doesNotMatch(bands+grid.innerHTML,/<x>/i);
  assert.match(grid.innerHTML,/class="loss".*亏损/);assert.match(grid.innerHTML,/class="even".*保本/);
  const step=element("#pnPriceStep"),button=element("#pnExportMatrix");
  step.value="0x2";step.oninput();assert.strictEqual(button.disabled,true);assert.match(grid.innerHTML,/步长/);
  button.onclick();assert.strictEqual(downloads.length,0);
  step.value="2";step.oninput();assert.strictEqual(button.disabled,false);
  button.onclick();assert.match(downloads[0].name,/\.csv$/);
  const csv=c.parseCsv(downloads[0].text);assert.strictEqual(csv.rows.length,31);
  assert.deepStrictEqual(Array.from(csv.rows[1].slice(4,8)),["-5","95","-10","67.5"])
});
t("U2 Markdown 预览复制下载与来源切换",()=>{
  const state=c.defaultState(),items=state.sources.demo.products;
  let copied="";
  const {element,downloads}=reviewPage(state,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}});
  const picker=element("#pnProduct"),preview=element("#pnPreview"),report=element("#pnMarkdown");
  preview.open=true;preview.ontoggle();assert(report.value.includes(items[0].name));
  picker.value=items[1].id;picker.onchange();element("#pnCopyMd").onclick();element("#pnDownloadMd").onclick();
  assert(copied.includes(items[1].name));assert(!copied.includes(items[0].name));
  assert.match(downloads[0].name,/\.md$/);assert.strictEqual(downloads[0].text,copied);assert.strictEqual(report.value,copied);
  const source=element("#sourceSelect");source.value="imported";source.onchange();
  assert.strictEqual(element("#pnDiagnosis").hidden,true);assert.strictEqual(report.value,"");
  assert.strictEqual(element("#pnSensitivity").innerHTML,"");assert.strictEqual(element("#pnBands").innerHTML,"");
  element("#pnDownloadMd").onclick();element("#pnExportMatrix").onclick();assert.strictEqual(downloads.length,1)
});
t("U3 离线复制回退选中全文",()=>{
  const {element}=reviewPage(),area=element("#pnMarkdown");let selected="";
  area.focus=()=>{};area.select=()=>{selected=area.value};element("#pnCopyMd").onclick();
  assert.strictEqual(element("#pnPreview").open,true);assert.match(selected,/^# 选品诊断/);
  assert.match(selected,/演示数据/);assert.match(element("#toast").textContent,/手动复制/)
});
// v3.5：直接调用导出的自检逻辑，页面测试复用真实的迁移和恢复入口。
function healthCodes(s){return Array.from(c.diagnoseDataHealth(s).issues,x=>x.code)}
t("H01 默认状态零异常，两个来源均计入且不写入",()=>{
  const s=c.defaultState(),initial=c.diagnoseDataHealth(s);
  assert.deepStrictEqual({...initial.counts},{markets:8,products:4,competitors:0,snapshots:0,errors:0,warnings:0,total:0});
  assert.strictEqual(initial.healthy,true);assert.strictEqual(initial.issues.length,0);
  assert.match(c.healthReportMarkdown(initial),/未发现异常/);
  s.sources.imported.competitors.push({...comp,market:" US ",currency:" usd ",sales:"0e-500",ratingCount:"1.20e2"});
  c.ensureTodaySnapshot(s,"demo",when);
  function freeze(x){if(x&&typeof x==="object"){Object.freeze(x);Object.values(x).forEach(freeze)}}
  const before=JSON.stringify(s);freeze(s);
  const r=c.diagnoseDataHealth(s);
  assert.deepStrictEqual({...r.counts},{markets:8,products:4,competitors:1,snapshots:4,errors:0,warnings:0,total:0});
  assert.strictEqual(r.healthy,true);assert.strictEqual(JSON.stringify(s),before);
});
t("H02 市场 ID 归一冲突与非法 ID，拒绝乱选币种",()=>{
  const s=c.defaultState(),m=s.markets[0];
  s.sources.demo.competitors=[{...comp,currency:"JPY"}];
  s.markets.push({...m,id:" US ",currency:"JPY"},{...m,id:" "},{...m,id:"中".repeat(41)},{...m,id:12});
  const before=JSON.stringify(s),r=c.diagnoseDataHealth(s);
  assert.deepStrictEqual(Array.from(r.issues,x=>x.code),["MARKET_CONFLICT",...Array(3).fill("MARKET_ID_INVALID")]);
  assert.strictEqual(r.counts.errors,4);assert.strictEqual(r.issues[0].location,"markets[8].id");
  assert.match(r.issues[0].message,/us.*markets\[0\]/);assert.strictEqual(JSON.stringify(s),before);
  s.markets[8].currency="USD";assert.strictEqual(healthCodes(s)[0],"MARKET_CONFLICT");
});
t("H03 迁移后的隔离提示保留原档位置且不污染备份",()=>{
  const s=c.defaultState();
  s.markets.push({...s.markets[0],id:"US",currency:"GBP"});
  s.sources.imported.competitors.push({...comp,market:"jp",currency:"USD"});
  const migrated=c.migrateState(s),before=JSON.stringify(migrated),r=c.diagnoseDataHealth(migrated);
  assert(!before.includes("marketIssues"));
  assert.deepStrictEqual(Array.from(r.issues,x=>x.code),Array(3).fill("MARKET_QUARANTINED"));
  assert.match(r.issues[0].message,/冲突/);assert.match(r.issues[1].location,/markets\[8\]/);
  assert.match(r.issues[2].location,/sources\.imported\.competitors\[0\].*I1/);
  assert.strictEqual(JSON.stringify(migrated),before);assert.strictEqual(migrated.marketIssues.length,3);
});
t("H04 缺币种与异币分级，修复后复检清零",()=>{
  const s=c.defaultState(),a={...comp},b={...comp,market:"gb",currency:"usd"};
  s.sources.demo.competitors=[a];s.sources.imported.competitors=[b];
  const r=c.diagnoseDataHealth(s);
  assert.strictEqual(r.healthy,false);
  assert.deepStrictEqual([r.counts.total,r.counts.errors,r.counts.warnings],[2,1,1]);
  assert.deepStrictEqual(Array.from(r.issues,x=>[x.code,x.severity]),[["CURRENCY_MISMATCH","error"],["CURRENCY_MISSING","warning"]]);
  assert.match(r.issues[0].suggestion,/GBP/);assert.match(r.issues[1].location,/演示数据.*I1.*currency/);
  a.currency="  ";assert.strictEqual(healthCodes(s)[1],"CURRENCY_MISSING");
  a.currency="usd";b.currency=" GBP ";assert.strictEqual(c.diagnoseDataHealth(s).healthy,true);
  assert.match(c.healthReportMarkdown(c.diagnoseDataHealth(s)),/未发现异常/);
});
t("H05 计数拒绝小数、下溢、超界和空值，保留安全边界",()=>{
  const s=c.defaultState(),p=s.sources.demo.products[0];
  Object.assign(p,{sales30:"1.00000000000000001",ratingCount:null,competitorCount:"9007199254740992"});
  s.sources.imported.competitors=[{...comp,currency:"USD",sales:"1e-500",ratingCount:-1}];
  const r=c.diagnoseDataHealth(s);
  assert.deepStrictEqual([r.counts.errors,r.counts.warnings],[4,1]);
  assert.deepStrictEqual(Array.from(r.issues,x=>[x.location.split(".").pop(),x.code]),[
    ["sales30","COUNT_INVALID"],["competitorCount","COUNT_INVALID"],["sales","COUNT_INVALID"],
    ["ratingCount","COUNT_INVALID"],["ratingCount","COUNT_MISSING"]]);
  Object.assign(p,{sales30:0,ratingCount:"9007199254740991",competitorCount:"1.2e1"});
  Object.assign(s.sources.imported.competitors[0],{sales:"0e-500",ratingCount:0});
  assert.deepStrictEqual(healthCodes(s),[]);
});
t("H06 售价、采购价与竞品价格按各自十进制范围检查",()=>{
  const s=c.defaultState(),p=s.sources.demo.products[0],a={...comp,currency:"USD",price:null};
  s.sources.demo.competitors=[a];p.price=0;p.purchasePrice="-1";
  assert.deepStrictEqual(healthCodes(s),["PRICE_INVALID","PRICE_INVALID","PRICE_MISSING"]);
  p.price=null;p.purchasePrice=0;a.price="0x10";
  assert.deepStrictEqual(healthCodes(s),["PRICE_INVALID","PRICE_MISSING"]);
  p.price="1.25e2";a.price="1e-500";assert.deepStrictEqual(healthCodes(s),["PRICE_INVALID"]);
  a.price=0;assert.deepStrictEqual(healthCodes(s),[]);
});
t("H07 旧键首尾空格与重复别名，保留内部空格及前导零",()=>{
  const s=c.defaultState(),row={...comp,productId:" 001 A ",currency:"USD","评分数":7};
  s.sources.imported.competitors=[row];
  const r=c.diagnoseDataHealth(s);
  assert.deepStrictEqual(Array.from(r.issues,x=>x.code),["ALIAS_CONFLICT","PRODUCT_ID_SPACE"]);
  assert.match(r.issues[0].message,/ratingCount.*评分数/);
  assert.match(r.issues[1].location,/001 A .*competitors\[0\]\.productId/);assert.strictEqual(row.productId," 001 A ");
  delete row["评分数"];row.productId="001 A";
  assert.deepStrictEqual(healthCodes(s),[]);
});
t("H08 商品与竞品缺市场引用，补建后不误报",()=>{
  const s=c.defaultState();s.sources.demo.products[0].marketId=" zz ";
  s.sources.imported.competitors=[{...comp,market:"ZZ",currency:"USD"}];
  const r=c.diagnoseDataHealth(s);
  assert.deepStrictEqual(Array.from(r.issues,x=>x.code),["MARKET_MISSING","MARKET_MISSING"]);
  assert.match(r.issues[0].location,/demo\.products\[0\]\.marketId/);
  assert.match(r.issues[1].location,/imported\.competitors\[0\]\.market$/);
  s.markets.push({...s.markets[0],id:"zz"});assert.deepStrictEqual(healthCodes(s),[]);
});
t("H09 空快照、跨来源孤儿、无效日期及指标可定位",()=>{
  const s=c.defaultState(),id=s.sources.demo.products[0].id;
  const z={date:"2026-12-27",productId:id,price:10,sales:0,rating:4,source:"demo"};
  s.sources.demo.snapshots=[null,{}, {...z,sales:null,price:null,rating:null},
    {...z,date:"2026-02-29",sales:"0.2",price:-5}];
  s.sources.imported.snapshots=[{...z,source:"imported"}];
  const r=c.diagnoseDataHealth(s);
  assert.strictEqual(r.counts.snapshots,5);
  assert.deepStrictEqual(Array.from(r.issues,x=>x.code),["SNAPSHOT_DATE_INVALID","PRICE_INVALID","COUNT_INVALID",
    "SNAPSHOT_ORPHAN","SNAPSHOT_EMPTY","SNAPSHOT_EMPTY","SNAPSHOT_EMPTY"]);
  assert.match(r.issues[3].location,/imported\.snapshots\[0\]\.productId/);
  s.sources.imported.snapshots=[];s.sources.demo.snapshots=[z];
  assert.deepStrictEqual(healthCodes(s),[]);
});
t("H10 仅最新快照超过 30 天报警，未初始化来源免报",()=>{
  const s=c.defaultState(),b=s.sources.demo;
  b.updatedAt="2026-12-31T07:00:00Z";assert.deepStrictEqual(healthCodes(s),["SNAPSHOTS_EMPTY"]);
  const z={productId:b.products[0].id,date:"2026-11-30",price:10,sales:0,rating:4,source:"demo"};
  b.snapshots=[z,{...z,date:"2025-01-01"}];
  const r=c.diagnoseDataHealth(s);assert.strictEqual(r.counts.total,1);
  assert.strictEqual(r.issues[0].code,"SNAPSHOT_STALE");assert.match(r.issues[0].message,/31 天/);
  assert.match(r.issues[0].location,/snapshots\[0\]/);
  b.snapshots.unshift({...z,date:"2026-12-01"});assert.deepStrictEqual(healthCodes(s),[]);
});
t("H11 快照按 UTF-8 体积和条数预警，临界值不误报",()=>{
  const s=c.defaultState(),b=s.sources.demo,z={productId:b.products[0].id,date:"2026-12-27",price:12,sales:0,rating:5,source:"demo",notes:""};
  b.snapshots=[z];
  const bytes=c.MAX_IMPORT_BYTES-Buffer.byteLength(JSON.stringify(b.snapshots));
  z.notes="测".repeat(Math.floor(bytes/3))+"a".repeat(bytes%3);
  assert.strictEqual(Buffer.byteLength(JSON.stringify(b.snapshots)),5242880);assert.deepStrictEqual(healthCodes(s),[]);
  z.notes+="x";assert.deepStrictEqual(healthCodes(s),["SNAPSHOTS_LARGE"]);
  delete z.notes;
  b.snapshots=Array.from({length:10000},(_,i)=>({...z,date:new Date(when-(i+1)*86400000).toISOString().slice(0,10)}));
  assert.deepStrictEqual(healthCodes(s),[]);
  b.snapshots.push(z);const r=c.diagnoseDataHealth(s);
  assert.strictEqual(r.counts.total,1);assert.match(r.issues[0].message,/10001 条/);
});
t("H12 权重检查拒绝进制前缀与错误合计，接受精确小数",()=>{
  const s=c.defaultState(),weights=s.settings.weights;
  weights.demand="0x28";assert.deepStrictEqual(healthCodes(s),["WEIGHTS_INVALID"]);
  weights.demand=39.99;assert.deepStrictEqual(healthCodes(s),["WEIGHTS_INVALID"]);
  weights.competition=30.01;assert.deepStrictEqual(healthCodes(s),[]);
});
t("H13 Markdown 按严重级别分组并转义全部动态字段",()=>{
  const payload="a|b\r\n# 伪标题\u2028[跳转](x) <img> &lt; \\*";
  const item={code:payload,severity:"warning",message:payload,location:payload,suggestion:payload};
  const report={issues:[item,{...item,severity:"error",code:"E1",message:"异常价格",location:"商品",suggestion:"核对售价"}]};
  const before=JSON.stringify(report),text=c.healthReportMarkdown(report);
  assert.strictEqual(JSON.stringify(report),before);
  assert.deepStrictEqual(text.split("\n").filter(l=>l.startsWith("## ")),["## 错误（1）","## 警告（1）"]);
  assert(text.indexOf("异常价格")<text.indexOf("伪标题"));
  assert.strictEqual(text.split("a\\|b \\# 伪标题 \\[跳转\\]\\(x\\) &lt;img&gt; &amp;lt;").length-1,4);
  assert.doesNotMatch(text,/[<>\r\u2028]|(?<!\\)[|\[]/);
});
t("H14 设置摘要转义，预览、复制、下载一致且不写存储",()=>{
  const s=c.defaultState();
  s.sources.imported.competitors=[{...comp,productId:"A<img>|[x]"}];
  let copied="";
  const {element,downloads,storage}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(x){copied=x}}}});
  const writes=storage.writes.slice(),before=storage.getItem(key);
  const panel=element(".wrap").innerHTML;
  assert.match(panel,/id="view-settings"[\s\S]*离线数据健康度自检[\s\S]*复制报告[\s\S]*下载报告/);
  element("#healthCheck").onclick();
  assert.match(element("#healthSummary").innerHTML,/错误 0.*警告 1.*竞品 1 条/);
  assert.match(element("#healthIssues").innerHTML,/A&lt;img&gt;.*imported/);
  assert.doesNotMatch(element("#healthIssues").innerHTML,/<img>/);
  const preview=element("#healthPreview");preview.open=true;preview.ontoggle();
  element("#healthCopy").onclick();element("#healthDownload").onclick();
  assert.match(copied,/A&lt;img&gt;\\\|\\\[x\\\]/);
  assert.strictEqual(copied,element("#healthMarkdown").value);assert.strictEqual(downloads[0].text,copied);
  assert.match(downloads[0].name,/^crossborder-health-\d{4}-\d{2}-\d{2}\.md$/);
  assert.deepStrictEqual(storage.writes,writes);assert.strictEqual(storage.getItem(key),before);
});
t("H15 首屏 20 项，离线复制回退选中完整 21 项",()=>{
  const s=c.defaultState();
  s.sources.demo.competitors=Array.from({length:21},(_,i)=>({...comp,productId:"sample"+(i+1)}));
  const {element}=reviewPage(s),area=element("#healthMarkdown");
  element("#healthCheck").onclick();
  const list=element("#healthIssues").innerHTML;
  assert.strictEqual(list.split('class="health-row"').length-1,20);assert(!list.includes("sample21"));
  let selected="";area.focus=()=>{};area.select=()=>{selected=area.value};element("#healthCopy").onclick();
  assert.strictEqual(element("#healthPreview").open,true);assert.match(selected,/## 警告（21）/);
  assert.match(selected,/sample21/);assert.match(element("#toast").textContent,/手动复制/);
});
t("H16 恢复健康备份后清空隔离提示和旧报告",()=>{
  const s=c.defaultState();s.markets.push({...s.markets[0],id:" US ",currency:"JPY"});
  const page=filePage(s),el=page.element;
  el("#healthPreview").open=true;el("#healthCheck").onclick();
  assert.match(el("#healthIssues").innerHTML,/市场 ID 冲突/);
  assert.match(el("#healthMarkdown").value,/隔离前/);
  loadJsonFile(page,"#stateFile",JSON.stringify(c.defaultState()));
  assert.match(el("#healthSummary").innerHTML,/未发现异常/);assert.strictEqual(el("#healthIssues").innerHTML,"");
  el("#healthDownload").onclick();
  assert.match(page.downloads[0].text,/未发现异常/);assert.doesNotMatch(page.downloads[0].text,/冲突|隔离前/);
  assert.strictEqual(el("#healthMarkdown").value,page.downloads[0].text);
});
t("H17 市场缺币种不推断异币，空编号与非法币种分别定位",()=>{
  const s=c.defaultState(),row={...comp,currency:"JPY"};
  s.sources.imported.competitors=[row];s.markets[0].currency=null;
  assert.deepStrictEqual(healthCodes(s),["MARKET_INVALID"]);
  s.markets[0].currency="JPY";row.productId="  ";row.currency=1;
  assert.deepStrictEqual(healthCodes(s),["CURRENCY_INVALID","PRODUCT_ID_INVALID"]);
  row.productId="012 3";row.currency="JPY";assert.deepStrictEqual(healthCodes(s),[]);
});
t("H18 不可序列化的快照计数不打断后续来源检查",()=>{
  const s=c.defaultState(),b=s.sources.demo;
  b.snapshots.push({productId:b.products[0].id,date:"2026-12-27",price:5,sales:9007199254740992n,rating:4,source:"demo"});
  s.sources.imported.competitors=[comp];
  assert.deepStrictEqual(healthCodes(s),["SNAPSHOT_FORMAT","COUNT_INVALID","CURRENCY_MISSING"]);
  assert.strictEqual(b.snapshots[0].sales,9007199254740992n);
});

// v3.6 选品对比与模拟，使用生产接口、页面事件和下载接收器。
function choiceState(){
  const s=c.defaultState();
  s.markets=[{...m,name:"本地市场"}];
  s.sources.demo.products=[
    {...pricingItem,id:"A",name:"收纳箱",source:"demo"},
    {...pricingItem,id:"B",name:"滤杯",source:"demo",demandScore:60,competitorCount:2},
    {...pricingItem,id:"C",name:"理线器",source:"demo",demandScore:80,competitorCount:20}
  ];
  return s
}
t("Q01 原始指标、维度分与加权排名",()=>{
  const s=choiceState(),ids=["C","A","B"];
  s.markets[0].baseShipping=8;s.markets[0].perKgFee=4;
  const before=JSON.stringify(s),r=c.compareSelectionCandidates(s,ids);
  assert(r.ok);assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.score,x.grade,x.rank]),[["A",87,"S",1],["B",78,"A",2],["C",59,"B",3]]);
  const a=r.rows[0];
  assert.deepStrictEqual([a.raw.demand,a.raw.competition,a.raw.logistics],[90,4,.1]);
  assert.deepStrictEqual([a.dims.demand,a.dims.competition,a.dims.logistics],[90,80,90]);
  assert.strictEqual(r.rows[2].dims.competition,0);assert.deepStrictEqual(ids,["C","A","B"]);
  assert.strictEqual(JSON.stringify(s),before)
});
t("Q02 自定义权重改变排序且不写状态",()=>{
  const s=choiceState(),w=Object.freeze({demand:0,competition:100,logistics:0}),before=JSON.stringify(s);
  const r=c.compareSelectionCandidates(s,["A","B"],w);
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.score]),[["B",90],["A",80]]);
  assert.match(r.markdown,/竞争 100%/);assert.strictEqual(JSON.stringify(s),before);
  for(const bad of [{...w,competition:99},{...w,competition:"0x64"},null]){
    const q=c.compareSelectionCandidates(s,["A","B"],bad);
    assert(!q.ok&&q.errors.some(x=>x.includes("权重")));assert.strictEqual(q.rows.length,0)
  }
});
t("Q03 舍入同分按 ID 并列跳号",()=>{
  const s=choiceState(),p=s.sources.demo.products;
  Object.assign(p[1],{demandScore:90.01,competitorCount:4});
  const r=c.compareSelectionCandidates(s,["B","C","A"]);
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.rank,x.score]),[["A",1,90],["B",1,90],["C",3,62]]);
  assert.match(r.markdown,/并列.*跳号.*商品 ID/)
});
t("Q04 缺维度停算，真实零分保留",()=>{
  const s=choiceState(),[a,b]=s.sources.demo.products;
  a.weightKg=null;b.demandScore=null;b.competitorCount="1.2";
  const r=c.compareSelectionCandidates(s,["B","A","C"]),[first,second,last]=r.rows;
  assert.deepStrictEqual([first.productId,first.rank,first.dims.competition,first.score],["C",1,0,62]);
  assert.deepStrictEqual([second.dims.logistics,second.dims.demand,second.score,second.rank,second.grade],[null,90,null,null,null]);
  assert.deepStrictEqual([last.raw.demand,last.dims.competition,last.dims.logistics,last.rank],[null,null,100,null]);
  assert.match(r.markdown,/物流成本占比 未评分（数据不足）/);assert.match(r.csv,/未评分（数据不足）/);
  assert.match(r.markdown,/不计总分和排名/)
});
t("Q05 空选择、单件和空白 ID 拒绝",()=>{
  for(const ids of [[],undefined,null,"A",["A"],[" ","A"]]){
    const r=c.compareSelectionCandidates(choiceState(),ids);
    assert(!r.ok);assert.match(r.errors.join(""),/2 至 5/);
    assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);
    if(Array.isArray(ids)&&ids.length===2)assert.match(r.warnings.join(""),/ID 不能为空/)
  }
});
t("Q06 重复 ID 拒绝对比，不存在的 ID 仍提示",()=>{
  const s=choiceState();
  s.sources.imported.products=[{...pricingItem,id:"D"}];
  const r=comparisonError(s,["A","D","A","B"],/重复商品 ID A/);
  assert.match(r.warnings.join(" "),/不存在商品 D/);
  const short=comparisonError(s,["A","A","D"],/重复商品 ID A/);
  assert.match(short.errors.join(" "),/2 至 5/);assert.match(short.warnings.join(" "),/不存在商品 D/);
  s.sources.demo.products.push({...pricingItem,id:"A"});
  const conflict=c.compareSelectionCandidates(s,["A","B"]);
  assert(!conflict.ok);assert.match(conflict.warnings.join(""),/ID 重复/)
});
t("Q07 超过五件有效商品整组拒绝，不存在的 ID 不占名额",()=>{
  const s=choiceState();
  for(const id of ["D","E","F"])s.sources.demo.products.push({...pricingItem,id});
  const r=comparisonError(s,["无","C","C","B","D","E","F","A"],/超过 5 件/);
  assert.match(r.errors.join(" "),/重复商品 ID C/);assert.match(r.warnings.join(" "),/不存在商品 无/);
  const five=c.compareSelectionCandidates(s,["无","C","B","D","E","F"]);
  assert.strictEqual(five.ok,true);assert.match(five.warnings.join(" "),/不存在商品 无/);
  assert.deepStrictEqual(Array.from(five.rows,x=>x.productId).sort(),["B","C","D","E","F"]);
  assert.strictEqual(c.parseCsv(five.csv).rows.length,6)
});
t("Q08 CSV 名称、编号和市场防公式注入",()=>{
  const s=choiceState(),[a,b]=s.sources.demo.products;
  a.name=' =1+"2"\n换行';a.id="@公式";b.name="-2";b.id="+3";
  a.marketId=s.markets[0].id="=m";b.marketId="=m";
  const r=c.compareSelectionCandidates(s,[b.id,a.id]),parsed=c.parseCsv(r.csv);
  assert.strictEqual(parsed.errors.length,0);assert.strictEqual(parsed.rows.length,3);
  assert.deepStrictEqual(Array.from(parsed.rows[1].slice(2,5)),["'@公式","'"+a.name,"'=m"]);
  assert.deepStrictEqual(Array.from(parsed.rows[2].slice(2,4)),["'+3","'-2"]);
  for(const field of [a.id,a.name,b.id,b.name,a.marketId])assert(r.csv.includes(c.csvSafeCell(field)))
});
t("Q09 Markdown 压平换行并转义商品和提示",()=>{
  const s=choiceState(),a=s.sources.demo.products[0];
  a.name="箱|子\r\n# [图](x) <b>";a.id="编号|[1]";
  const r=c.compareSelectionCandidates(s,[a.id,"B","<i>\u2028# [伪]"]);
  assert(r.markdown.includes("箱\\|子 \\# \\[图\\]\\(x\\) &lt;b&gt;"));
  assert(r.markdown.includes("编号\\|\\[1\\]"));assert(r.markdown.includes("&lt;i&gt; \\# \\[伪\\]"));
  assert.doesNotMatch(r.markdown,/[<\r\u2028]|(?<!\\)[|\[]/);
  assert.strictEqual(r.markdown.split("\n").filter(x=>x.startsWith("#")).length,1)
});
t("Q10 全部缺维度仍可导出不产生假排名，零权重维度缺失仍停算",()=>{
  const s=choiceState();
  s.sources.demo.products.forEach(p=>p.weightKg=null);
  const r=c.compareSelectionCandidates(s,["C","A","B"]),parsed=c.parseCsv(r.csv);
  assert(r.ok&&r.errors.length===0);assert(r.csv.includes("未评分（数据不足）"));
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.score,x.grade,x.rank]),[["A",null,null,null],["B",null,null,null],["C",null,null,null]]);
  assert.deepStrictEqual(Array.from(parsed.rows.slice(1),x=>[x[1],x[11],x[12],x[13]]),[
    ["不排名","未评分（数据不足）","未评分（数据不足）","物流成本占比"],
    ["不排名","未评分（数据不足）","未评分（数据不足）","物流成本占比"],
    ["不排名","未评分（数据不足）","未评分（数据不足）","物流成本占比"]
  ]);
  const t2=choiceState();t2.sources.demo.products[0].weightKg=null;
  const z=c.compareSelectionCandidates(t2,["A","B"],{demand:0,competition:0,logistics:100});
  assert(z.ok);assert.deepStrictEqual(Array.from(z.rows,x=>[x.productId,x.score,x.rank]),[["B",100,1],["A",null,null]]);
  assert.deepStrictEqual(Array.from(z.rows[1].missing),["物流成本占比"]);assert.match(z.markdown,/不排名.*未评分（数据不足）/);
  assert(!z.markdown.includes("总分 null"))
  const demandOnly=c.compareSelectionCandidates(t2,["A","B"],{demand:100,competition:0,logistics:0});
  assert.strictEqual(demandOnly.ok,true);
  assert.deepStrictEqual(Array.from(demandOnly.rows,x=>[x.productId,x.score,x.grade,x.rank]),[["B",60,"B",1],["A",null,null,null]]);
  const csv=c.parseCsv(demandOnly.csv);
  assert.deepStrictEqual(Array.from(csv.rows.slice(1),x=>[x[1],x[2],x[11],x[12],x[13]]),[
    ["1","B","60","B",""],["不排名","A","未评分（数据不足）","未评分（数据不足）","物流成本占比"]
  ]);
  assert.match(demandOnly.markdown,/第 1 名 · 滤杯 · B · t · 总分 60 B/);
  assert.match(demandOnly.markdown,/不排名 · 收纳箱 · A · t · 未评分（数据不足）/)
});
t("Q11 并列跳号同步到 CSV 与 Markdown，精确小数权重可用",()=>{
  const s=choiceState();Object.assign(s.sources.demo.products[1],{demandScore:90.01,competitorCount:4});
  const r=c.compareSelectionCandidates(s,["B","C","A"]),parsed=c.parseCsv(r.csv);
  assert.deepStrictEqual(Array.from(parsed.rows.slice(1),x=>[x[1],x[2],x[11],x[12]]),[["1","A","90","S"],["1","B","90","S"],["3","C","62","B"]]);
  assert.strictEqual((r.markdown.match(/^- 第 1 名/gm)||[]).length,2);assert.match(r.markdown,/第 3 名 · 理线器 · C · t · 总分 62 B/);
  const w=c.compareSelectionCandidates(choiceState(),["A","B"],{demand:33.3,competition:33.4,logistics:33.3});
  assert(w.ok);assert.strictEqual(w.weightText,"需求 33.3% · 竞争 33.4% · 物流 33.3%");
  assert.deepStrictEqual(Array.from(w.rows,x=>[x.productId,x.score]),[["A",90],["B",83.3]]);
  assert.strictEqual(w.rows[0].rank,1)
});
function comparisonError(s,ids,pattern,weights){
  const before=JSON.stringify(s),r=c.compareSelectionCandidates(s,ids,weights);
  assert.strictEqual(r.ok,false);assert.match(r.errors.join(" "),pattern);
  assert(Array.isArray(r.rows));assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);
  assert.strictEqual(JSON.stringify(s),before);
  return r
}
t("Q12 非法权重、重复 ID 与六件有效商品均拒绝，状态不变且无导出",()=>{
  const s=choiceState();
  for(const id of ["D","E","F"])s.sources.demo.products.push({...pricingItem,id});
  for(const weights of [
    {demand:0,competition:0,logistics:0},
    {demand:-1,competition:51,logistics:50},
    {demand:NaN,competition:50,logistics:50}
  ])comparisonError(s,["A","B"],/权重/,weights);
  comparisonError(s,["A","A","B"],/重复商品 ID A/);
  comparisonError(s,["A","B","C","D","E","F"],/超过 5 件/);
  const late=comparisonError(s,["A","B","C","D","E","F","B"],/重复商品 ID B/);
  assert.match(late.errors.join(" "),/超过 5 件/)
});
const campaignInput=Object.freeze({discountPct:10,coupon:10,adSpend:100,targetMarginPct:10});
function campaignError(s,id,params,pattern){
  const r=c.simulateCampaign(s,id,params);
  assert.strictEqual(r.ok,false);assert.match(r.errors.join(" "),pattern);
  assert.deepStrictEqual(Object.keys(r).sort(),["errors","ok","warnings"])
}
t("G01 折后利润、广告门槛和达标销量",()=>{
  const s=choiceState(),before=JSON.stringify(s),r=c.simulateCampaign(s,"A",campaignInput);
  assert(r.ok&&r.warnings.length===0);
  assert.deepStrictEqual([r.discountedPrice,r.netProfit,r.netMargin,r.breakEvenPrice,r.targetPrice],[80,12,.15,66.67,75]);
  assert.deepStrictEqual([r.breakEvenRoas,r.breakEvenAcos,r.minUnits,r.afterAdProfit,r.afterAdMargin],[6.67,15,25,8,.1]);
  const ad=c.estimateAds({price:80,grossMargin:.15,ctr:.05,cvr:.1,cpc:1});
  assert.strictEqual(r.breakEvenRoas,ad.breakEvenRoas);assert.strictEqual(r.breakEvenAcos,ad.breakEvenAcos);
  assert.strictEqual(JSON.stringify(s),before)
});
t("G02 降价边界、非数值与非有限值拒绝",()=>{
  const s=choiceState();
  for(const discountPct of [0,100,-1,101,"","折扣",NaN,Infinity,-Infinity,"0x10",null,true,[],undefined]){
    campaignError(s,"A",{...campaignInput,discountPct},/降价/)
  }
  campaignError(s,"A",{},/降价/);campaignError(s,"A",null,/参数/)
});
t("G03 券额、广告费与利润率严格校验",()=>{
  const s=choiceState();
  for(const [key,pattern] of [["coupon",/券/],["adSpend",/广告/],["targetMarginPct",/利润率/]]){
    for(const value of [-.1,NaN,Infinity,"NaN","1e-500"," ","0b01",false,null,{}])campaignError(s,"A",{...campaignInput,[key]:value},pattern)
  }
  campaignError(s,"A",{...campaignInput,targetMarginPct:100},/利润率/);
  campaignError(s,"A",{...campaignInput,adSpend:c.MAX_SAFE_PRICE+1},/广告/);
  campaignError(s,"A",{...campaignInput,coupon:90},/折后价/);
  campaignError(s,"A",{...campaignInput,coupon:100},/折后价/)
});
t("G04 未知商品、缺成本与市场冲突拒算",()=>{
  const s=choiceState();
  campaignError(s,"",campaignInput,/ID 不能为空/);campaignError(s,"D",campaignInput,/不存在/);
  s.sources.demo.products[0].purchasePrice=null;
  campaignError(s,"A",campaignInput,/采购价/);
  s.markets.push({...m,id:" T "});campaignError(s,"B",campaignInput,/市场/)
});
t("G05 低于保本价警示且无虚假广告指标",()=>{
  const r=c.simulateCampaign(choiceState(),"A",{discountPct:40,adSpend:10});
  assert(r.ok&&r.belowBreakEven);assert.match(r.warnings.join(""),/低于保本价 66\.67/);
  assert.deepStrictEqual([r.discountedPrice,r.netProfit,r.netMargin,r.breakEvenRoas,r.breakEvenAcos],[60,-6,-.1,null,null]);
  assert.deepStrictEqual([r.minUnits,r.afterAdProfit,r.afterAdMargin],[null,null,null]);
  assert.match(r.gap,/6\.67/)
});
t("G06 恰好保本与零广告费",()=>{
  const s=choiceState();s.sources.demo.products[0].purchasePrice=60;
  const r=c.simulateCampaign(s,"A",{discountPct:"20",adSpend:"1"});
  assert.deepStrictEqual([r.belowBreakEven,r.breakEvenRoas,r.breakEvenAcos,r.netProfit,r.minUnits],[false,null,0,0,null]);
  assert.match(r.warnings.join(""),/恰好保本/);
  const noAds=c.simulateCampaign(s,"A",{discountPct:20});
  assert.deepStrictEqual([noAds.minUnits,noAds.afterAdProfit,noAds.afterAdMargin],[1,0,0])
});
t("G07 临界目标无广告余额与目标价不可达",()=>{
  const s=choiceState(),r=c.simulateCampaign(s,"A",{...campaignInput,targetMarginPct:15});
  assert.deepStrictEqual([r.targetPrice,r.minUnits],[80,null]);assert.match(r.gap,/无余额/);
  const high=c.simulateCampaign(s,"A",{...campaignInput,targetMarginPct:90});
  assert.deepStrictEqual([high.targetPrice,high.minUnits],[null,null]);assert.match(high.gap,/不可达/)
});
t("G08 销量向上取整且前一件未达标",()=>{
  const r=c.simulateCampaign(choiceState(),"A",{...campaignInput,adSpend:"100.01"});
  assert.strictEqual(r.minUnits,26);assert(r.afterAdMargin>.1);
  assert((r.netProfit*(r.minUnits-1)-100.01)<8*(r.minUnits-1));
  assert.strictEqual(r.afterAdProfit,8.15)
});
t("G09 分以下利润按未舍入值计算销量和盈亏",()=>{
  const s=choiceState(),p=s.sources.demo.products[0];
  Object.assign(p,{price:1.25,purchasePrice:.899});s.markets[0].exchangeRate=1;
  const r=c.simulateCampaign(s,"A",{discountPct:20,adSpend:.1});
  assert.deepStrictEqual([r.netProfit,r.netMargin,r.minUnits,r.afterAdMargin],[0,.001,100,0]);
  p.purchasePrice=.901;
  const loss=c.simulateCampaign(s,"A",{discountPct:20,adSpend:.1});
  assert.deepStrictEqual([loss.netProfit,loss.belowBreakEven,loss.breakEvenPrice,loss.minUnits],[0,true,1.01,null])
});
t("G10 反向汇率、半分进位与目标价同源",()=>{
  const s=choiceState(),p=s.sources.demo.products[0];
  Object.assign(s.markets[0],{exchangeDirection:"LOCAL_TO_CNY",exchangeRate:3});
  Object.assign(p,{price:100.01,purchasePrice:50});
  const r=c.simulateCampaign(s,"A",{discountPct:50,coupon:1,targetMarginPct:20,adSpend:20});
  const pr=c.calculateProfit({...p,price:49.01,market:s.markets[0]});
  assert.deepStrictEqual([r.discountedPrice,r.targetPrice,r.breakEvenPrice,r.netProfit,r.minUnits],[49.01,23.81,18.52,27.44,2]);
  assert.strictEqual(r.targetPrice,pr.targets[20]);assert.strictEqual(r.netMargin,pr.netMargin)
});
t("G11 零广告费与小于余额的广告费均按 1 件达标",()=>{
  const s=choiceState(),r=c.simulateCampaign(s,"A",{discountPct:10});
  assert(r.ok&&r.warnings.length===0);assert.strictEqual(r.adSpend,0);
  assert.deepStrictEqual([r.discountedPrice,r.netProfit,r.targetPrice,r.minUnits,r.afterAdProfit,r.afterAdMargin],[90,21,66.67,1,21,r.netMargin]);
  const small=c.simulateCampaign(s,"A",{discountPct:10,adSpend:.01,targetMarginPct:10});
  assert(small.ok&&small.warnings.length===0);
  assert.deepStrictEqual([small.minUnits,small.afterAdProfit],[1,20.99]);
  assert(Math.abs(small.afterAdMargin-20.99/90)<1e-12);assert(small.afterAdMargin>=.1)
});
t("G12 折后价舍入为零拒绝，亏损叠加目标给出提高幅度",()=>{
  const s=choiceState();
  campaignError(s,"A",{discountPct:"99.999"},/折后价必须大于 0/);
  const r=c.simulateCampaign(s,"A",{discountPct:40,targetMarginPct:20});
  assert(r.ok&&r.belowBreakEven&&r.minUnits===null&&r.afterAdProfit===null&&r.afterAdMargin===null);
  assert.deepStrictEqual([r.discountedPrice,r.targetPrice,r.breakEvenPrice],[60,85.72,66.67]);
  assert.match(r.warnings.join(" "),/低于保本价 66\.67/);
  assert.match(r.warnings.join(" "),/广告前利润率未达标，折后价至少需提高 25\.72 CNY/);
  assert.strictEqual(r.breakEvenRoas,null)
});
t("G13 保本 ROAS 在 4.015 进位，临界点两侧按未舍入利润计算",()=>{
  const s=choiceState(),p=s.sources.demo.products[0];
  s.markets[0].exchangeRate=1;p.purchasePrice=52.27;
  const params={discountPct:19.7},r=c.simulateCampaign(s,"A",params);
  assert.strictEqual(r.ok,true);
  assert.deepStrictEqual([r.originalPrice,r.discountedPrice,r.netProfit,r.breakEvenAcos],[100,80.3,20,24.91]);
  assert.strictEqual(r.breakEvenRoas,4.02);
  for(const [cost,expected] of [[52.269,4.01],[52.271,4.02]]){
    p.purchasePrice=cost;
    const near=c.simulateCampaign(s,"A",params);
    assert.deepStrictEqual([near.ok,near.netProfit,near.breakEvenRoas],[true,20,expected])
  }
  p.purchasePrice=52.18;
  const exact=c.simulateCampaign(s,"A",{discountPct:19.8});
  assert.deepStrictEqual([exact.ok,exact.discountedPrice,exact.netProfit,exact.breakEvenRoas],[true,80.2,20,4.01])
});
t("G14 广告估算器按十进制毛利率舍入保本 ROAS、ACOS 和 CPC",()=>{
  const input={price:100,ctr:.05,cvr:1,cpc:1};
  const r=c.estimateAds({...input,grossMargin:.24906600249066002});
  assert.strictEqual(r.ok,true);assert.strictEqual(r.breakEvenRoas,4.02);
  const half=c.estimateAds({...input,grossMargin:.04015});
  assert.deepStrictEqual([half.ok,half.breakEvenAcos,half.breakEvenCpc,half.breakEvenAcosRatio],[true,4.02,4.02,.04015]);
  for(const [grossMargin,expected] of [[.32,3.13],[.32000000000000006,3.12],[.31999999999999995,3.13],[.24906600249066005,4.01]]){
    const near=c.estimateAds({...input,grossMargin});
    assert.deepStrictEqual([near.ok,near.breakEvenRoas],[true,expected])
  }
});
t("V01 评分卡安全渲染、勾选、复制与下载",()=>{
  const s=choiceState();s.sources.demo.products[0].name="=箱|[1]<b>";
  let copied="";
  const {element:el,downloads,storage}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}});
  const table=el("#selectionTable"),choices=el("#selectionChoices"),count=storage.writes.length;
  assert.match(el(".wrap").innerHTML,/data-go="selection"/);
  assert.match(table.innerHTML,/箱\|\[1\]&lt;b&gt;/);assert.doesNotMatch(choices.innerHTML,/箱\|\[1\]<b>/);
  choices.onchange({target:{value:"2",checked:false}});
  el("#selectionCopy").onclick();el("#selectionCsv").onclick();
  const expected=c.compareSelectionCandidates(s,["A","B"]);
  assert.strictEqual(copied,expected.markdown);assert.strictEqual(downloads[0].text,expected.csv);
  el("#selectionClear").onclick();assert.strictEqual(table.innerHTML,"");assert.strictEqual(el("#selectionCopy").disabled,true);
  el("#selectionCsv").onclick();assert.strictEqual(downloads.length,1);assert.strictEqual(el("#selectionMarkdown").value,"");
  assert.strictEqual(storage.writes.length,count)
});
t("V02 模拟联动、亏损警示与无效输入清屏",()=>{
  const s=choiceState();s.sources.demo.products[1].name='滤杯<img>';
  const {element:el}=reviewPage(s),panel=el("#campaignResult"),picker=el("#campaignProduct");
  picker.focus=()=>{};el("#selectionTable").onclick({target:{dataset:{simulate:"B"}}});
  assert.strictEqual(picker.value,"B");assert.match(picker.innerHTML,/滤杯&lt;img&gt;/);
  const coupon=el("#campaignCoupon"),target=el("#campaignTarget"),discount=el("#campaignDiscount");
  coupon.value="10";target.value="10";target.oninput();
  assert.match(panel.innerHTML,/80 CNY.*25 件/);assert.match(el("#campaignText").value,/滤杯&lt;img&gt;/);
  discount.value="30";discount.oninput();assert.match(panel.innerHTML,/role="alert".*loss.*低于保本价 66\.67/);
  discount.value="0";discount.oninput();
  assert.match(panel.innerHTML,/降价百分比/);assert.doesNotMatch(panel.innerHTML,/table|66\.67/);
  assert.strictEqual(el("#campaignText").value,"");assert.strictEqual(el("#campaignCopy").disabled,true)
});
t("V03 复制回退选中全文与切换来源清空旧结果",()=>{
  const {element:el}=reviewPage(choiceState());
  for(const [button,preview,area,heading] of [
    ["#campaignCopy","#campaignPreview","#campaignText",/^# 情景模拟/],
    ["#selectionCopy","#selectionPreview","#selectionMarkdown",/^# 选品对比/]
  ]){
    const field=el(area);let selected="";
    field.focus=()=>{};field.select=()=>{selected=field.value};el(button).onclick();
    assert(el(preview).open);assert.match(selected,heading);assert.strictEqual(selected,field.value)
  }
  const source=el("#selectionSource");source.value="imported";source.onchange();
  assert.strictEqual(el("#selectionTable").innerHTML,"");assert.strictEqual(el("#campaignText").value,"");
  assert.strictEqual(el("#selectionMarkdown").value,"");assert.match(el("#campaignResult").innerHTML,/添加商品/);
  assert(el("#campaignCopy").disabled&&el("#selectionCsv").disabled)
});
t("V04 模拟复制与警示中的币种转义",()=>{
  const s=choiceState();s.markets[0].currency="<a>|[x]";
  let copied="";
  const {element:el}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}});
  const input=el("#campaignDiscount");input.value="40";input.oninput();el("#campaignCopy").onclick();
  const panel=el("#campaignResult").innerHTML;
  assert.match(panel,/低于保本价 66\.67 &lt;A&gt;\|\[X\]/);assert.doesNotMatch(panel,/<a>/i);
  assert.strictEqual(copied,el("#campaignText").value);
  assert(copied.includes("金额单位 &lt;A&gt;\\|\\[X\\]"));assert.match(copied,/警示 · 折后价低于保本价/);
  assert.doesNotMatch(copied,/[<\r]|(?<!\\)[|\[]/)
});
t("V05 最多勾选五件，应用权重后保留选择并重排",()=>{
  const s=choiceState();
  for(const id of ["D","E","F"])s.sources.demo.products.push({...s.sources.demo.products[0],id});
  const {element:el}=reviewPage(s);
  function check(index){
    const target={value:String(index),checked:true};
    el("#selectionChoices").onchange({target});return target.checked
  }
  assert(check(3)&&check(4));assert.strictEqual(check(5),false);
  assert.match(el("#toast").textContent,/最多选择 5 件/);
  el("#weightDemand").value="0";el("#weightCompetition").value="100";el("#weightLogistics").value="0";
  el("#applyWeights").onclick();
  assert.match(el("#selectionCount").textContent,/已选 5/);
  const table=el("#selectionTable").innerHTML;
  assert.strictEqual((table.match(/data-simulate=/g)||[]).length,5);
  assert.match(table,/竞争 100%/);assert.match(table,/data-simulate="B".*data-simulate="A"/);
  assert.doesNotMatch(table,/data-simulate="F"/)
});
t("V06 缺维度与并列时页面表格与 CSV、Markdown 导出一致",()=>{
  const s=choiceState();
  Object.assign(s.sources.demo.products[1],{demandScore:90.01,competitorCount:4});
  s.sources.demo.products.push({...s.sources.demo.products[2],id:"D",name:"缺物流",weightKg:null,demandScore:70,competitorCount:10});
  const {element:el,downloads}=reviewPage(s);
  el("#selectionChoices").onchange({target:{value:"3",checked:true}});
  const table=el("#selectionTable").innerHTML;
  assert.strictEqual((table.match(/<strong>90<\/strong>S<small>第 1 名<\/small>/g)||[]).length,2);
  assert.match(table,/<strong>62<\/strong>B<small>第 3 名<\/small>/);
  assert.match(table,/<td class="unscored">未评分（数据不足）<small>待补 物流成本占比<\/small><\/td>/);
  assert.match(table,/data-simulate="A".*data-simulate="D"/);assert.match(table,/需求热度 90\.01/);assert.match(table,/物流成本占比 0%/);
  assert.match(table,/<span class="unscored">未评分（数据不足）<\/span><\/td><\/tr><tr><th scope="row">促销测算/);
  el("#selectionCsv").onclick();
  const parsed=c.parseCsv(downloads[0].text);
  assert.deepStrictEqual(Array.from(parsed.rows.slice(1),x=>[x[1],x[2],x[11],x[12],x[13]]),[
    ["1","A","90","S",""],["1","B","90","S",""],["3","C","62","B",""],["不排名","D","未评分（数据不足）","未评分（数据不足）","物流成本占比"]
  ]);
  assert.match(el("#selectionMarkdown").value,/- 不排名 · 缺物流 · D · t · 未评分（数据不足）/);
  assert.match(el("#selectionMarkdown").value,/需求热度 90\.01（90\.01 分）/);
  assert.strictEqual(el("#selectionNotice").innerHTML,"")
});
// v3.7 固定回归，全部通过生产纯函数或页面事件验证，原有断言保持不变。
function forecastFixture(values=[10,20,30]){
  const s=choiceState();s.sources.demo.products=[{...pricingItem,id:"A",name:"普通商品"}];
  s.sources.demo.snapshots=values.map((price,i)=>({productId:"A",date:"2026-12-"+(20+i),price,sales:100+20*i,rating:4.7}));
  return s
}
function forecastMetric(s,metric="price",options){return c.forecastSnapshots(s,options).rows.find(x=>x.metric===metric)}
function actionFixture(){
  const s=choiceState(),base={...pricingItem,name:"普通商品"};
  s.sources.demo.products=[{...base,id:"Z"},{...base,id:"C",purchasePrice:60},{...base,id:"B",purchasePrice:90},{...base,id:"A",riskLevel:"high"}];
  return s
}
t("F01 上升直线返回日期、斜率、截距与下一日预测",()=>{
  const r=c.forecastSnapshots(forecastFixture()),p=r.rows[0],sales=r.rows[1];
  assert.strictEqual(r.ok,true);assert.strictEqual(r.endDate,"2026-12-22");
  assert.deepStrictEqual([p.sampleCount,p.startDate,p.endDate,p.slope,p.intercept,p.rSquared,p.predictionDate,p.predictionValue],[3,"2026-12-20","2026-12-22",10,10,1,"2026-12-23",40]);
  assert.deepStrictEqual([sales.label,sales.slope,sales.intercept,sales.predictionValue],["近30天销量",20,100,160])
});
t("F02 下降直线保留负斜率且允许零预测",()=>{
  const p=forecastMetric(forecastFixture([30,20,10]));
  assert.deepStrictEqual([p.status,p.slope,p.intercept,p.rSquared,p.predictionValue,p.warnings.length],["ok",-10,30,1,0,0])
});
t("F03 水平小数序列的R²分母为零返回null",()=>{
  const s=forecastFixture([4.9,4.9,4.9]),p=forecastMetric(s);
  assert.deepStrictEqual([p.sampleCount,p.slope,p.intercept,p.rSquared,p.predictionValue],[3,0,4.9,null,4.9]);
  assert.doesNotMatch(c.forecastSnapshots(s).csv,/NaN|Infinity/);assert.match(c.forecastSnapshots(s).markdown,/未定义/)
});
t("F04 零、一、二个样本均不输出预测且不改状态",()=>{
  for(const values of [[],[10],[10,20]]){
    const s=forecastFixture(values),before=structuredClone(s),p=forecastMetric(s);
    assert.strictEqual(p.sampleCount,values.length);assert.strictEqual(p.status,"insufficient");
    assert.deepStrictEqual([p.slope,p.intercept,p.rSquared,p.predictionDate,p.predictionValue],[null,null,null,null,null]);
    assert.match(p.message,/样本不足/);assert.deepStrictEqual(structuredClone(s),before)
  }
});
t("F05 同日期重复记录聚合为一个点且无法预测",()=>{
  const s=forecastFixture();s.sources.demo.snapshots.forEach(x=>x.date="2026-12-20");const p=forecastMetric(s);
  assert.deepStrictEqual([p.sampleCount,p.points[0].value,p.status,p.predictionValue],[1,20,"insufficient",null])
});
t("F06 同日均值复用既有快照口径再回归",()=>{
  const s=forecastFixture([10,30,40]);s.sources.demo.snapshots.push({productId:"A",date:"2026-12-20",price:30});
  const p=forecastMetric(s);assert.deepStrictEqual(Array.from(p.points,x=>x.value),[20,30,40]);
  assert.deepStrictEqual([p.sampleCount,p.slope,p.intercept,p.predictionValue],[3,10,20,50])
});
t("F07 缺失与非法指标不补零且各指标独立计样本",()=>{
  const s=forecastFixture([10,"",30,null,50]);s.sources.demo.snapshots.forEach(x=>{x.sales=null;x.rating=null});
  s.sources.demo.snapshots[1].sales=40;
  for(const price of [NaN,Infinity,"bad","0x10",-1])s.sources.demo.snapshots.push({productId:"A",date:"2026-12-21",price,sales:1.5,rating:6});
  const r=c.forecastSnapshots(s),p=r.rows[0];
  assert.deepStrictEqual(Array.from(p.points,x=>x.value),[10,30,50]);assert.deepStrictEqual([p.sampleCount,p.slope,p.predictionValue],[3,10,60]);
  assert.deepStrictEqual(Array.from(r.rows,x=>x.sampleCount),[3,1,0]);assert.strictEqual(r.rows[1].predictionValue,null)
});
t("F08 缺日按真实自然日间距计算每日斜率",()=>{
  const s=forecastFixture();s.sources.demo.snapshots[1].date="2026-12-22";s.sources.demo.snapshots[2].date="2026-12-24";
  const p=forecastMetric(s);assert.deepStrictEqual([p.slope,p.intercept,p.predictionDate,p.predictionValue],[5,10,"2026-12-25",35])
});
t("F09 非法预测选项严格拒绝且无导出无状态写入",()=>{
  const s=forecastFixture(),before=structuredClone(s);
  for(const o of [null,[],{days:0},{days:-1},{days:1.5},{days:"3"},{days:NaN},{days:Infinity},{days:3661},{minSamples:0},{minSamples:2},{minSamples:-1},{minSamples:3.5},{endDate:"2026-02-30"},{endDate:1},{metricLabels:{bad:"x"}},{metricLabels:{price:""}},{unknown:1}]){
    const r=c.forecastSnapshots(s,o);assert.strictEqual(r.ok,false);assert(r.errors.length>0);
    assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);assert.deepStrictEqual(structuredClone(s),before)
  }
});
t("F10 明确窗口排除窗外、非法日期与未来记录",()=>{
  const s=forecastFixture();s.sources.demo.snapshots.push({productId:"A",date:"2026-12-19",price:900},{productId:"A",date:"2026-12-23",price:999},{productId:"A",date:"2026-02-30",price:999});
  const p=forecastMetric(s,"price",{days:3,endDate:"2026-12-22"});
  assert.deepStrictEqual([p.sampleCount,p.slope,p.predictionValue],[3,10,40]);
  const limited=forecastMetric(s,"price",{days:2,endDate:"2026-12-22"});assert.deepStrictEqual([limited.sampleCount,limited.predictionValue],[2,null])
});
t("F11 非负指标的负预测保留数学值并明确警示",()=>{
  const r=c.forecastSnapshots(forecastFixture([5,3,1])),p=r.rows[0];
  assert.deepStrictEqual([p.slope,p.predictionValue,p.status],[-2,-1,"ok"]);assert.strictEqual(p.warnings.length,1);
  assert.match(p.warnings[0],/负预测值.*保留/);assert.match(r.csv,/负预测值/);assert.match(r.markdown,/负预测值/);assert.strictEqual(r.warnings.length,1)
});
t("F12 商品与来源隔离且不混合不同币种",()=>{
  const s=forecastFixture();s.markets.push({...m,id:"u",name:"第二市场",currency:"USD"});
  s.sources.demo.products.push({...pricingItem,id:"B",marketId:"u"});
  s.sources.demo.snapshots.push(...[100,200,300].map((price,i)=>({productId:"B",date:"2026-12-"+(20+i),price})),{productId:"ghost",date:"2026-12-29",price:9999});
  const r=c.forecastSnapshots(s);assert.deepStrictEqual(Array.from(r.rows.filter(x=>x.metric==="price"),x=>[x.productId,x.currency,x.predictionValue]),[["A","CNY",40],["B","USD",400]]);
  assert.strictEqual(c.forecastSnapshots(s,{productId:"B"}).rows.length,3);assert.strictEqual(c.forecastSnapshots(s,{productId:"ghost"}).ok,false);
  s.activeSource="imported";const empty=c.forecastSnapshots(s);assert.strictEqual(empty.rows.length,0);assert.match(empty.message,/暂无商品/)
});
t("F13 预测CSV保护四种公式前缀的商品名和指标名",()=>{
  for(const name of ["=x","+x","-x","@x"]){
    const s=forecastFixture();s.sources.demo.products[0].name=name;
    const csv=c.forecastSnapshots(s,{metricLabels:{price:name}}).csv,parsed=c.parseCsv(csv);
    assert.deepStrictEqual([parsed.rows[1][2],parsed.rows[1][4]],["'"+name,"'"+name]);assert.strictEqual(parsed.errors.length,0)
  }
});
t("F14 预测Markdown转义用户名称、市场、指标及换行",()=>{
  const s=forecastFixture(),text="x|[<"+String.fromCharCode(10)+"y";s.sources.demo.products[0].name=text;s.markets[0].name=text;
  const md=c.forecastSnapshots(s,{metricLabels:{price:text}}).markdown,escaped="x"+String.fromCharCode(92)+"|"+String.fromCharCode(92)+"[&lt; y";
  assert(md.includes(escaped));assert.strictEqual(md.includes(text),false);assert.strictEqual(md.includes("<"),false);
  assert.strictEqual(md.split(escaped).length-1,7)
});
t("F15 非完美拟合的R²与预测匹配固定数学结果",()=>{
  const p=forecastMetric(forecastFixture([10,20,20]));
  assert.strictEqual(p.slope,5);assert(Math.abs(p.intercept-35/3)<1e-12);assert(Math.abs(p.rSquared-.75)<1e-12);assert(Math.abs(p.predictionValue-80/3)<1e-12)
});
t("F16 预测只读且提高样本门槛不会伪造值",()=>{
  const s=forecastFixture();s.sources.demo.snapshots.reverse();const before=structuredClone(s),r=c.forecastSnapshots(s,{minSamples:4});
  assert.strictEqual(r.rows[0].predictionValue,null);assert.strictEqual(r.rows[0].sampleCount,3);assert.deepStrictEqual(structuredClone(s),before)
});
t("L01 行动清单分档并汇总高风险、亏损与低利润原因",()=>{
  const r=c.buildActionList(actionFixture());assert.strictEqual(r.ok,true);
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.level,x.score]),[["A","P0",90],["B","P0",90],["C","P1",90],["Z","P2",90]]);
  assert.deepStrictEqual([r.counts.P0,r.counts.P1,r.counts.P2],[2,1,1]);
  assert.deepStrictEqual(Array.from(r.rows[0].reasonCodes),["HIGH_RISK"]);assert.deepStrictEqual(Array.from(r.rows[1].reasonCodes),["NEGATIVE_PROFIT"]);
  assert.deepStrictEqual(Array.from(r.rows[2].reasonCodes),["LOW_MARGIN"]);assert.deepStrictEqual(Array.from(r.rows[3].reasonCodes),["ROUTINE_REVIEW"])
});
t("L02 级别、分值、ID升序且缺分值在同级末尾",()=>{
  const s=choiceState(),base={...pricingItem,name:"普通商品",riskLevel:"medium"};
  s.sources.demo.products=[{...base,id:"B"},{...base,id:"A"},{...base,id:"Z",demandScore:80},{...base,id:"0",weightKg:null}];
  const before=structuredClone(s),r=c.buildActionList(s);
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.level,x.score]),[["Z","P1",86],["A","P1",90],["B","P1",90],["0","P1",null]]);assert.deepStrictEqual(structuredClone(s),before)
});
t("L03 零权重维度缺失仍无完整分值与评级",()=>{
  const s=choiceState();s.settings.weights={demand:100,competition:0,logistics:0};s.sources.demo.products=[{...pricingItem,weightKg:null}];
  const r=c.buildActionList(s),x=r.rows[0];assert.deepStrictEqual([x.level,x.score,x.grade,x.weightedScore,x.ruleScore],["P1",null,null,null,null]);
  assert.deepStrictEqual(Array.from(x.reasonCodes),["DATA_INSUFFICIENT","COMPLIANCE_REVIEW"]);assert.match(r.csv,/未评分（数据不足）/);assert.match(r.markdown,/未评分/);
  assert.strictEqual(c.buildActionList(s,{scoreMode:"rule"}).rows[0].score,null)
});
t("L04 空商品和全缺数据返回空列表及说明",()=>{
  const s=choiceState();s.sources.demo.products=[];let r=c.buildActionList(s);assert.strictEqual(r.ok,true);assert.strictEqual(r.rows.length,0);assert.match(r.message,/暂无/);
  s.sources.demo.products=[{id:"N",name:"待补",marketId:"t"}];r=c.buildActionList(s);
  assert.deepStrictEqual([r.ok,r.rows.length,r.excluded,r.counts.P0,r.counts.P1,r.counts.P2],[true,0,1,0,0,0]);assert.match(r.message,/数据不足/);assert.match(r.markdown,/未分档 1/)
});
t("L05 市场和级别可组合筛选且计数随筛选更新",()=>{
  const s=actionFixture();s.markets.push({...m,id:"u",name:"第二市场"});s.sources.demo.products[1].marketId="u";
  const r=c.buildActionList(s,{marketId:"t",level:"P0"});
  assert.deepStrictEqual(Array.from(r.rows,x=>x.productId),["A","B"]);assert.deepStrictEqual([r.counts.P0,r.counts.P1,r.counts.P2],[2,0,0]);
  assert.deepStrictEqual(Array.from(c.buildActionList(s,{marketId:"u"}).rows,x=>x.productId),["C"]);assert.strictEqual(c.buildActionList(s,{level:"P1",marketId:"t"}).rows.length,0)
});
t("L06 行动清单复用利润、保本和目标价口径",()=>{
  const s=forecastFixture(),x=c.buildActionList(s).rows[0];
  assert.deepStrictEqual([x.netProfit,x.netMargin,x.breakEvenPrice,x.targetPrice,x.weightedScore],[30,.3,66.67,85.72,90]);
  assert.strictEqual(c.buildActionList(s,{scoreMode:"rule"}).rows[0].score,85);
  s.markets[0].exchangeRate=1;s.sources.demo.products[0].purchasePrice=70;assert.strictEqual(c.buildActionList(s).rows[0].reasonCodes.includes("LOW_MARGIN"),false)
});
t("L07 竞品定位只用同市场同明确币种最新价",()=>{
  const s=forecastFixture();s.sources.demo.competitors=bandRows([10,20,30,40]).concat(bandRows([900],"us","USD"));
  const x=c.buildActionList(s).rows[0];assert.deepStrictEqual([x.level,x.position],["P1","高于 P75"]);assert.deepStrictEqual(Array.from(x.reasonCodes),["ABOVE_PRICE_BAND"])
});
t("L08 品类提示仅作观察复核并保留中文建议",()=>{
  const s=forecastFixture();s.sources.demo.products[0].name="收纳箱";const x=c.buildActionList(s).rows[0];
  assert.deepStrictEqual([x.level,x.reasonCodes.length],["P2",1]);assert.strictEqual(x.reasonCodes[0],"COMPLIANCE_REVIEW");assert.match(x.reasons[0].message,/通用品类提示，待核实/);assert.match(x.actions[0],/仅为复核提醒/)
});
t("L09 非法清单参数与权重严格拒绝且不改状态",()=>{
  const s=actionFixture(),before=structuredClone(s);
  for(const options of [null,[],{weights:{demand:0,competition:0,logistics:0}},{weights:{demand:-1,competition:51,logistics:50}},{weights:{demand:NaN,competition:50,logistics:50}},{marketId:1},{level:"P3"},{scoreMode:"other"},{extra:1}]){
    const r=c.buildActionList(s,options);assert.strictEqual(r.ok,false);assert(r.errors.length>0);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);assert.deepStrictEqual(structuredClone(s),before)
  }
});
t("L10 行动CSV四种公式前缀防护与Markdown转义",()=>{
  for(const name of ["=x","+x","-x","@x"]){
    const s=forecastFixture();s.sources.demo.products[0].name=name;const parsed=c.parseCsv(c.buildActionList(s).csv);assert.strictEqual(parsed.rows[1][3],"'"+name)
  }
  const s=forecastFixture(),text="x|[<"+String.fromCharCode(10)+"y";s.sources.demo.products[0].name=text;s.markets[0].name=text;
  const md=c.buildActionList(s).markdown,escaped="x"+String.fromCharCode(92)+"|"+String.fromCharCode(92)+"[&lt; y";
  assert.strictEqual(md.split(escaped).length-1,2);assert.strictEqual(md.includes(text),false);assert.strictEqual(md.includes("<"),false)
});
t("L11 缺少市场、部分规则分与真实零值分别处理",()=>{
  const s=forecastFixture();s.markets=[];let x=c.buildActionList(s).rows[0];assert.strictEqual(x.ruleScore,null);assert.strictEqual(x.netProfit,null);assert(x.reasonCodes.includes("DATA_INSUFFICIENT"));
  s.sources.demo.products=[{id:"N",name:"普通商品",weightKg:0}];x=c.buildActionList(s).rows[0];assert.strictEqual(x.score,null);assert.strictEqual(x.level,"P1");
  const repeated=forecastFixture();repeated.sources.demo.products.push({...repeated.sources.demo.products[0]});
  for(const fn of [c.forecastSnapshots,c.buildActionList]){const r=fn(repeated);assert.strictEqual(r.ok,false);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])}
});
t("L12 低评分触发与既有55分和60分边界一致",()=>{
  const s=forecastFixture();s.sources.demo.products[0].demandScore=0;s.sources.demo.products[0].competitorCount=20;
  let x=c.buildActionList(s).rows[0];assert.strictEqual(x.score,30);assert.deepStrictEqual(Array.from(x.reasonCodes),["LOW_WEIGHTED_SCORE"]);
  s.settings.weights={demand:100,competition:0,logistics:0};s.sources.demo.products[0].demandScore=55;x=c.buildActionList(s).rows[0];
  assert.strictEqual(x.score,55);assert.strictEqual(x.level,"P2");
  s.sources.demo.products[0].demandScore=54.9;x=c.buildActionList(s).rows[0];assert.strictEqual(x.score,54.9);assert.strictEqual(x.level,"P1");
  Object.assign(s.sources.demo.products[0],{demandScore:90,competitorCount:31,purchasePrice:75,sales30:500,rating:4.7});
  x=c.buildActionList(s,{scoreMode:"rule"}).rows[0];assert.strictEqual(x.ruleScore,60);assert.strictEqual(x.reasonCodes.includes("LOW_RULE_SCORE"),false);
  s.sources.demo.products[0].rating=4.4;x=c.buildActionList(s,{scoreMode:"rule"}).rows[0];assert.strictEqual(x.ruleScore,56);assert.strictEqual(x.reasonCodes.includes("LOW_RULE_SCORE"),true)
});
t("L13 切换来源只读取当前商品且两个接口支持冻结状态",()=>{
  const s=forecastFixture();s.sources.imported.products=[{...s.sources.demo.products[0],id:"I",name:"导入商品",riskLevel:"high"}];s.activeSource="imported";
  function freezeTree(x){if(x&&typeof x==="object"){Object.values(x).forEach(freezeTree);Object.freeze(x)}return x}
  freezeTree(s);const r=c.buildActionList(s),f=c.forecastSnapshots(s);
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.level,x.score]),[["I","P0",90]]);assert.strictEqual(r.source,"已导入");
  assert.deepStrictEqual(Array.from(f.rows,x=>[x.productId,x.sampleCount,x.predictionValue]),[["I",0,null],["I",0,null],["I",0,null]]);assert.strictEqual(f.endDate,null)
});
t("W01 新面板入口、HTML转义和Markdown预览",()=>{
  const s=forecastFixture();s.sources.demo.products[0].name="<img src=x> | [商品";s.markets[0].name="<市场>";
  const {element:el}=reviewPage(s);
  assert.match(el("#view-trends").innerHTML,/趋势预测/);assert.match(el("#nav").innerHTML,/data-view="actions"/);assert.match(el("#view-overview").innerHTML,/查看行动清单/);
  for(const id of ["#forecastTable","#actionTable"]){assert.match(el(id).innerHTML,/&lt;img src=x&gt;/);assert.doesNotMatch(el(id).innerHTML,/<img/)}
  assert.match(el("#actionTable").innerHTML,/&lt;市场&gt;/);assert.match(el("#forecastProduct").innerHTML,/&lt;img/);assert.match(el("#actionMarket").innerHTML,/&lt;市场&gt;/);
  assert.match(el("#forecastMarkdown").value,/^# 趋势预测/);assert.match(el("#actionMarkdown").value,/^# 选品行动清单/);assert.strictEqual(el("#forecastSource").textContent,"演示数据")
});
t("W02 面板筛选、下载、复制复用纯函数且不写状态",()=>{
  const s=forecastFixture();let copied="";const {element:el,downloads,storage}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}}),writes=storage.writes.length;
  el("#forecastProduct").value="A";el("#forecastProduct").onchange();el("#forecastDays").value="7";el("#forecastDays").onchange();
  el("#forecastCsv").onclick();el("#forecastCopy").onclick();const f=c.forecastSnapshots(s,{days:7,productId:"A"});assert.strictEqual(downloads[0].text,f.csv);assert.strictEqual(copied,f.markdown);
  el("#actionMarket").value="t";el("#actionMarket").onchange();el("#actionLevel").value="P2";el("#actionLevel").onchange();el("#actionMode").value="rule";el("#actionMode").onchange();
  el("#actionCsv").onclick();el("#actionCopy").onclick();const a=c.buildActionList(s,{marketId:"t",level:"P2",scoreMode:"rule"});assert.strictEqual(downloads[1].text,a.csv);assert.strictEqual(copied,a.markdown);
  assert.deepStrictEqual(downloads.map(x=>x.name),["crossborder-forecast.csv","crossborder-actions.csv"]);assert.strictEqual(storage.writes.length,writes)
});
t("W03 来源切换清空旧面板并禁止空清单下载",()=>{
  const {element:el,downloads}=reviewPage(forecastFixture());el("#sourceSelect").value="imported";el("#sourceSelect").onchange();
  assert.match(el("#forecastTable").innerHTML,/暂无可预测商品/);assert.match(el("#actionTable").innerHTML,/暂无行动清单/);
  assert.strictEqual(el("#forecastSource").textContent,"已导入");assert.strictEqual(el("#actionSource").textContent,"已导入");
  assert.strictEqual(el("#forecastCsv").disabled,true);assert.strictEqual(el("#actionCsv").disabled,true);
  el("#forecastCsv").onclick();el("#actionCsv").onclick();assert.strictEqual(downloads.length,0);assert.doesNotMatch(el("#actionMarkdown").value,/普通商品/)
});
t("W04 两种报告复制失败均展开并选中全文",()=>{
  const {element:el}=reviewPage(forecastFixture());
  for(const prefix of ["forecast","action"]){
    let selected="",focused=0;const area=el("#"+prefix+"Markdown");area.focus=()=>focused++;area.select=()=>selected=area.value;
    el("#"+prefix+"Copy").onclick();assert.strictEqual(el("#"+prefix+"Preview").open,true);assert.strictEqual(focused,1);assert.strictEqual(selected,area.value);assert(selected.length>100)
  }
});
t("W05 全缺数据与样本不足的页面明确显示空态",()=>{
  const s=forecastFixture([]);s.sources.demo.products=[{id:"N",name:"待补",marketId:"t"}];const {element:el}=reviewPage(s);
  assert.match(el("#forecastTable").innerHTML,/样本不足/);assert.match(el("#forecastTable").innerHTML,/无法预测/);assert.match(el("#actionNotice").textContent,/数据不足/);assert.strictEqual(el("#actionCsv").disabled,true);
  assert.match(el("#actionTable").innerHTML,/暂无行动清单/)
});
// v3.8 固定输入回归，沿用生产纯函数与现有页面替身。
function restockFixture(sales=[300,300,300]){
  const s=forecastFixture();s.markets[0].exchangeRate=1;s.sources.demo.products[0].purchasePrice=10;
  s.sources.demo.snapshots=sales.map((value,i)=>({productId:"A",date:"2026-12-"+(20+i),sales:value,price:100}));return s
}
const restockOptions={leadDays:5,safetyDays:2,coverageDays:10,stockByProduct:{A:40}};
function marketFixture(){
  const s=restockFixture();s.markets.push({...s.markets[0],id:"u",name:"空市场",currency:"USD"});
  s.sources.demo.products[0].name="收纳箱";s.sources.demo.products.push({...s.sources.demo.products[0],id:"B",name:"普通商品",purchasePrice:50,demandScore:50,competitorCount:0,riskLevel:"medium"});
  s.sources.demo.competitors=bandRows([80,100]);return s
}
t("R01 固定销量手算补货、可售天数、安全库存和资金",()=>{
  const r=c.planRestock(restockFixture(),restockOptions),x=r.rows[0];assert.strictEqual(r.ok,true);
  assert.deepStrictEqual([x.sampleCount,x.meanSales30,x.dailyDemand,x.stock,x.sellableDays,x.safetyStock,x.recommendedQuantity,x.estimatedFunds],[3,300,10,40,4,20,130,1300]);
  assert.deepStrictEqual([r.summary.productCount,r.summary.plannedCount,r.summary.urgentCount,r.summary.replenishCount,r.summary.totalQuantity,r.summary.totalFunds],[1,1,1,1,130,1300])
});
t("R02 补货量按整数或箱规精确向上取整",()=>{
  const s=restockFixture([33,33,33]),options={leadDays:1,safetyDays:1,coverageDays:1,stockByProduct:{A:1}};
  const one=c.planRestock(s,options).rows[0],box=c.planRestock(s,{...options,packSize:4}).rows[0];
  assert.deepStrictEqual([one.dailyDemand,one.safetyStock,one.recommendedQuantity,one.estimatedFunds],[1.1,2,3,30]);
  assert.deepStrictEqual([box.packSize,box.recommendedQuantity,box.estimatedFunds],[4,4,40]);
  const exact=c.planRestock(restockFixture([30,30,30]),{...options,stockByProduct:{A:0},packSize:3}).rows[0];assert.strictEqual(exact.recommendedQuantity,3)
});
t("R03 无销量与不足三日不伪造计划和零需求",()=>{
  for(const values of [[],[300],[300,300],[null,null,null]]){const r=c.planRestock(restockFixture(values),restockOptions),x=r.rows[0];
    assert.deepStrictEqual([x.status,x.dailyDemand,x.recommendedQuantity,x.stockoutDate,x.estimatedFunds],["insufficient",null,null,null,null]);
    assert.match(x.warnings.join("；"),/销量数据不足/);assert.strictEqual(r.summary.totalQuantity,null)
  }
  const same=restockFixture();same.sources.demo.snapshots.forEach(x=>x.date="2026-12-20");assert.strictEqual(c.planRestock(same,restockOptions).rows[0].sampleCount,1)
});
t("R04 真实零销量与缺失销量明确区分",()=>{
  const x=c.planRestock(restockFixture([0,0,0]),restockOptions).rows[0];
  assert.deepStrictEqual([x.status,x.dailyDemand,x.recommendedQuantity,x.sellableDays,x.stockoutDate,x.estimatedFunds],["no_demand",0,0,null,null,0]);assert.match(x.warnings.join("；"),/有效观测销量均为零/)
});
t("R05 库存高于覆盖需求时无需补货",()=>{
  const r=c.planRestock(restockFixture(),{...restockOptions,stockByProduct:{A:200}}),x=r.rows[0];
  assert.deepStrictEqual([x.recommendedQuantity,x.risk,x.sellableDays,x.estimatedFunds],[0,"normal",20,0]);assert.strictEqual(r.summary.replenishCount,0)
});
t("R06 缺货日按基准日和可售天数整数部分推演",()=>{
  const s=restockFixture(),a=c.planRestock(s,restockOptions).rows[0],b=c.planRestock(s,{...restockOptions,stockByProduct:{A:45}}).rows[0];
  assert.deepStrictEqual([a.asOfDate,a.stockoutDate,a.risk],["2026-12-22","2026-12-26","urgent"]);
  assert.deepStrictEqual([b.sellableDays,b.stockoutDate],[4.5,"2026-12-26"]);
  assert.strictEqual(c.planRestock(s,{...restockOptions,stockByProduct:{A:0}}).rows[0].stockoutDate,"2026-12-22")
});
t("R07 无售价或采购价时资金为空且保留数量计划",()=>{
  for(const field of ["price","purchasePrice"]){const s=restockFixture();s.sources.demo.products[0][field]=null;
    const r=c.planRestock(s,restockOptions),x=r.rows[0];assert.deepStrictEqual([x.recommendedQuantity,x.estimatedFunds],[130,null]);assert.match(x.warnings.join("；"),/缺少有效售价或采购价/);assert.strictEqual(r.summary.totalFunds,null)
  }
});
t("R08 提前期安全天数箱规及库存非法输入严格拒绝",()=>{
  const s=restockFixture(),before=structuredClone(s);
  for(const option of [null,[],{leadDays:-1},{leadDays:1.5},{leadDays:NaN},{leadDays:"5"},{safetyDays:-1},{safetyDays:1.5},{coverageDays:0},{packSize:0},{packSize:1.5},{stockByProduct:{A:-1}},{stockByProduct:{A:1.2}},{stockByProduct:{A:Infinity}},{stockByProduct:{ghost:1}},{stockByProduct:[]},{days:0},{endDate:"2026-02-30"},{extra:1}]){
    const r=c.planRestock(s,option);assert.strictEqual(r.ok,false);assert(r.errors.length>0);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);assert.deepStrictEqual(structuredClone(s),before)
  }
});
t("R09 缺货风险优先并按建议量和ID稳定升序",()=>{
  const s=restockFixture(),base=s.sources.demo.products[0];s.sources.demo.products=[{...base,id:"B"},{...base,id:"A"},{...base,id:"C"},{...base,id:"D"},{...base,id:"E"}];
  s.sources.demo.snapshots=s.sources.demo.products.flatMap(p=>[20,21,22].map(d=>({productId:p.id,date:"2026-12-"+d,sales:300})));
  const r=c.planRestock(s,{...restockOptions,stockByProduct:{A:40,B:40,C:50,D:60,E:200}});
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.risk,x.recommendedQuantity]),[["C","urgent",120],["A","urgent",130],["B","urgent",130],["D","watch",110],["E","normal",0]])
});
t("R10 补货CSV商品名四种公式前缀均保护",()=>{
  for(const name of ["=x","+x","-x","@x"]){const s=restockFixture();s.sources.demo.products[0].name=name;const csv=c.parseCsv(c.planRestock(s,restockOptions).csv);assert.strictEqual(csv.rows[1][2],"'"+name);assert.strictEqual(csv.errors.length,0)}
});
t("R11 补货Markdown转义名称市场及换行",()=>{
  const s=restockFixture(),text="x|[<"+String.fromCharCode(10)+"y";s.sources.demo.products[0].name=text;s.markets[0].name=text;
  const md=c.planRestock(s,restockOptions).markdown,safe="x"+String.fromCharCode(92)+"|"+String.fromCharCode(92)+"[&lt; y";
  assert.strictEqual(md.split(safe).length-1,2);assert.strictEqual(md.includes(text),false);assert.strictEqual(md.includes("<"),false)
});
t("R12 库存缺失不按零处理且空商品返回空列表",()=>{
  const s=restockFixture(),r=c.planRestock(s),x=r.rows[0];assert.deepStrictEqual([x.stock,x.recommendedQuantity,x.estimatedFunds],[null,null,null]);assert.match(x.warnings.join("；"),/库存数据不足/);
  s.sources.demo.products=[];const empty=c.planRestock(s);assert.strictEqual(empty.ok,true);assert.strictEqual(empty.rows.length,0);assert.strictEqual(empty.summary.productCount,0);assert.match(empty.message,/暂无商品/)
});
t("R13 使用日均值而非销量外推且不更改冻结状态",()=>{
  const s=restockFixture([270,300,330]),before=structuredClone(s);
  function freezeAll(o){if(o&&typeof o==="object"){Object.values(o).forEach(freezeAll);Object.freeze(o)}}freezeAll(s);const x=c.planRestock(s,restockOptions).rows[0];
  assert.deepStrictEqual([x.meanSales30,x.dailyDemand,x.recommendedQuantity],[300,10,130]);assert.deepStrictEqual(structuredClone(s),before)
});
t("R14 采购资金半分精确四舍五入",()=>{
  const s=restockFixture([1,1,1]);s.sources.demo.products[0].purchasePrice=.005;const x=c.planRestock(s,{leadDays:0,safetyDays:0,coverageDays:1,stockByProduct:{A:0}}).rows[0];
  assert.deepStrictEqual([x.recommendedQuantity,x.estimatedFunds],[1,.01])
});
t("R15 极大量拒绝伪造安全整数并隔离来源",()=>{
  const s=restockFixture([Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER]);
  const x=c.planRestock(s,{leadDays:3660,safetyDays:3660,coverageDays:3660,stockByProduct:{A:0}}).rows[0];assert.strictEqual(x.status,"unavailable");assert.strictEqual(x.recommendedQuantity,null);assert.match(x.warnings.join("；"),/安全整数/);
  s.activeSource="imported";assert.strictEqual(c.planRestock(s).rows.length,0)
});
t("K01 市场组合聚合固定分数利润与覆盖计数",()=>{
  const r=c.compareMarkets(marketFixture()),x=r.rows[0];assert.strictEqual(r.ok,true);
  assert.deepStrictEqual([x.marketId,x.productCount,x.scoredCount,x.averageWeightedScore,x.profitCount,x.averageNetMargin],["t",2,2,85,2,.6]);
  assert.deepStrictEqual([x.competitorCount,x.competitorPriceCount,x.coveredProductCount,x.priceBandCoverage,x.riskWarningCount,x.complianceWarningCount,x.snapshotDays],[2,2,2,1,1,1,3]);
  assert.deepStrictEqual([r.summary.marketCount,r.summary.productCount,r.summary.scoredCount,r.summary.insufficientMarkets],[2,2,2,1])
});
t("K02 缺维度不以零分参与市场均值",()=>{
  const s=marketFixture();s.sources.demo.products[1].weightKg=null;const x=c.compareMarkets(s).rows[0];
  assert.deepStrictEqual([x.productCount,x.scoredCount,x.averageWeightedScore,x.profitCount,x.averageNetMargin],[2,1,90,1,.8]);
  s.settings.weights={demand:100,competition:0,logistics:0};assert.strictEqual(c.compareMarkets(s).rows[0].scoredCount,1)
});
t("K03 空商品全缺数据和空市场保持数据不足",()=>{
  const s=marketFixture();s.sources.demo.products=[];let r=c.compareMarkets(s);assert.strictEqual(r.rows.length,2);assert.deepStrictEqual(Array.from(r.rows,x=>[x.averageWeightedScore,x.averageNetMargin,x.status]),[[null,null,"insufficient"],[null,null,"insufficient"]]);
  s.sources.demo.products=[{id:"N",name:"待补",marketId:"t"}];r=c.compareMarkets(s);assert.strictEqual(r.rows[0].averageWeightedScore,null);assert.match(r.rows[0].message,/数据不足/);
  s.markets=[];r=c.compareMarkets(s);assert.strictEqual(r.rows.length,0);assert.strictEqual(r.summary.unassignedProductCount,1)
});
t("K04 市场排序白名单支持升降序且缺值始终末尾",()=>{
  const s=marketFixture();s.markets.push({...s.markets[0],id:"z",name:"第三市场"});s.sources.demo.products.push({...s.sources.demo.products[0],id:"Z",marketId:"z",demandScore:100});
  assert.deepStrictEqual(Array.from(c.compareMarkets(s).rows,x=>x.marketId),["z","t","u"]);
  assert.deepStrictEqual(Array.from(c.compareMarkets(s,{direction:"asc"}).rows,x=>x.marketId),["t","z","u"]);
  assert.deepStrictEqual(Array.from(c.compareMarkets(s,{sortBy:"productCount",direction:"asc"}).rows,x=>x.marketId),["u","z","t"])
});
t("K05 市场同值排序按ID升序可复现",()=>{
  const s=marketFixture();s.sources.demo.products=[s.sources.demo.products[0]];s.markets=[{...s.markets[0],id:"z"},s.markets[0]];s.sources.demo.products.push({...s.sources.demo.products[0],id:"Z",marketId:"z"});
  for(const direction of ["asc","desc"])assert.deepStrictEqual(Array.from(c.compareMarkets(s,{direction}).rows,x=>[x.marketId,x.averageWeightedScore]),[["t",90],["z",90]])
});
t("K06 非法市场排序及权重返回errors空导出并保持状态",()=>{
  const s=marketFixture(),before=structuredClone(s);
  for(const options of [null,[],{sortBy:"constructor"},{sortBy:"name"},{sortBy:""},{direction:"up"},{direction:1},{weights:{demand:0,competition:0,logistics:0}},{days:-1},{extra:true}]){const r=c.compareMarkets(s,options);assert.strictEqual(r.ok,false);assert(r.errors.length>0);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);assert.deepStrictEqual(structuredClone(s),before)}
});
t("K07 竞品条数与有效价格带样本分别计数",()=>{
  const s=marketFixture();s.sources.demo.competitors.push({...s.sources.demo.competitors[0],productId:"M",currency:undefined},{...s.sources.demo.competitors[0],market:"u",currency:"USD",productId:"U"});
  const r=c.compareMarkets(s),trow=r.rows.find(x=>x.marketId==="t"),urow=r.rows.find(x=>x.marketId==="u");
  assert.deepStrictEqual([trow.competitorCount,trow.competitorPriceCount,trow.priceBandCoverage],[3,2,1]);assert.deepStrictEqual([urow.competitorCount,urow.competitorPriceCount,urow.priceBandCoverage],[1,1,null])
});
t("K08 快照天数复用有效日期和窗口去重",()=>{
  const s=marketFixture();s.sources.demo.snapshots.push({...s.sources.demo.snapshots[0],productId:"B"},{productId:"B",date:"2026-02-30",sales:999},{productId:"ghost",date:"2026-12-29",sales:999});
  assert.strictEqual(c.compareMarkets(s).rows[0].snapshotDays,3);assert.strictEqual(c.compareMarkets(s,{days:2}).rows[0].snapshotDays,2)
});
t("K09 市场CSV公式前缀保护与Markdown完整转义",()=>{
  for(const name of ["=x","+x","-x","@x"]){const s=marketFixture();s.markets[0].name=name;assert.strictEqual(c.parseCsv(c.compareMarkets(s).csv).rows[1][2],"'"+name)}
  const s=marketFixture(),text="x|[<"+String.fromCharCode(10)+"y";s.markets[0].name=text;const md=c.compareMarkets(s).markdown;assert.strictEqual(md.includes(text),false);assert.strictEqual(md.includes("<"),false);assert(md.includes("[&lt; y"))
});
t("K10 市场对比不修改状态且切换来源清除指标",()=>{
  const s=marketFixture(),before=structuredClone(s);c.compareMarkets(s);assert.deepStrictEqual(structuredClone(s),before);s.activeSource="imported";const r=c.compareMarkets(s);
  assert.strictEqual(r.source,"已导入");assert.strictEqual(r.summary.productCount,0);assert.deepStrictEqual(Array.from(r.rows,x=>x.averageWeightedScore),[null,null])
});
t("X01 两个新面板入口与动态文本均转义",()=>{
  const s=restockFixture();s.sources.demo.products[0].name="<img src=x>";s.markets[0].name="<市场>";const {element:el}=reviewPage(s);
  assert.match(el("#nav").innerHTML,/data-view="restock"/);assert.match(el("#nav").innerHTML,/data-view="marketcompare"/);assert.match(el("#view-overview").innerHTML,/查看补货计划/);
  for(const id of ["#restockStockEditor","#restockTable"]){assert.match(el(id).innerHTML,/&lt;img src=x&gt;/);assert.doesNotMatch(el(id).innerHTML,/<img/)}
  assert.match(el("#marketCompareTable").innerHTML,/&lt;市场&gt;/);assert.doesNotMatch(el("#marketCompareTable").innerHTML,/<市场>/)
});
t("X02 参数库存下载复制与排序操作不写存储",()=>{
  const s=restockFixture();let copied="";const {element:el,downloads,storage}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(t){copied=t}}}}),writes=storage.writes.length;
  for(const [id,value] of [["restockLead","5"],["restockSafety","2"],["restockCoverage","10"]]){el("#"+id).value=value;el("#"+id).oninput()}
  el("#restockStockEditor").onchange({target:{dataset:{stockIndex:"0"},value:"40"}});el("#restockCsv").onclick();el("#restockCopy").onclick();
  const r=c.planRestock(s,restockOptions);assert.strictEqual(downloads[0].text,r.csv);assert.strictEqual(copied,r.markdown);assert.match(el("#restockTable").innerHTML,/紧急缺货风险/);
  el("#marketCompareSort").value="productCount";el("#marketCompareDirection").value="asc";el("#marketCompareSort").onchange();el("#marketCompareCsv").onclick();el("#marketCompareCopy").onclick();
  assert.strictEqual(downloads[1].text,c.compareMarkets(s,{sortBy:"productCount",direction:"asc"}).csv);assert.match(copied,/^# 市场组合对比/);assert.strictEqual(storage.writes.length,writes)
});
t("X03 非法参数清屏并禁用导出可恢复",()=>{
  const {element:el,downloads}=reviewPage(restockFixture());el("#restockLead").value="-1";el("#restockLead").oninput();assert.match(el("#restockNotice").textContent,/leadDays/);assert.strictEqual(el("#restockMarkdown").value,"");assert.strictEqual(el("#restockCsv").disabled,true);el("#restockCsv").onclick();assert.strictEqual(downloads.length,0);
  el("#restockLead").value="5";el("#restockLead").oninput();assert.strictEqual(el("#restockCsv").disabled,false);
  el("#marketCompareSort").value="invalid";el("#marketCompareSort").onchange();assert.match(el("#marketCompareNotice").textContent,/白名单/);assert.strictEqual(el("#marketCompareCsv").disabled,true);assert.strictEqual(el("#marketCompareMarkdown").value,"")
});
t("X04 空态来源切换清空库存且不伪造市场分数",()=>{
  const {element:el,downloads}=reviewPage(restockFixture());el("#restockStockEditor").onchange({target:{dataset:{stockIndex:"0"},value:"40"}});
  el("#sourceSelect").value="imported";el("#sourceSelect").onchange();assert.match(el("#restockTable").innerHTML,/暂无补货计划/);assert.match(el("#marketCompareTable").innerHTML,/数据不足/);assert.strictEqual(el("#restockCsv").disabled,true);el("#restockCsv").onclick();assert.strictEqual(downloads.length,0);
  el("#sourceSelect").value="demo";el("#sourceSelect").onchange();assert.doesNotMatch(el("#restockStockEditor").innerHTML,/value="40"/);assert.match(el("#restockTable").innerHTML,/库存数据不足/)
});
t("X05 两个新面板复制失败回退选中完整报告",()=>{
  const {element:el}=reviewPage(restockFixture());for(const prefix of ["restock","marketCompare"]){let selected="";const area=el("#"+prefix+"Markdown");area.focus=()=>{};area.select=()=>selected=area.value;el("#"+prefix+"Copy").onclick();assert.strictEqual(el("#"+prefix+"Preview").open,true);assert.strictEqual(selected,area.value);assert(selected.length>100)}
});
// v3.9 r8 固定回归，原281项及原断言完整保留。
function longSnapshots(n){
  const s=restockFixture(),end=Date.parse("2026-12-22T00:00:00Z");let reads=0;
  s.sources.demo.snapshots=Array.from({length:n},(_,i)=>{const date=new Date(end-(n-1-i)*86400000).toISOString().slice(0,10),row={productId:"A",sales:30,price:100};Object.defineProperty(row,"date",{enumerable:true,get(){reads++;return date}});return row});
  return{s,reads:()=>reads}
}
t("J01 300与1200快照输出一致且每条日期仅扫描一次",()=>{
  const a=longSnapshots(300),b=longSnapshots(1200),x=c.forecastSnapshots(a.s),y=c.forecastSnapshots(b.s);
  assert.strictEqual(x.csv,y.csv);assert.strictEqual(x.markdown,y.markdown);assert.deepStrictEqual(structuredClone(x.rows),structuredClone(y.rows));
  assert.deepStrictEqual([a.reads(),b.reads(),x.aggregationStats.scanned,y.aggregationStats.scanned],[300,1200,300,1200]);
  const z=longSnapshots(1200),r=c.planRestock(z.s,{days:1200,stockByProduct:{A:0}});assert.deepStrictEqual([r.rows[0].sampleCount,r.rows[0].dailyDemand,r.rows[0].recommendedQuantity,z.reads()],[1200,1,51,1200])
});
t("J02 一次页面刷新共享预测补货市场缓存且不跨调用陈旧",()=>{
  const telemetry={builds:0},instrumented=script.replace('var grouped=new Map(),ids=new Set(context.scope.items.map','telemetry.builds++;var grouped=new Map(),ids=new Set(context.scope.items.map');
  assert.notStrictEqual(instrumented,script);
  const page=new Function("c","storageFor","key","vm","script","assert","state","browser","return ("+reviewPage.toString()+")(state,undefined,undefined,browser)")(c,storageFor,key,vm,instrumented,assert,restockFixture(),{telemetry});
  assert.strictEqual(telemetry.builds,1);assert.match(page.element("#forecastTable").innerHTML,/普通商品/);assert.match(page.element("#marketCompareTable").innerHTML,/数据不足|本地市场/);
  const s=restockFixture();assert.strictEqual(c.forecastSnapshots(s).rows[1].points[0].value,300);s.sources.demo.snapshots[0].sales=600;assert.strictEqual(c.forecastSnapshots(s).rows[1].points[0].value,600)
});
t("J03 市场净利润偶数中位数及负数零值精确聚合",()=>{
  const even=c.compareMarkets(marketFixture()).rows[0];assert.deepStrictEqual([even.averageNetProfit,even.medianNetProfit],[60,60]);
  const s=marketFixture(),base=s.sources.demo.products[0];s.sources.demo.products=[110,90,0].map((purchasePrice,i)=>({...base,id:String(i),purchasePrice,price:i===2?1000/9:100}));
  const x=c.compareMarkets(s).rows[0];assert.deepStrictEqual([x.profitCount,x.averageNetProfit,x.medianNetProfit],[3,26.67,0]);
  s.sources.demo.products.forEach(p=>p.purchasePrice=null);const missing=c.compareMarkets(s).rows[0];assert.deepStrictEqual([missing.averageNetProfit,missing.medianNetProfit],[null,null])
});
t("J04 市场利润金额进入排序导出及页面",()=>{
  const s=marketFixture();s.sources.demo.products.push({...s.sources.demo.products[0],id:"Z",marketId:"u",purchasePrice:20});
  for(const sortBy of ["averageNetProfit","medianNetProfit"]){assert.deepStrictEqual(Array.from(c.compareMarkets(s,{sortBy,direction:"desc"}).rows,x=>x.marketId),["u","t"]);assert.deepStrictEqual(Array.from(c.compareMarkets(s,{sortBy,direction:"asc"}).rows,x=>x.marketId),["t","u"])}
  const report=c.compareMarkets(marketFixture()),csv=c.parseCsv(report.csv);assert.deepStrictEqual(Array.from(csv.rows[0].slice(-3)),["平均单件净利润","单件净利润中位数","商品ID"]);assert.deepStrictEqual(Array.from(csv.rows[1].slice(-3)),["60","60","A；B"]);assert.match(report.markdown,/平均单件净利润/);
  const {element:el}=reviewPage(marketFixture());assert.match(el("#marketCompareTable").innerHTML,/净利润中位数/);assert.match(el("#marketCompareSort").innerHTML,/medianNetProfit/)
});
t("J05 评分超五与负预测保留数学值且给业务展示值",()=>{
  const s=forecastFixture();s.sources.demo.snapshots.forEach((x,i)=>x.rating=3+i);let r=c.forecastSnapshots(s),x=r.rows[2];assert.deepStrictEqual([x.predictionValue,x.displayPredictionValue],[6,5]);assert.match(x.warnings.join("；"),/超出\[0,5\].*数学值 6.*展示值限制为5/);assert.match(r.csv,/业务展示预测值/);assert.match(r.markdown,/业务展示值/);
  x=c.forecastSnapshots(forecastFixture([5,3,1])).rows[0];assert.deepStrictEqual([x.predictionValue,x.displayPredictionValue,x.warnings.length],[-1,0,1]);
  s.sources.demo.snapshots.forEach((x,i)=>x.rating=2-i);x=c.forecastSnapshots(s).rows[2];assert.deepStrictEqual([x.predictionValue,x.displayPredictionValue],[-1,0])
});
t("J06 显式空日期和null排序严格拒绝而undefined仍缺省",()=>{
  const s=restockFixture(),before=structuredClone(s);for(const fn of [c.forecastSnapshots,c.planRestock,c.compareMarkets])for(const endDate of ["",null," ","2026-12-22T00:00:00Z"]){const r=fn(s,{endDate});assert.strictEqual(r.ok,false);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])}
  for(const options of [{sortBy:null},{direction:null}])assert.strictEqual(c.compareMarkets(s,options).ok,false);assert.strictEqual(c.compareMarkets(s,{sortBy:undefined,direction:undefined}).ok,true);assert.deepStrictEqual(structuredClone(s),before)
});
t("J07 混合缺失商品在行动面板及CSV单列未分档",()=>{
  const s=marketFixture();s.sources.demo.products.push({id:"C",name:"<待补>",marketId:"t"});const r=c.buildActionList(s);assert.deepStrictEqual([r.rows.length,r.excluded,r.excludedRows[0].productId],[2,1,"C"]);assert.strictEqual(r.excludedRows[0].reasonCode,"DATA_INSUFFICIENT");const csv=c.parseCsv(r.csv);assert.deepStrictEqual(Array.from(csv.rows[3].slice(1,4)),["未分档","C","<待补>"]);assert.match(r.markdown,/数据不足未分档/);
  const {element:el}=reviewPage(s);assert.match(el("#actionExcluded").innerHTML,/数据不足未分档 · 1/);assert.match(el("#actionExcluded").innerHTML,/&lt;待补&gt;/);assert.doesNotMatch(el("#actionExcluded").innerHTML,/<待补>/)
});
t("J08 库存严格数字整数且缺失不伪造计划",()=>{
  const s=restockFixture(),before=structuredClone(s);
  for(const [stock,quantity] of [[0,170],[40,130],[Number.MAX_SAFE_INTEGER,0]]){const r=c.planRestock(s,{...restockOptions,stockByProduct:{A:stock}});assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.rows[0].stock,r.rows[0].recommendedQuantity],[stock,quantity])}
  for(const stock of ["40","0","4x","1.5","0x28","-1",false,true,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){const r=c.planRestock(s,{stockByProduct:{A:stock}});assert.strictEqual(r.ok,false);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);assert.match(r.errors.join("；"),/非负安全整数/)}
  for(const stock of [null,undefined,""]){const r=c.planRestock(s,{stockByProduct:{A:stock}});assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.rows[0].status,r.rows[0].recommendedQuantity],["insufficient",null])}assert.deepStrictEqual(structuredClone(s),before)
});
t("J09 K09补强完整Markdown转义片段",()=>{
  const s=marketFixture(),text="x|[<>]"+String.fromCharCode(10)+"y",slash=String.fromCharCode(92);s.markets[0].name=text;const md=c.compareMarkets(s).markdown;
  assert(md.includes("x"+slash+"|"+slash+"[&lt;&gt;"+slash+"] y"));assert(md.includes(slash+"|"));assert(md.includes(slash+"["));assert(md.includes("&lt;&gt;"));assert(md.includes(slash+"] y"));assert.strictEqual(md.includes(text),false)
});
t("J10 X02补强两份复制结果与完整报告全等",()=>{
  const s=restockFixture();let copied="";const {element:el}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}});
  for(const [id,value] of [["restockLead","5"],["restockSafety","2"],["restockCoverage","10"]]){el("#"+id).value=value;el("#"+id).oninput()}el("#restockStockEditor").onchange({target:{dataset:{stockIndex:"0"},value:"40"}});
  el("#restockCopy").onclick();assert.strictEqual(copied,c.planRestock(s,restockOptions).markdown);el("#marketCompareCopy").onclick();assert.strictEqual(copied,c.compareMarkets(s).markdown)
});
t("J11 X05补强回退报告来源固定ID和金额",()=>{
  const {element:el}=reviewPage(restockFixture());for(const [id,value] of [["restockLead","5"],["restockSafety","2"],["restockCoverage","10"]]){el("#"+id).value=value;el("#"+id).oninput()}el("#restockStockEditor").onchange({target:{dataset:{stockIndex:"0"},value:"40"}});
  for(const [prefix,amount] of [["restock","1300"],["marketCompare","80"]]){let selected="";const area=el("#"+prefix+"Markdown");area.focus=()=>{};area.select=()=>selected=area.value;el("#"+prefix+"Copy").onclick();assert.strictEqual(selected,area.value);assert.match(selected,/演示数据/);assert.match(selected,/\bA\b/);assert(selected.includes(amount));assert.strictEqual(el("#"+prefix+"Preview").open,true)}
});
// v3.9 新能力固定期望与页面接线回归。
function priceChangeFixture(){const s=restockFixture();s.sources.demo.products[0].purchasePrice=50;return s}
function weightFixture(){
  const s=priceChangeFixture(),p=s.sources.demo.products[0];s.settings.weights={demand:50,competition:50,logistics:0};
  s.sources.demo.products=[{...p,id:"A",name:"甲",demandScore:100,competitorCount:20},{...p,id:"B",name:"乙",demandScore:0,competitorCount:0},{...p,id:"C",name:"丙",demandScore:60,competitorCount:8}];return s
}
t("PC01 调价手算利润成本ROAS双评分与差值",()=>{
  const r=c.simulatePriceChange(priceChangeFixture(),"A",80);assert.strictEqual(r.ok,true);assert.strictEqual(r.currency,"CNY");
  assert.deepStrictEqual([r.current.price,r.current.landedCost,r.current.shippingCost,r.current.commissionCost,r.current.netProfit,r.current.netMargin,r.current.breakEvenRoas],[100,50,0,10,40,.4,2.5]);
  assert.deepStrictEqual([r.simulated.price,r.simulated.commissionCost,r.simulated.netProfit,r.simulated.netMargin,r.simulated.breakEvenRoas],[80,8,22,.275,3.64]);
  assert.deepStrictEqual([r.difference.price,r.difference.netProfit,r.difference.netMargin,r.difference.weightedScore,r.difference.competitionScore],[-20,-18,-.125,0,0]);
  assert.deepStrictEqual([r.suggestedRange.min,r.suggestedRange.max],[55.56,71.43]);assert.deepStrictEqual([r.current.ruleScore,r.simulated.ruleScore],[90,80])
});
t("PC02 低于保本价明确亏损且无有限ROAS",()=>{
  const r=c.simulatePriceChange(priceChangeFixture(),"A",40);assert.deepStrictEqual([r.simulated.netProfit,r.simulated.belowBreakEven,r.simulated.profitable,r.simulated.breakEvenRoas],[-14,true,false,null]);assert.match(r.warnings.join("；"),/低于保本价 55.56 CNY/)
});
t("PC03 非法新价拒绝字符串非有限及上界",()=>{
  const s=priceChangeFixture(),before=structuredClone(s);for(const value of [-1,0,NaN,Infinity,-Infinity,"80",null,undefined,1e12+1]){const r=c.simulatePriceChange(s,"A",value);assert.strictEqual(r.ok,false);assert(r.errors.length>0);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])}assert.strictEqual(c.simulatePriceChange(s,"A",1e12).ok,true);assert.deepStrictEqual(structuredClone(s),before)
});
t("PC04 空白不存在与重复商品ID严格拒绝",()=>{
  const s=priceChangeFixture();for(const id of ["",null,undefined,"ghost"," "])assert.strictEqual(c.simulatePriceChange(s,id,80).ok,false);s.sources.demo.products.push({...s.sources.demo.products[0]});assert.strictEqual(c.simulatePriceChange(s,"A",80).ok,false)
});
t("PC05 情景按输入顺序保留重复并返回固定逐档结果",()=>{
  const r=c.simulatePriceChange(priceChangeFixture(),"A",80,{scenarioPrices:[120,80,120,100]});assert.deepStrictEqual(Array.from(r.scenarios,x=>[x.price,x.netProfit,x.breakEvenRoas]),[[120,58,2.07],[80,22,3.64],[120,58,2.07],[100,40,2.5]]);
  assert.deepStrictEqual(Array.from(c.simulatePriceChange(priceChangeFixture(),"A",80).scenarios,x=>x.price),[90,95,100,105,110]);assert.strictEqual(c.simulatePriceChange(priceChangeFixture(),"A",80,{scenarioPrices:[]}).rows.length,2)
});
t("PC06 目标价向上取分及不可达目标明确警示",()=>{
  const s=priceChangeFixture();assert.strictEqual(c.simulatePriceChange(s,"A",80,{targetMarginPct:30}).simulated.targetPrice,83.34);const r=c.simulatePriceChange(s,"A",80,{targetMarginPct:95});assert.strictEqual(r.suggestedRange.max,null);assert.match(r.warnings.join("；"),/目标价不可达/)
});
t("PC07 缺维度不造零分缺成本不造利润",()=>{
  const s=priceChangeFixture();s.sources.demo.products[0].weightKg=null;let r=c.simulatePriceChange(s,"A",80);assert.deepStrictEqual([r.simulated.weightedScore,r.simulated.netProfit,r.difference.netProfit],[null,null,null]);assert.match(r.markdown,/未评分/);
  s.sources.demo.products[0].weightKg=.5;s.sources.demo.products[0].purchasePrice=null;r=c.simulatePriceChange(s,"A",80);assert.strictEqual(r.simulated.netProfit,null);assert.strictEqual(r.simulated.weightedScore,90)
});
t("PC08 调价CSV四种公式前缀及前导空白均保护",()=>{
  for(const name of ["=x","+x","-x","@x","  =x",String.fromCharCode(9)+"+x"]){const s=priceChangeFixture();s.sources.demo.products[0].name=name;const parsed=c.parseCsv(c.simulatePriceChange(s,"A",80).csv);assert.strictEqual(parsed.rows[1][2],"'"+name);assert.strictEqual(parsed.errors.length,0)}
});
t("PC09 调价Markdown完整转义商品与市场",()=>{
  const s=priceChangeFixture(),name="x|[<>]"+String.fromCharCode(10)+"y",slash=String.fromCharCode(92);s.sources.demo.products[0].name=name;s.markets[0].name=name;const md=c.simulatePriceChange(s,"A",80).markdown;assert(md.includes("x"+slash+"|"+slash+"[&lt;&gt;"+slash+"] y"));assert.strictEqual(md.includes(name),false);assert.strictEqual(md.includes("<"),false)
});
t("PC10 调价非法选项无导出且不更改冻结状态",()=>{
  const s=priceChangeFixture(),before=structuredClone(s);for(const options of [null,[],{targetMarginPct:100},{targetMarginPct:-1},{targetMarginPct:"20"},{scenarioPrices:["80"]},{scenarioPrices:[0]},{scenarioPrices:[Infinity]},{scenarioPrices:[1e12+1]},{scenarioPrices:Array(22).fill(80)},{weights:{demand:0,competition:0,logistics:0}},{extra:1}])assert.strictEqual(c.simulatePriceChange(s,"A",80,options).ok,false);
  function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o)}}freeze(s);assert.strictEqual(c.simulatePriceChange(s,"A",80).simulated.netProfit,22);assert.deepStrictEqual(structuredClone(s),before)
});
t("PC11 调价竞品价格定位复用同市场同币种口径",()=>{
  const s=priceChangeFixture();s.sources.demo.competitors=bandRows([60,80,100,120]);const r=c.simulatePriceChange(s,"A",130);assert.strictEqual(r.current.pricePosition,"带内");assert.strictEqual(r.simulated.pricePosition,"高于 P75");assert.strictEqual(r.difference.competitionScore,0)
});
t("PC12 调价半分ROAS复用精确利润且不覆盖来源",()=>{
  const s=priceChangeFixture();s.sources.demo.products[0].purchasePrice=52.27;const r=c.simulatePriceChange(s,"A",80.3);assert.deepStrictEqual([r.simulated.netProfit,r.simulated.breakEvenRoas],[20,4.02]);s.activeSource="imported";assert.strictEqual(c.simulatePriceChange(s,"A",80.3).ok,false)
});
t("WS01 默认相对10%扰动固定权重分数及稳定比例",()=>{
  const r=c.analyzeWeightSensitivity(weightFixture());assert.strictEqual(r.ok,true);assert.deepStrictEqual(structuredClone(r.scenarios[0].weights),{demand:45,competition:55,logistics:0});
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.baseScore,x.baseRank,x.maximumRise,x.maximumDrop]),[["A",50,2,0,1],["B",50,3,1,0],["C",60,1,0,0]]);assert.strictEqual(r.summary.stableRatio,1/3);assert.strictEqual(r.summary.averageRankChange,2/9);assert.strictEqual(r.summary.isStable,false)
});
t("WS02 绝对档位排名变动及最敏感维度固定回归",()=>{
  const r=c.analyzeWeightSensitivity(weightFixture(),{levels:[0,100],topN:2});assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.maximumRise,x.maximumDrop,x.rankChangeMagnitude,x.maxScoreChange,x.mostSensitiveDimension]),[["B",2,0,2,50,"demand"],["C",0,2,2,40,"logistics"],["A",1,1,1,50,"demand"]]);
  assert.strictEqual(r.summary.averageRankChange,8/9);assert.strictEqual(r.summary.stableRatio,0);assert.deepStrictEqual(Array.from(r.summary.mostSensitive,x=>x.productId),["B","C"]);assert.deepStrictEqual(Array.from(r.rows[0].cases,x=>[x.score,x.rank]),[[100,1],[0,3],[0,3],[100,1],[50,3],[100,2]])
});
t("WS03 缺维度即使零权重仍单列数据不足",()=>{
  const s=weightFixture();s.sources.demo.products[0].weightKg=null;const r=c.analyzeWeightSensitivity(s);assert.deepStrictEqual(Array.from(r.rows,x=>x.productId),["B","C"]);assert.deepStrictEqual([r.unscored[0].productId,r.unscored[0].baseScore,r.unscored[0].baseRank],["A",null,null]);assert.match(r.csv,/数据不足/);assert.match(r.markdown,/缺维度不计分/)
});
t("WS04 delta与绝对档位非法值严格拒绝",()=>{
  const s=weightFixture();for(const options of [null,[],{delta:0},{delta:.009},{delta:1.01},{delta:"0.1"},{delta:NaN},{delta:Infinity},{levels:[]},{levels:[-1]},{levels:[101]},{levels:["50"]},{levels:[0],delta:.1},{topN:0},{topN:1.2},{weights:{demand:0,competition:0,logistics:0}},{extra:1}]){const r=c.analyzeWeightSensitivity(s,options);assert.strictEqual(r.ok,false);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])}assert.strictEqual(c.analyzeWeightSensitivity(s,{delta:1}).ok,true)
});
t("WS05 全缺数据空商品与无权重明确处理",()=>{
  const s=weightFixture();s.sources.demo.products=[{id:"N",name:"待补",marketId:"t"}];let r=c.analyzeWeightSensitivity(s);assert.deepStrictEqual([r.rows.length,r.unscored.length,r.summary.stableRatio,r.summary.averageRankChange,r.summary.isStable],[0,1,null,null,null]);assert.match(r.message,/数据不足/);
  s.sources.demo.products=[];r=c.analyzeWeightSensitivity(s);assert.strictEqual(r.rows.length,0);assert.match(r.message,/暂无商品/);s.settings.weights=null;assert.strictEqual(c.analyzeWeightSensitivity(s).ok,false)
});
t("WS06 同分排名与敏感度排序均以ID稳定排序",()=>{
  const s=weightFixture(),p=s.sources.demo.products[0];s.sources.demo.products=[{...p,id:"Z"},{...p,id:"A"}];const r=c.analyzeWeightSensitivity(s);assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.baseRank,x.rankChangeMagnitude]),[["A",1,0],["Z",2,0]]);assert.strictEqual(r.summary.stableRatio,1);assert.strictEqual(r.summary.isStable,true)
});
t("WS07 权重精确合计100且零余权重平均分配",()=>{
  const s=weightFixture();s.settings.weights={demand:100,competition:0,logistics:0};const r=c.analyzeWeightSensitivity(s,{levels:[50]});assert.deepStrictEqual(structuredClone(r.scenarios[0].weights),{demand:50,competition:25,logistics:25});
  for(const scenario of r.scenarios)assert.strictEqual(c.parseWeights(scenario.weights)!==null,true);assert.strictEqual(c.analyzeWeightSensitivity(weightFixture(),{levels:[33.33]}).ok,true)
});
t("WS08 权重CSV四种前缀及Markdown逐字符保护",()=>{
  for(const name of ["=x","+x","-x","@x"]){const s=weightFixture();s.sources.demo.products[0].name=name;const csv=c.parseCsv(c.analyzeWeightSensitivity(s).csv);assert.strictEqual(csv.rows[1][3],"'"+name)}
  const s=weightFixture(),name="x|[<>]"+String.fromCharCode(10)+"y",slash=String.fromCharCode(92);s.sources.demo.products[0].name=name;const md=c.analyzeWeightSensitivity(s).markdown;assert(md.includes("x"+slash+"|"+slash+"[&lt;&gt;"+slash+"] y"));assert.strictEqual(md.includes(name),false)
});
t("WS09 扰动前后冻结状态及输入档位不变",()=>{
  const s=weightFixture(),options={levels:[0,100]},before=structuredClone(s);function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o)}}freeze(s);freeze(options);const r=c.analyzeWeightSensitivity(s,options);assert.strictEqual(r.rows[0].productId,"B");assert.deepStrictEqual(structuredClone(s),before);assert.deepStrictEqual(options.levels,[0,100])
});
t("WS10 显式权重覆盖只影响本次分析且逐档可导出",()=>{
  const s=weightFixture(),r=c.analyzeWeightSensitivity(s,{weights:{demand:100,competition:0,logistics:0}});assert.strictEqual(r.rows.find(x=>x.productId==="A").baseScore,100);assert.deepStrictEqual(s.settings.weights,{demand:50,competition:50,logistics:0});const csv=c.parseCsv(r.csv);assert.strictEqual(csv.rows.filter(x=>x[1]==="情景").length,18);assert.strictEqual(csv.rows.length,22)
});
t("V39-UI01 新入口和所有用户可控文本转义",()=>{
  const s=weightFixture();s.sources.demo.products[0].name="<img src=x>";const {element:el}=reviewPage(s);assert.match(el("#nav").innerHTML,/data-view="pricechange"/);assert.match(el("#nav").innerHTML,/data-view="weightsensitivity"/);
  for(const id of ["#priceChangeProduct","#weightSensitivityTable"]){assert.match(el(id).innerHTML,/&lt;img src=x&gt;/);assert.doesNotMatch(el(id).innerHTML,/<img/)}assert.match(el("#view-overview").innerHTML,/查看调价模拟/)
});
t("V39-UI02 参数下载复制与完整报告一致且不写存储",()=>{
  const s=priceChangeFixture();let copied="";const {element:el,downloads,storage}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}}),before=storage.writes.length;
  el("#priceChangePrice").value="80";el("#priceChangeScenarios").value="80,100,120";el("#priceChangePrice").oninput();el("#priceChangeCsv").onclick();el("#priceChangeCopy").onclick();const r=c.simulatePriceChange(s,"A",80,{scenarioPrices:[80,100,120]});assert.strictEqual(downloads[0].text,r.csv);assert.strictEqual(copied,r.markdown);assert.match(el("#priceChangeCards").innerHTML,/22 CNY/);
  el("#weightSensitivityLevels").value="0,100";el("#weightSensitivityLevels").oninput();el("#weightSensitivityCsv").onclick();el("#weightSensitivityCopy").onclick();const w=c.analyzeWeightSensitivity(s,{levels:[0,100]});assert.strictEqual(downloads[1].text,w.csv);assert.strictEqual(copied,w.markdown);assert.strictEqual(storage.writes.length,before)
});
t("V39-UI03 错误态清空结果禁用导出且可恢复",()=>{
  const {element:el,downloads}=reviewPage(priceChangeFixture());el("#priceChangePrice").value="0";el("#priceChangePrice").oninput();assert.strictEqual(el("#priceChangeCsv").disabled,true);assert.strictEqual(el("#priceChangeMarkdown").value,"");el("#priceChangeCsv").onclick();assert.strictEqual(downloads.length,0);
  el("#priceChangePrice").value="80";el("#priceChangePrice").oninput();assert.strictEqual(el("#priceChangeCsv").disabled,false);el("#weightSensitivityDelta").value="2";el("#weightSensitivityDelta").oninput();assert.match(el("#weightSensitivityNotice").textContent,/delta/);assert.strictEqual(el("#weightSensitivityMarkdown").value,"");assert.strictEqual(el("#weightSensitivityCsv").disabled,true)
});
t("V39-UI04 切换来源空态不残留商品价格及旧报告",()=>{
  const {element:el}=reviewPage(priceChangeFixture());el("#priceChangePrice").value="80";el("#priceChangePrice").oninput();el("#sourceSelect").value="imported";el("#sourceSelect").onchange();assert.match(el("#priceChangeNotice").textContent,/暂无可模拟商品/);assert.strictEqual(el("#priceChangeMarkdown").value,"");assert.strictEqual(el("#priceChangeCards").innerHTML,"");assert.strictEqual(el("#weightSensitivityMarkdown").value.includes(" / A"),false);assert.strictEqual(el("#weightSensitivityCsv").disabled,true);
  el("#sourceSelect").value="demo";el("#sourceSelect").onchange();assert.strictEqual(String(el("#priceChangePrice").value),"100");assert.match(el("#weightSensitivityTable").innerHTML,/普通商品/)
});
t("V39-UI05 复制失败完整回退与缺失数据单列",()=>{
  const s=priceChangeFixture();s.sources.demo.products.push({id:"N",name:"<缺失>",marketId:"t"});const {element:el}=reviewPage(s);assert.match(el("#weightSensitivityMissing").innerHTML,/&lt;缺失&gt;/);
  for(const prefix of ["priceChange","weightSensitivity"]){let selected="";const area=el("#"+prefix+"Markdown");area.focus=()=>{};area.select=()=>selected=area.value;el("#"+prefix+"Copy").onclick();assert.strictEqual(selected,area.value);assert.match(selected,/演示数据/);assert.match(selected,/\bA\b/);assert(selected.includes(prefix==="priceChange"?"| 40 |":"90 / 1"));assert.strictEqual(selected,prefix==="priceChange"?c.simulatePriceChange(s,"A",100).markdown:c.analyzeWeightSensitivity(s).markdown);assert.strictEqual(el("#"+prefix+"Preview").open,true)}
});
t("PC13 默认情景保留原价精度且范围边界不阻断有效模拟",()=>{
  const s=priceChangeFixture();s.sources.demo.products[0].price=50.005;assert.strictEqual(c.simulatePriceChange(s,"A",80).scenarios[2].price,50.005);
  s.sources.demo.products[0].price=.001;let r=c.simulatePriceChange(s,"A",80);assert.strictEqual(r.ok,true);assert.deepStrictEqual(Array.from(r.scenarios,x=>x.price),[.001]);assert.match(r.warnings.join("；"),/超出有效价格范围.*略过/);assert.match(r.csv,/档位已略过/);assert.match(r.markdown,/档位已略过/);
  s.sources.demo.products[0].price=1e12;r=c.simulatePriceChange(s,"A",80);assert.deepStrictEqual(Array.from(r.scenarios,x=>x.price),[9e11,9.5e11,1e12]);assert.strictEqual(r.simulated.netProfit,22)
});
t("PC14 缺佣金费率不伪装成零佣金或零利润",()=>{
  const s=priceChangeFixture();s.markets[0].commissionRate=null;const r=c.simulatePriceChange(s,"A",80);assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.current.commissionCost,r.simulated.commissionCost,r.simulated.netProfit,r.simulated.targetPrice],[null,null,null,null]);assert.match(r.warnings.join("；"),/利润数据不足/)
});
t("J12 库存UI边界转数字并显示非法输入且可恢复",()=>{
  const {element:el,downloads}=reviewPage(restockFixture());for(const [id,value] of [["restockLead","5"],["restockSafety","2"],["restockCoverage","10"]]){el("#"+id).value=value;el("#"+id).oninput()}
  const stock=value=>el("#restockStockEditor").onchange({target:{dataset:{stockIndex:"0"},value}});stock("40");el("#restockCsv").onclick();const csv=c.parseCsv(downloads[0].text);assert.deepStrictEqual(Array.from(csv.rows[1]).filter((_,i)=>[6,14,16].includes(i)),["40","130","1300"]);
  for(const value of ["1.5","-1","4x","9007199254740992"]){stock(value);assert.match(el("#restockNotice").textContent,/非负安全整数/);assert.strictEqual(el("#restockCsv").disabled,true);assert.strictEqual(el("#restockMarkdown").value,"")}
  stock("0");assert.strictEqual(el("#restockCsv").disabled,false);assert.match(el("#restockMarkdown").value,/170/);stock("");assert.match(el("#restockTable").innerHTML,/库存数据不足/);assert.match(el("#restockMarkdown").value,/数据不足/)
});
// v4.0 Plus r9 固定反例，原322项与退出逻辑完整保留。
function assertFiniteResult(value){if(typeof value==="number")assert(Number.isFinite(value));else if(value&&typeof value==="object")Object.values(value).forEach(assertFiniteResult)}
t("Z01 极小新价的派生值有限或明确范围错误",()=>{
  const s=priceChangeFixture();const boundary=c.simulatePriceChange(s,"A",1e-304);assert.strictEqual(boundary.ok,true);assertFiniteResult(boundary);assert.doesNotMatch(boundary.csv,/Infinity|NaN/);
  const over=c.simulatePriceChange(s,"A",1e-305);assert.strictEqual(over.ok,false);assert.match(over.errors.join("；"),/计算范围/);assert.deepStrictEqual([over.rows.length,over.csv,over.markdown],[0,"",""]);
  const min=c.simulatePriceChange(s,"A",Number.MIN_VALUE);assertFiniteResult(min);assert.strictEqual(min.simulated.netMargin,null);assert.match(min.warnings.join("；"),/数据不足/);assert.doesNotMatch(min.csv,/Infinity|NaN/)
});
t("Z02 稀疏情景与档位全部严格拒绝且无异常",()=>{
  for(const array of [Array(1),[10,,30],new Array(21)])for(const r of [c.simulatePriceChange(priceChangeFixture(),"A",80,{scenarioPrices:array}),c.analyzeWeightSensitivity(weightFixture(),{levels:array})]){assert.strictEqual(r.ok,false);assert(r.errors.length>0);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);assertFiniteResult(r)}
});
t("Z03 分币门槛和精确盈亏三态分别表达",()=>{
  for(const [price,status,below] of [[55.555,"亏损",true],[55.556,"盈利",true],[55.56,"盈利",false]]){const r=c.simulatePriceChange(priceChangeFixture(),"A",price);assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.simulated.profitStatus,r.simulated.belowBreakEven],[status,below]);assert.strictEqual(c.parseCsv(r.csv).rows[2].at(-1),status);assert(r.markdown.includes(status))}
  const s=priceChangeFixture();s.sources.demo.products[0].purchasePrice=45;assert.strictEqual(c.simulatePriceChange(s,"A",50).simulated.profitStatus,"保本")
});
t("Z04 极大成本保本价不可达仍独立提示亏损",()=>{
  const s=priceChangeFixture();s.sources.demo.products[0].purchasePrice=1e12;const r=c.simulatePriceChange(s,"A",40);assert.deepStrictEqual([r.simulated.netProfit,r.simulated.breakEvenPrice,r.simulated.profitStatus],[-999999999964,null,"亏损"]);assert.match(r.warnings.join("；"),/亏损/);assertFiniteResult(r);const {element:el}=reviewPage(s);assert.match(el("#priceChangeTable").innerHTML,/精确盈亏状态/);assert.match(el("#priceChangeTable").innerHTML,/亏损/)
});
t("Z05 敏感性CSV独立列与每个情景权重逐字段一致",()=>{
  const r=c.analyzeWeightSensitivity(weightFixture(),{levels:[0,100]}),csv=c.parseCsv(r.csv),h=csv.rows[0],get=(row,key)=>row[h.indexOf(key)];
  assert.deepStrictEqual(Array.from(h.slice(9,15)),["最敏感维度","本次扰动维度","情景编号","需求权重","竞争权重","物流权重"]);
  for(const row of csv.rows.slice(1).filter(x=>x[1]==="情景")){const product=r.rows.find(x=>x.productId===get(row,"商品ID")),n=Number(get(row,"情景编号"))-1,scenario=r.scenarios[n],sample=product.cases[n];assert.deepStrictEqual([get(row,"最敏感维度"),get(row,"本次扰动维度"),Number(get(row,"情景分")),Number(get(row,"情景排名"))],[product.mostSensitiveDimension,scenario.dimension,sample.score,sample.rank]);assert.deepStrictEqual(["需求权重","竞争权重","物流权重"].map(k=>Number(get(row,k))),[scenario.weights.demand,scenario.weights.competition,scenario.weights.logistics])}
});
t("Z06 绝对档位半基点十进制四舍五入",()=>{
  for(const [level,demand,competition] of [[10.075,10.08,89.92],[1.005,1.01,98.99],[99.995,100,0]]){const r=c.analyzeWeightSensitivity(weightFixture(),{levels:[level]});assert.deepStrictEqual(structuredClone(r.scenarios[0].weights),{demand,competition,logistics:0})}
});
t("Z07 相对扰动半基点也使用精确整数",()=>{
  const r=c.analyzeWeightSensitivity(weightFixture(),{weights:{demand:10,competition:90,logistics:0},delta:.0075});assert.strictEqual(r.ok,false);
  const x=c.analyzeWeightSensitivity(weightFixture(),{weights:{demand:10,competition:90,logistics:0},delta:.1005});assert.deepStrictEqual(structuredClone(x.scenarios[0].weights),{demand:9,competition:91,logistics:0});assert.deepStrictEqual(structuredClone(x.scenarios[1].weights),{demand:11.01,competition:88.99,logistics:0})
});
t("Z08 市场利润有效分母及缺失原因可见",()=>{
  const s=weightFixture();s.sources.demo.products[0].purchasePrice=null;const r=c.compareMarkets(s),x=r.rows[0];assert.strictEqual(x.profitCount,2);assert.deepStrictEqual(structuredClone(x.missingProfits),[{productId:"A",reasons:["缺采购价或采购价无效"]}]);assert.match(r.markdown,/2 \/ 3/);assert.match(r.markdown,/A · 缺采购价/);const {element:el}=reviewPage(s);assert.match(el("#marketCompareTable").innerHTML,/2 \/ 3/);assert.match(el("#marketCompareTable").innerHTML,/A · 缺采购价/)
});
t("Z09 缺价格物流佣金分别保留利润排除说明",()=>{
  for(const [field,reason] of [["price","缺价格"],["weightKg","缺物流"],["commissionRate","缺佣金"]]){const s=priceChangeFixture();if(field==="commissionRate")s.markets[0][field]=null;else s.sources.demo.products[0][field]=null;const r=c.compareMarkets(s);assert.strictEqual(r.rows[0].profitCount,0);assert.match(r.rows[0].missingProfits[0].reasons.join("；"),new RegExp(reason));assert.strictEqual(r.rows[0].averageNetProfit,null)}
});

// v4.0 新能力固定数值回归，测试夹具沿用既有状态与DOM替身。
function budgetFixture(){const s=priceChangeFixture();s.sources.demo.snapshots=[20,21,22].map(d=>({productId:"A",date:"2026-12-"+d,sales:30,price:100}));return s}
function adviceFixture(){const s=priceChangeFixture();s.sources.demo.competitors=bandRows([60,80,100,120]);return s}
t("B01 手工预算含佣金成本整件及月利润",()=>{
  const r=c.allocateBudget(budgetFixture(),{budget:600});assert.strictEqual(r.ok,true);assert.strictEqual(r.currency,"CNY");assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.unitCost,x.units,x.cost,x.monthlySales,x.dailyDemand,x.expectedMonthlyProfit,x.roi,x.paybackDays]),[["A",60,10,600,30,1,400,20,45]]);assert.deepStrictEqual(structuredClone(r.totals),{allocatedCost:600,remainingBudget:0,expectedMonthlyProfit:400,itemCount:10})
});
t("B02 零负数非数字非有限超上限预算严格失败",()=>{
  const s=budgetFixture();for(const budget of [0,-1,NaN,Infinity,-Infinity,"600",null,undefined,1e12+1]){const r=c.allocateBudget(s,{budget});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/budget/);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])}
});
t("B03 预算恰等于成本买一件且不足时不伪造",()=>{
  let r=c.allocateBudget(budgetFixture(),{budget:60});assert.deepStrictEqual([r.rows[0].units,r.totals.remainingBudget],[1,0]);r=c.allocateBudget(budgetFixture(),{budget:59.99});assert.strictEqual(r.rows.length,0);assert.deepStrictEqual(structuredClone(r.totals),{allocatedCost:0,remainingBudget:59.99,expectedMonthlyProfit:0,itemCount:0});assert.match(r.warnings.join("；"),/不足/)
});
t("B04 同回报率按ID稳定并用余款买低价候选",()=>{
  const s=budgetFixture(),a=s.sources.demo.products[0];s.sources.demo.products=[{...a,id:"B",price:50,purchasePrice:25},a];s.sources.demo.snapshots.push(...s.sources.demo.snapshots.map(x=>({...x,productId:"B"})));const r=c.allocateBudget(s,{budget:95});assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.units,x.cost,x.roi]),[["A",1,60,20],["B",1,30,20]]);assert.deepStrictEqual([r.totals.allocatedCost,r.totals.remainingBudget,r.totals.expectedMonthlyProfit],[90,5,60])
});
t("B05 亏损与零利润均排除",()=>{
  for(const purchasePrice of [90,100]){const s=budgetFixture();s.sources.demo.products[0].purchasePrice=purchasePrice;const r=c.allocateBudget(s,{budget:600});assert.strictEqual(r.rows.length,0);assert.deepStrictEqual([r.excluded[0].productId,r.excluded[0].reasonCode],["A","NON_POSITIVE_PROFIT"]);assert.strictEqual(r.totals.remainingBudget,600)}
});
t("B06 缺成本价格物流各自给出排除原因",()=>{
  for(const [field,reason] of [["price","缺价格"],["purchasePrice","缺采购价"],["weightKg","缺物流"]]){const s=budgetFixture();s.sources.demo.products[0][field]=null;const r=c.allocateBudget(s,{budget:600});assert.strictEqual(r.rows.length,0);assert.match(r.excluded[0].reason,new RegExp(reason));assert.strictEqual(r.totals.expectedMonthlyProfit,0)}
});
t("B07 销量不足与非正预测不以当前销量补历史",()=>{
  for(const snapshots of [[],[{productId:"A",date:"2026-12-20",sales:30}],...[[3,2,1],[0,0,0]].map(a=>a.map((sales,i)=>({productId:"A",date:"2026-12-"+(20+i),sales})))]){const s=budgetFixture();s.sources.demo.snapshots=snapshots;const r=c.allocateBudget(s,{budget:600});assert.strictEqual(r.rows.length,0);assert.strictEqual(r.excluded[0].reasonCode,"SALES_INSUFFICIENT")}
});
t("B08 成本向上取分预算余厘不超支",()=>{
  const s=budgetFixture();s.sources.demo.products[0].purchasePrice=50.001;const r=c.allocateBudget(s,{budget:120.029});assert.deepStrictEqual([r.rows[0].unitCost,r.rows[0].units,r.totals.allocatedCost,r.totals.remainingBudget],[60.01,2,120.02,.009]);assert.strictEqual(r.rows[0].expectedMonthlyProfit,80);assert.match(r.warnings.join("；"),/不足一分/)
});
t("B09 极大预算仍整件且所有返回数值有限",()=>{
  const r=c.allocateBudget(budgetFixture(),{budget:1e12});assert.deepStrictEqual([r.rows[0].units,r.totals.allocatedCost,r.totals.remainingBudget,r.totals.expectedMonthlyProfit],[16666666666,999999999960,40,1200]);assertFiniteResult(r);assert.doesNotMatch(r.csv,/Infinity|NaN/)
});
t("B10 空商品正常空结果零分配",()=>{
  const s=budgetFixture();s.sources.demo.products=[];const r=c.allocateBudget(s,{budget:600});assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.rows.length,r.excluded.length,r.totals.allocatedCost,r.totals.remainingBudget],[0,0,0,600]);assert.match(r.message,/暂无商品/)
});
t("B11 预算CSV四种公式前缀含前导空白均保护",()=>{
  for(const name of ["=x","+x","-x","@x"," \t=x"]){const s=budgetFixture();s.sources.demo.products[0].name=name;assert.strictEqual(c.parseCsv(c.allocateBudget(s,{budget:600}).csv).rows[1][2],"'"+name)}
});
t("B12 预算Markdown逐字符转义且冻结状态不变",()=>{
  const s=budgetFixture(),name="x|[<>]"+String.fromCharCode(10)+"y",slash=String.fromCharCode(92);s.sources.demo.products[0].name=name;const before=structuredClone(s);function freeze(x){if(x&&typeof x==="object"){Object.values(x).forEach(freeze);Object.freeze(x)}}freeze(s);const a=c.allocateBudget(s,{budget:600}),b=c.allocateBudget(s,{budget:600});assert(a.markdown.includes("x"+slash+"|"+slash+"[&lt;&gt;"+slash+"] y"));assert.deepStrictEqual(structuredClone(a),structuredClone(b));assert.deepStrictEqual(structuredClone(s),before)
});
t("B13 两种汇率方向统一为CNY且复用成本",()=>{
  for(const [exchangeRate,exchangeDirection] of [[2,"CNY_TO_LOCAL"],[.5,"LOCAL_TO_CNY"]]){const s=budgetFixture();Object.assign(s.markets[0],{exchangeRate,exchangeDirection});s.sources.demo.products[0].price=200;const r=c.allocateBudget(s,{budget:60});assert.deepStrictEqual([r.rows[0].unitCost,r.rows[0].expectedMonthlyProfit,r.rows[0].currency],[60,40,"CNY"])}
});
t("B14 零投入避免无限件数且窗口非法无导出",()=>{
  const s=budgetFixture();s.sources.demo.products[0].purchasePrice=0;s.markets[0].commissionRate=0;let r=c.allocateBudget(s,{budget:600});assert.strictEqual(r.rows.length,0);assert.strictEqual(r.excluded[0].reasonCode,"ZERO_COST");for(const options of [null,[],{budget:600,endDate:""},{budget:600,days:0},{budget:600,extra:1}]){r=c.allocateBudget(s,options);assert.strictEqual(r.ok,false);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])}
});
t("PA01 定价P25中位P75及建议区间固定值",()=>{
  const r=c.buildPricingAdvice(adviceFixture(),"t","A");assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.sampleCount,r.p25,r.median,r.p75,r.breakEvenPrice,r.targetPrice,r.lowerSource,r.upperSource],[4,75,90,105,55.56,71.43,"竞品P25","竞品P75"]);assert.deepStrictEqual(structuredClone(r.suggestedRange),{min:75,max:105});assert.strictEqual(r.position,"带内高位")
});
t("PA02 无竞品回退保本至目标并明确不足",()=>{
  const s=adviceFixture();s.sources.demo.competitors=[];const r=c.buildPricingAdvice(s,"t","A");assert.deepStrictEqual([r.sampleCount,r.position,r.status,r.lowerSource,r.upperSource],[0,"无竞品","insufficient","保本价","目标价"]);assert.deepStrictEqual(structuredClone(r.suggestedRange),{min:55.56,max:71.43});assert.match(r.warnings.join("；"),/不足3/)
});
t("PA03 两个样本只给暂定区间",()=>{
  const s=adviceFixture();s.sources.demo.competitors=bandRows([80,100]);const r=c.buildPricingAdvice(s,"t","A");assert.deepStrictEqual([r.sampleCount,r.p25,r.median,r.p75,r.status],[2,85,90,95,"insufficient"]);assert.deepStrictEqual(structuredClone(r.suggestedRange),{min:85,max:95})
});
t("PA04 四种位置及中位边界固定标签",()=>{
  for(const [price,position] of [[60,"低于下限"],[75,"带内低位"],[90,"带内低位"],[100,"带内高位"],[105,"带内高位"],[120,"高于上限"]]){const s=adviceFixture();s.sources.demo.products[0].price=price;assert.strictEqual(c.buildPricingAdvice(s,"t","A").position,position)}
});
t("PA05 异币种与其它市场竞品隔离",()=>{
  const s=adviceFixture();s.markets.push({...s.markets[0],id:"u",currency:"USD"});s.sources.demo.competitors.push(...bandRows([1,2,3],"u","USD"),...bandRows([1000,2000,3000],"t","USD"));const r=c.buildPricingAdvice(s,"t","A");assert.deepStrictEqual([r.sampleCount,r.p25,r.p75,r.currency],[4,75,105,"CNY"])
});
t("PA06 成本底线高于P25时由保本价决定",()=>{
  const s=adviceFixture();s.sources.demo.products[0].purchasePrice=80;const r=c.buildPricingAdvice(s,"t","A");assert.deepStrictEqual([r.breakEvenPrice,r.targetPrice,r.lowerSource],[88.89,114.29,"保本价"]);assert.deepStrictEqual(structuredClone(r.suggestedRange),{min:88.89,max:105})
});
t("PA07 成本底线超过P75明确无可行交集",()=>{
  const s=adviceFixture();s.sources.demo.products[0].purchasePrice=100;const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.feasible,false);assert.deepStrictEqual(structuredClone(r.suggestedRange),{min:null,max:null});assert.match(r.warnings.join("；"),/无可行交集/);assert.match(r.markdown,/无可行交集/)
});
t("PA08 缺成本汇率未知ID及市场错配严格失败",()=>{
  for(const field of ["purchasePrice","weightKg","exchangeRate"]){const s=adviceFixture();(field==="exchangeRate"?s.markets[0]:s.sources.demo.products[0])[field]=null;const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.ok,false);assert(r.errors.length>0);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])}
  for(const [market,id] of [["ghost","A"],["t","ghost"],["","A"],[null,"A"]])assert.strictEqual(c.buildPricingAdvice(adviceFixture(),market,id).ok,false)
});
t("PA09 定价非法目标及极大保本价返回明确错误",()=>{
  const s=adviceFixture();for(const options of [null,[],{targetMarginPct:100},{targetMarginPct:-1},{targetMarginPct:"20"},{targetMarginPct:NaN},{extra:1}])assert.strictEqual(c.buildPricingAdvice(s,"t","A",options).ok,false);s.sources.demo.products[0].purchasePrice=1e12;const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/保本价不可计算/)
});
t("PA10 定价CSV注入与Markdown转义商品和市场",()=>{
  for(const name of ["=x","+x","-x","@x"]){const s=adviceFixture();s.sources.demo.products[0].name=name;s.markets[0].name=name;const csv=c.parseCsv(c.buildPricingAdvice(s,"t","A").csv);assert.deepStrictEqual([csv.rows[1][2],csv.rows[1][4]],["'"+name,"'"+name])}
  const s=adviceFixture(),name="x|[<>]"+String.fromCharCode(10)+"y",slash=String.fromCharCode(92);s.sources.demo.products[0].name=name;s.markets[0].name=name;const r=c.buildPricingAdvice(s,"t","A");assert(r.markdown.includes("x"+slash+"|"+slash+"[&lt;&gt;"+slash+"] y"));assert.strictEqual(r.markdown.includes("<"),false)
});
t("PA11 定价重复调用冻结状态确定且只读",()=>{
  const s=adviceFixture(),before=structuredClone(s);function freeze(x){if(x&&typeof x==="object"){Object.values(x).forEach(freeze);Object.freeze(x)}}freeze(s);const a=c.buildPricingAdvice(s,"t","A"),b=c.buildPricingAdvice(s,"t","A");assert.deepStrictEqual(structuredClone(a),structuredClone(b));assert.deepStrictEqual(structuredClone(s),before);assertFiniteResult(a)
});
t("PA12 区间下沿向上取分上沿向下取分",()=>{
  const s=adviceFixture();s.sources.demo.competitors=bandRows([70.001,80.003,100.005,120.007]);const r=c.buildPricingAdvice(s,"t","A");assert.deepStrictEqual(structuredClone(r.suggestedRange),{min:77.51,max:105});assert.strictEqual(r.feasible,true)
});
t("V40-UI01 两面板导航与用户文本HTML转义",()=>{
  const s=adviceFixture();s.sources.demo.products[0].name="<img src=x>";s.markets[0].name="<市场>";const {element:el}=reviewPage(s);assert.match(el("#nav").innerHTML,/data-view="budget"/);assert.match(el("#nav").innerHTML,/data-view="pricingadvice"/);for(const id of ["#budgetTable","#pricingAdviceProduct","#pricingAdviceTable"]){assert.match(el(id).innerHTML,/&lt;img src=x&gt;/);assert.doesNotMatch(el(id).innerHTML,/<img/)}assert.match(el("#pricingAdviceTable").innerHTML,/&lt;市场&gt;/)
});
t("V40-UI02 预算CSV复制下载与Markdown完整一致",()=>{
  const s=budgetFixture();let copied="";const {element:el,downloads,storage}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(t){copied=t}}}}),writes=storage.writes.length;el("#budgetAmount").value="600";el("#budgetAmount").oninput();el("#budgetCsv").onclick();el("#budgetCopy").onclick();const r=c.allocateBudget(s,{budget:600});assert.strictEqual(downloads[0].text,r.csv);assert.strictEqual(copied,r.csv);el("#budgetMarkdownCopy").onclick();assert.strictEqual(copied,r.markdown);assert.match(el("#budgetTable").innerHTML,/400/);assert.strictEqual(storage.writes.length,writes)
});
t("V40-UI03 定价参数导出复制与完整报告一致",()=>{
  const s=adviceFixture();let copied="";const {element:el,downloads}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(t){copied=t}}}});el("#pricingAdviceTarget").value="30";el("#pricingAdviceTarget").oninput();el("#pricingAdviceCsv").onclick();el("#pricingAdviceCopy").onclick();const r=c.buildPricingAdvice(s,"t","A",{targetMarginPct:30});assert.strictEqual(downloads[0].text,r.csv);assert.strictEqual(copied,r.markdown);assert.match(el("#pricingAdviceTable").innerHTML,/83.34/)
});
t("V40-UI04 两面板非法参数清屏禁用且可恢复",()=>{
  const {element:el,downloads}=reviewPage(budgetFixture());el("#budgetAmount").value="0";el("#budgetAmount").oninput();assert.strictEqual(el("#budgetCsv").disabled,true);assert.strictEqual(el("#budgetCsvText").value,"");assert.strictEqual(el("#budgetCards").innerHTML,"");el("#budgetCsv").onclick();assert.strictEqual(downloads.length,0);el("#budgetAmount").value="600";el("#budgetAmount").oninput();assert.strictEqual(el("#budgetCsv").disabled,false);el("#pricingAdviceTarget").value="100";el("#pricingAdviceTarget").oninput();assert.strictEqual(el("#pricingAdviceCsv").disabled,true);assert.strictEqual(el("#pricingAdviceMarkdown").value,"");el("#pricingAdviceTarget").value="20";el("#pricingAdviceTarget").oninput();assert.strictEqual(el("#pricingAdviceCsv").disabled,false)
});
t("V40-UI05 来源切换与删除商品后不残留旧结果",()=>{
  const s=budgetFixture(),{element:el}=reviewPage(s,undefined,undefined,{confirm:()=>true});el("#sourceSelect").value="imported";el("#sourceSelect").onchange();assert.match(el("#budgetTable").innerHTML,/暂无预算分配/);assert.match(el("#pricingAdviceNotice").textContent,/暂无/);assert.strictEqual(el("#pricingAdviceMarkdown").value,"");assert.strictEqual(el("#pricingAdviceCsv").disabled,true);el("#sourceSelect").value="demo";el("#sourceSelect").onchange();el("#productBody").onclick({target:{closest:()=>({dataset:{action:"delete-product",id:"A"}})}});assert.match(el("#budgetTable").innerHTML,/暂无预算分配/);assert.strictEqual(el("#pricingAdviceProduct").innerHTML,"");assert.strictEqual(el("#pricingAdviceMarkdown").value,"")
});
t("V40-UI06 复制受限完整选中回退与空态",()=>{
  const {element:el}=reviewPage(budgetFixture());for(const [button,area,preview,title] of [["budgetCopy","budgetCsvText","budgetPreview","来源"],["pricingAdviceCopy","pricingAdviceMarkdown","pricingAdvicePreview","竞品定价建议"]]){let selected="";el("#"+area).focus=()=>{};el("#"+area).select=()=>selected=el("#"+area).value;el("#"+button).onclick();assert.strictEqual(el("#"+preview).open,true);assert.strictEqual(selected,el("#"+area).value);assert(selected.includes(title));assert(selected.includes("演示数据"));assert(selected.includes("A"))}
});

t("B15 超额库存只计一次月需求且给出占款警示",()=>{
  const r=c.allocateBudget(budgetFixture(),{budget:6000}),x=r.rows[0];assert.deepStrictEqual([x.units,x.expectedSales,x.monthlySales,x.candidateMonthlyProfit,x.expectedMonthlyProfit,x.roi,x.paybackDays],[100,30,30,1200,1200,20,150]);assert.match(r.warnings.join("；"),/超过预测月销量/);assert.match(r.markdown,/每件仅售一次/)
});
t("V40-UI07 市场商品切换更新建议且侧栏可滚动",()=>{
  const s=adviceFixture();s.markets.push({...s.markets[0],id:"u",name:"新市场"});s.sources.demo.products.push({...s.sources.demo.products[0],id:"B",marketId:"u",name:"另一个商品",purchasePrice:10});const {element:el}=reviewPage(s);el("#pricingAdviceMarket").value="u";el("#pricingAdviceMarket").onchange();assert.strictEqual(el("#pricingAdviceProduct").value,"B");assert.match(el("#pricingAdviceTable").innerHTML,/另一个商品/);assert.match(el("#pricingAdviceTable").innerHTML,/11.12/);assert.match(el("head").innerHTML,/overflow-y:auto/);assert.match(html,/tablewrap\{overflow:auto/)
});
t("Z10 大稀疏数组在复制前拒绝且极端组合无非有限数",()=>{
  const sparse=new Array(1000000);assert.strictEqual(c.simulatePriceChange(priceChangeFixture(),"A",80,{scenarioPrices:sparse}).ok,false);assert.strictEqual(c.analyzeWeightSensitivity(weightFixture(),{levels:sparse}).ok,false);
  const s=priceChangeFixture();s.sources.demo.products[0].purchasePrice=1e12;for(const price of [1e-304,1e-305,Number.MIN_VALUE]){const r=c.simulatePriceChange(s,"A",price);assertFiniteResult(r);assert.doesNotMatch(r.csv,/Infinity|NaN/);if(r.ok){assert.strictEqual(r.simulated.netProfit,null);assert.match(r.warnings.join("；"),/数据不足/)}else assert.match(r.errors.join("；"),/计算范围/)}
});

// 真实子进程等待Promise完成，避免同步t测试器把未等待的异步断言当作通过。
function lateCopyProbe(mode){
  const boot='const fs=require("fs"),vm=require("vm"),assert=require("assert");const html=fs.readFileSync("dist/index.html","utf8"),script=html.split("<script>")[1].split("</script>")[0],key="commerceos-demo-state-v3";\n'+storageFor.toString()+'\n'+reviewPage.toString()+'\n';
  const run=async function(state,mode){
    const queue=[],page=reviewPage(state,undefined,undefined,{navigator:{clipboard:{writeText(text){return new Promise((resolve,reject)=>queue.push({resolve,reject,text}))}}}}),el=page.element;
    const pricing=mode==="pricing-source-aba",success=mode==="success-source",button=pricing?"pricingAdviceCopy":success?"budgetMarkdownCopy":"budgetCopy",field=pricing?"pricingAdviceMarkdown":success?"budgetMarkdown":"budgetCsvText",preview=pricing?"pricingAdvicePreview":success?"budgetMarkdownPreview":"budgetPreview";
    let selects=0;el("#"+field).focus=()=>{};el("#"+field).select=()=>selects++;el("#"+preview).open=false;
    const first=el("#"+button).onclick();
    if(mode==="latest-copy"||mode==="cross-format-copy"){
      const secondField=mode==="cross-format-copy"?"budgetMarkdown":field,secondPreview=mode==="cross-format-copy"?"budgetMarkdownPreview":preview;
      el("#"+secondField).focus=()=>{};el("#"+secondField).select=()=>selects++;
      const second=el("#"+(mode==="cross-format-copy"?"budgetMarkdownCopy":button)).onclick();queue[0].reject(new Error("copy denied"));await first;const staleSelections=selects;queue[1].reject(new Error("copy denied"));await second;
      return{staleSelections,finalSelections:selects,open:el("#"+secondPreview).open,fullText:el("#"+secondField).value===queue[1].text}
    }
    if(mode==="budget-aba"){el("#budgetAmount").value="0";el("#budgetAmount").oninput();el("#budgetAmount").value="1000";el("#budgetAmount").oninput()}
    else{el("#sourceSelect").value="imported";el("#sourceSelect").onchange();if(pricing){el("#sourceSelect").value="demo";el("#sourceSelect").onchange()}}
    const unchangedText=el("#"+field).value===queue[0].text;el("#toast").textContent="current hint";
    if(success)queue[0].resolve();else queue[0].reject(new Error("copy denied"));await first;
    return{open:el("#"+preview).open,selects,toast:el("#toast").textContent,unchangedText}
  };
  const code=boot+'('+run.toString()+')('+JSON.stringify(budgetFixture())+','+JSON.stringify(mode)+').then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.stack);process.exitCode=1});';
  return JSON.parse(require("child_process").execFileSync(process.execPath,["-e",code],{encoding:"utf8",timeout:15000}).trim())
}
t("V40-UI08 预算参数改回原值仍拒绝迟到复制失败",()=>{assert.deepStrictEqual(lateCopyProbe("budget-aba"),{open:false,selects:0,toast:"current hint",unchangedText:true})});
t("V40-UI09 定价来源切回原数据仍拒绝迟到复制失败",()=>{assert.deepStrictEqual(lateCopyProbe("pricing-source-aba"),{open:false,selects:0,toast:"current hint",unchangedText:true})});
t("V40-UI10 切换来源后迟到成功不覆盖当前提示",()=>{assert.deepStrictEqual(lateCopyProbe("success-source"),{open:false,selects:0,toast:"current hint",unchangedText:false})});
t("V40-UI11 仅最新复制请求可完整回退",()=>{assert.deepStrictEqual(lateCopyProbe("latest-copy"),{staleSelections:0,finalSelections:1,open:true,fullText:true})});
t("V40-UI12 同面板切换CSV与Markdown也只允许最新复制回退",()=>{assert.deepStrictEqual(lateCopyProbe("cross-format-copy"),{staleSelections:0,finalSelections:1,open:true,fullText:true})});

// v4.1：只新增断言，保留既有371项测试。
function promotionFixture(){return budgetFixture()}
function matrixFixture(){const s=adviceFixture();s.markets.push({...s.markets[0],id:"u",name:"美元市场",currency:"USD",exchangeRate:2,commissionRate:.2,baseShipping:10});return s}
function v41LateProbe(prefix,mode){
 const nl=String.fromCharCode(10),boot='const fs=require("fs"),vm=require("vm");const html=fs.readFileSync("dist/index.html","utf8"),script=html.split("<script>")[1].split("</script>")[0],key="commerceos-demo-state-v3";const assert=require("assert");'+nl+storageFor.toString()+nl+reviewPage.toString()+nl;
 const run=async function(state,prefix,mode){const queue=[],page=reviewPage(state,undefined,undefined,{navigator:{clipboard:{writeText(text){return new Promise((resolve,reject)=>queue.push({text,resolve,reject}))}}}}),el=page.element;let selects=0;for(const f of ["CsvText","Markdown"]){el("#"+prefix+f).focus=()=>{};el("#"+prefix+f).select=()=>selects++}el("#"+prefix+"CsvPreview").open=false;el("#"+prefix+"MarkdownPreview").open=false;const first=el("#"+prefix+"CsvCopy").onclick();
 if(mode==="cross-format"){const second=el("#"+prefix+"MarkdownCopy").onclick();queue[0].reject(new Error("copy denied"));await first;const stale=selects;queue[1].reject(new Error("copy denied"));await second;return{stale,selects,open:el("#"+prefix+"MarkdownPreview").open,full:el("#"+prefix+"Markdown").value===queue[1].text}}
 if(mode==="parameters"){el("#promotionDiscount").value="100";el("#promotionDiscount").oninput();el("#promotionDiscount").value="10";el("#promotionDiscount").oninput()}else{el("#sourceSelect").value="imported";el("#sourceSelect").onchange();el("#sourceSelect").value="demo";el("#sourceSelect").onchange()}
 el("#toast").textContent="current hint";if(mode==="success")queue[0].resolve();else queue[0].reject(new Error("copy denied"));await first;return{selects,open:el("#"+prefix+"CsvPreview").open,toast:el("#toast").textContent,full:el("#"+prefix+"CsvText").value===queue[0].text}};
 const code=boot+'('+run.toString()+')('+JSON.stringify(promotionFixture())+','+JSON.stringify(prefix)+','+JSON.stringify(mode)+').then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.stack);process.exitCode=1});';return JSON.parse(require("child_process").execFileSync(process.execPath,["-e",code],{encoding:"utf8",timeout:15000}).trim())
}
t("R10-01 行动清单百分数溢出明确失败",()=>{const s=budgetFixture();s.sources.demo.products[0].price=1e-305;const r=c.buildActionList(s);assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/计算范围/);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""])});
t("R10-02 市场对比阻止百分数溢出导出",()=>{const s=budgetFixture();s.sources.demo.products[0].price=1e-305;const r=c.compareMarkets(s);assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/计算范围/);assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/Infinity|NaN/)});
t("R10-03 零成本保留理论零价且建议为正分币",()=>{const s=budgetFixture();s.sources.demo.products[0].purchasePrice=0;s.sources.demo.competitors=[];const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.breakEvenPrice,r.targetPrice,r.feasible,r.suggestedRange.min,r.suggestedRange.max],[0,0,true,.01,.01]);assert.match(r.warnings.join("；"),/最小正分币/)});
t("R10-04 所有可行建议端点通过既有售价校验",()=>{let count=0;for(const cost of [0,.00001,50,80,100])for(const competitors of [[],bandRows([.001,.002,.003]),bandRows([60,80,100,120])]){const s=adviceFixture(),p=s.sources.demo.products[0];p.purchasePrice=cost;s.sources.demo.competitors=competitors;const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.ok,true);if(r.feasible)for(const price of [r.suggestedRange.min,r.suggestedRange.max]){assert.strictEqual(c.calculateProfit({...p,price,market:s.markets[0]}).ok,true);assert(price>=.01);count++}}assert.strictEqual(count,18)});
t("R10-05 精确P25跨分币边界不能伪造可行区间",()=>{const s=adviceFixture();s.sources.demo.products[0].price=75;s.sources.demo.competitors=bandRows([75,75.00000000000001,75.00000000000001]);const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.feasible,false);assert.deepStrictEqual([r.lowerBound,r.upperBound,r.position],[75.01,75,"低于下限"]);assert.deepStrictEqual(structuredClone(r.suggestedRange),{min:null,max:null})});
t("R10-06 竞品定位直接比较精确P25",()=>{const s=adviceFixture();s.sources.demo.products[0].price=75;s.sources.demo.competitors=bandRows([75,75.00000000000001,75.00000000000001]);const b=c.competitorPriceBands(s.sources.demo.competitors,s.sources.demo.products[0],s.markets).current;assert.strictEqual(b.position,"低于 P25");assert.strictEqual(BigInt(b.exact.p25.n)*2n,BigInt(b.exact.p25.d)*150n+BigInt(b.exact.p25.d)/100000000000000n)});
t("R10-07 分币预算精确整数守恒",()=>{const s=budgetFixture();s.markets[0].commissionRate=0;s.sources.demo.products[0].purchasePrice=.1;const r=c.allocateBudget(s,{budget:.12});assert.deepStrictEqual([r.budgetCents,r.allocatedCents,r.remainingCents],[12,10,2]);assert.strictEqual(r.allocatedCents+r.remainingCents,r.budgetCents);for(const v of [r.budgetCents,r.allocatedCents,r.remainingCents])assert(Number.isSafeInteger(v))});
t("R10-08 预算余厘以精确有理数保留",()=>{const r=c.allocateBudget(budgetFixture(),{budget:60.009});assert.deepStrictEqual([r.budgetCents,r.allocatedCents,r.remainingCents,r.totals.remainingBudget],[6000,6000,0,.009]);assert.strictEqual(BigInt(r.residualBudgetExact.n)*1000n,BigInt(r.residualBudgetExact.d)*9n);assert.strictEqual(BigInt(r.remainingBudgetExact.n)*1000n,BigInt(r.remainingBudgetExact.d)*9n)});
t("R10-09 页面余额与Markdown均为原始余厘",()=>{const {element:el}=reviewPage(budgetFixture());el("#budgetAmount").value="60.009";el("#budgetAmount").oninput();assert.match(el("#budgetCards").innerHTML,/剩余预算CNY<\/div><div class="value">0\.009<\/div>/);assert.match(el("#budgetMarkdown").value,/余额 0\.009/);assert.doesNotMatch(el("#budgetCards").innerHTML,/value">0\.01</)});
t("R10-10 目标率任意小于100并同步控件有效性",()=>{const {element:el}=reviewPage(budgetFixture());let message="未设置";el("#pricingAdviceTarget").setCustomValidity=x=>message=x;el("#pricingAdviceTarget").value="99.999";el("#pricingAdviceTarget").oninput();assert.strictEqual(message,"");assert.strictEqual(el("#pricingAdviceCsv").disabled,false);el("#pricingAdviceTarget").value="100";el("#pricingAdviceTarget").oninput();assert.match(message,/\[0,100\)/);assert.strictEqual(el("#pricingAdviceCsv").disabled,true);assert.doesNotMatch(el(".wrap").innerHTML,/id="pricingAdviceTarget"[^>]*max="99\.99"/)});
t("R10-11 全部决策报告递归有限与文本无非有限值",()=>{for(const price of [100,1e-305,Number.MIN_VALUE]){const s=budgetFixture();s.sources.demo.products[0].price=price;const reports=[c.forecastSnapshots(s),c.buildActionList(s),c.planRestock(s),c.compareMarkets(s),c.simulatePriceChange(s,"A",price),c.analyzeWeightSensitivity(s),c.allocateBudget(s,{budget:100}),c.buildPricingAdvice(s,"t","A"),c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:7}),c.buildPricingMatrix(s,"A")];for(const r of reports){assert.strictEqual(typeof r.ok,"boolean");assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/Infinity|NaN/)}}});
t("R10-12 上沿精确向下取分不提前舍入",()=>{const s=adviceFixture();s.sources.demo.competitors=bandRows([74.99,75.00999999999999,75.00999999999999]);const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.upperBound,75);assert.strictEqual(r.lowerBound,75);assert.strictEqual(r.feasible,true)});
t("PM01 手算促销收入成本增量与ROI",()=>{const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10,elasticity:10,adSpend:100});assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.promoPrice,r.dailyBaseline,r.baselineUnits,r.promoUnits,r.revenue,r.procurementCost,r.shippingCost,r.commissionCost,r.totalCost,r.promoProfit,r.baselineProfit,r.incrementalProfit,r.roi,r.breakEvenAdSpend,r.verdict],[90,1,10,20,1800,1000,0,180,1280,520,400,120,1.2,220,"值得投放"])});
t("PM02 默认弹性和广告费给出固定结果",()=>{const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10});assert.deepStrictEqual([r.elasticity,r.adSpend,r.promoUnits,r.promoProfit,r.baselineProfit,r.incrementalProfit,r.roi,r.breakEvenAdSpend,r.verdict],[1.5,0,12,372,400,-28,null,null,"不建议"])});
t("PM03 折扣零严格拒绝",()=>{const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:0,durationDays:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/discountPct/)});
t("PM04 折扣100和负数严格拒绝",()=>{for(const discountPct of [100,-1,96]){const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct,durationDays:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/discountPct/)}});
t("PM05 折扣非数与数字字符串严格拒绝",()=>{for(const discountPct of ["10",null,undefined,NaN,Infinity,true]){const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct,durationDays:10});assert.strictEqual(r.ok,false);assert.deepStrictEqual([r.csv,r.markdown,r.rows.length],["","",0])}});
t("PM06 持续天数严格整数与边界",()=>{for(const durationDays of [0,91,1.5,"10",null,NaN])assert.strictEqual(c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays}).ok,false);for(const durationDays of [1,90])assert.strictEqual(c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays}).durationDays,durationDays)});
t("PM07 广告为零时ROI为空且金额有效",()=>{const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10,elasticity:10,adSpend:0});assert.strictEqual(r.roi,null);assert.strictEqual(r.incrementalProfit,220);assert.strictEqual(r.totalCost,1180);assertFiniteResult(r)});
t("PM08 非法广告费严格拒绝",()=>{for(const adSpend of [-1,"0",null,NaN,Infinity,1e9+1]){const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10,adSpend});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/adSpend/)}});
t("PM09 广告上限1e9有限且仍反映亏损",()=>{const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10,elasticity:10,adSpend:1e9});assert.strictEqual(r.ok,true);assert.strictEqual(r.promoProfit,-999999380);assert.strictEqual(r.incrementalProfit,-999999780);assert.strictEqual(r.verdict,"不建议");assertFiniteResult(r)});
t("PM10 缺成本不产生可执行模拟",()=>{const s=promotionFixture();s.sources.demo.products[0].purchasePrice=null;const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/采购价/)});
t("PM11 缺售价与缺汇率明确失败",()=>{for(const edit of [s=>s.sources.demo.products[0].price=null,s=>s.markets[0].exchangeRate=null]){const s=promotionFixture();edit(s);const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/价格|汇率/)}});
t("PM12 缺预测不借用当前商品销量",()=>{const s=promotionFixture();s.sources.demo.snapshots=[];s.sources.demo.products[0].sales30=999;const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/无法模拟.*销量预测/)});
t("PM13 零销量预测明确无法模拟",()=>{const s=promotionFixture();s.sources.demo.snapshots.forEach(x=>x.sales=0);const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/日均销量大于0/)});
t("PM14 弹性0无销量增量",()=>{const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10,elasticity:0});assert.deepStrictEqual([r.baselineUnits,r.promoUnits,r.promoProfit,r.incrementalProfit],[10,10,310,-90])});
t("PM15 非法弹性严格拒绝",()=>{for(const elasticity of [-.1,10.1,"1.5",null,NaN,Infinity]){const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10,elasticity});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/elasticity/)}});
t("PM16 保本广告费相邻分币精确三态",()=>{for(const [adSpend,increment,verdict] of [[219.99,.01,"值得投放"],[220,0,"保本"],[220.01,-.01,"不建议"]]){const r=c.simulatePromotion(promotionFixture(),"t","A",{discountPct:10,durationDays:10,elasticity:10,adSpend});assert.strictEqual(r.breakEvenAdSpend,220);assert.strictEqual(r.incrementalProfit,increment);assert.strictEqual(r.verdict,verdict)}});
t("PM17 保本广告费向下取分保留真实边界",()=>{const s=promotionFixture();s.markets[0].commissionRate=.10001;const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10,elasticity:10,adSpend:219.99}),over=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10,elasticity:10,adSpend:220});assert.strictEqual(r.breakEvenAdSpend,219.99);assert.strictEqual(r.verdict,"值得投放");assert.strictEqual(over.verdict,"不建议")});
t("PM18 预测均值口径与销量向上取整",()=>{const s=promotionFixture();s.sources.demo.snapshots.forEach(x=>x.sales=10);const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:1,elasticity:0});assert.strictEqual(r.dailyBaseline,1/3);assert.deepStrictEqual([r.baselineUnits,r.promoUnits],[1,1]);assert.match(r.markdown,/向上取整/) });
t("PM19 复用十进制折后价到分",()=>{const s=promotionFixture();s.sources.demo.products[0].price=10.05;s.sources.demo.products[0].purchasePrice=0;const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert.strictEqual(r.promoPrice,9.05)});
t("PM20 折后零分售价拒绝且不钳制折扣",()=>{const s=promotionFixture();s.sources.demo.products[0].price=.01;const r=c.simulatePromotion(s,"t","A",{discountPct:95,durationDays:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/最小正分币/) });
t("PM21 缺市场未知商品和错配严格失败",()=>{for(const [market,id] of [["missing","A"],["t","missing"],["u","A"]]){const r=c.simulatePromotion(promotionFixture(),market,id,{discountPct:10,durationDays:10});assert.strictEqual(r.ok,false);assert.strictEqual(r.csv,"")}});
t("PM22 冻结状态确定性且不改原数据",()=>{const s=promotionFixture(),before=structuredClone(s);function freeze(x){if(x&&typeof x==="object"){Object.values(x).forEach(freeze);Object.freeze(x)}}freeze(s);const a=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10}),b=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert.deepStrictEqual(structuredClone(a),structuredClone(b));assert.deepStrictEqual(structuredClone(s),before);assert.strictEqual(a.ok,true)});
t("PM23 CSV各公式前缀防护与Markdown完整转义",()=>{for(const name of ["=x","+x","-x","@x"]){const s=promotionFixture();s.sources.demo.products[0].name=name;s.markets[0].name=name;const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert.deepStrictEqual([c.parseCsv(r.csv).rows[1][2],c.parseCsv(r.csv).rows[1][4]],["'"+name,"'"+name])}const s=promotionFixture(),name="x|[<]"+String.fromCharCode(10)+"y",slash=String.fromCharCode(92);s.sources.demo.products[0].name=name;const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10});assert(r.markdown.includes("x"+slash+"|"+slash+"[&lt;"+slash+"] y"));assert.doesNotMatch(r.markdown,/<|x\|\[<\]/)});
t("PM24 极大销量安全拒绝且导出为空",()=>{const s=promotionFixture();s.sources.demo.snapshots.forEach(x=>x.sales=Number.MAX_SAFE_INTEGER);const r=c.simulatePromotion(s,"t","A",{discountPct:95,durationDays:90,elasticity:10});assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/安全整数/);assertFiniteResult(r);assert.strictEqual(r.csv,"")});
t("PM25 汇率采购物流佣金逐项复用",()=>{const s=promotionFixture();s.markets[0].exchangeRate=2;s.markets[0].baseShipping=3;s.markets[0].perKgFee=2;s.sources.demo.products[0].weightKg=1;s.sources.demo.products[0].purchasePrice=25;const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10,elasticity:0});assert.deepStrictEqual([r.procurementCost,r.shippingCost,r.commissionCost,r.totalCost,r.promoProfit,r.baselineProfit],[500,50,90,640,260,350])});
t("PM26 非对象及未知选项失败",()=>{for(const options of [null,[],"x",{discountPct:10,durationDays:10,extra:1}]){const r=c.simulatePromotion(promotionFixture(),"t","A",options);assert.strictEqual(r.ok,false);assert(r.errors.length>0)}});
t("MX01 两市场换汇费用与稳定排序固定值",()=>{const r=c.buildPricingMatrix(matrixFixture(),"A");assert.strictEqual(r.ok,true);assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.currency,x.exchangeRate,x.costCny,x.priceLocal,x.priceCny,x.netProfitCny,x.netMarginPct,x.status]),[["t","CNY",1,50,100,100,40,40,"可定价"],["u","USD",2,55,200,100,25,25,"可定价"]]);assert.strictEqual(r.summary.bestMarketId,"t");assert.strictEqual(r.summary.priceableCount,2)});
t("MX02 同净利率按市场ID升序",()=>{const s=matrixFixture();s.markets[1]={...s.markets[0],id:"a",name:"同分市场"};s.markets.reverse();const r=c.buildPricingMatrix(s,"A");assert.deepStrictEqual(Array.from(r.rows,x=>x.marketId),["a","t"]);assert.strictEqual(r.summary.bestMarketId,"a")});
t("MX03 缺汇率单列且不混入最优",()=>{const s=matrixFixture();s.markets[1].exchangeRate=null;const r=c.buildPricingMatrix(s,"A"),x=r.rows.find(x=>x.marketId==="u");assert.strictEqual(r.ok,true);assert.deepStrictEqual([x.exchangeRate,x.status,x.netMarginPct,x.adviceLow,x.priceCny],[null,"缺汇率",null,null,null]);assert.match(x.reasons.join("；"),/汇率/);assert.strictEqual(r.summary.bestMarketId,"t")});
t("MX04 缺竞品仍给成本区间并警示",()=>{const r=c.buildPricingMatrix(matrixFixture(),"A"),u=r.rows.find(x=>x.marketId==="u");assert.deepStrictEqual([u.competitorSamples,u.bandLocal,u.adviceLow,u.adviceHigh,u.position],[0,null,137.5,183.34,"无竞品"]);assert.match(u.warnings.join("；"),/缺同市场同币种竞品/)});
t("MX05 亏损市场参与排序但不伪造正利润",()=>{const s=matrixFixture();s.markets[1].baseShipping=200;const r=c.buildPricingMatrix(s,"A"),u=r.rows.find(x=>x.marketId==="u");assert.deepStrictEqual([u.netProfitCny,u.netMarginPct,u.status],[-70,-70,"可定价"]);assert.strictEqual(r.rows[0].marketId,"t");assert.strictEqual(r.summary.bestMarketId,"t")});
t("MX06 零成本矩阵所有可行下限至少一分",()=>{const s=matrixFixture();s.sources.demo.products[0].purchasePrice=0;s.sources.demo.competitors=[];s.markets.forEach(m=>m.baseShipping=0);const r=c.buildPricingMatrix(s,"A");assert.deepStrictEqual(Array.from(r.rows,x=>[x.adviceLow,x.adviceHigh]),[[.01,.01],[.01,.01]]);for(const x of r.rows)assert.strictEqual(c.calculateProfit({...s.sources.demo.products[0],price:x.adviceLow,market:s.markets.find(m=>m.id===x.marketId)}).ok,true)});
t("MX07 币种与市场隔离竞品样本",()=>{const s=matrixFixture();s.sources.demo.competitors.push(...bandRows([140,180,220],"u","USD"),...bandRows([1,2,3],"u","CNY"));const r=c.buildPricingMatrix(s,"A");assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.competitorSamples,x.bandLocal.p25,x.bandLocal.p50,x.bandLocal.p75]),[["t",4,75,90,105],["u",3,160,180,200]])});
t("MX08 缺采购成本所有市场明确缺成本",()=>{const s=matrixFixture();s.sources.demo.products[0].purchasePrice=null;const r=c.buildPricingMatrix(s,"A");assert.deepStrictEqual(Array.from(r.rows,x=>[x.status,x.netMarginPct,x.adviceLow]),[["缺成本",null,null],["缺成本",null,null]]);assert.strictEqual(r.summary.bestMarketId,null)});
t("MX09 缺价格不回填虚构当地价",()=>{const s=matrixFixture();s.sources.demo.products[0].price=null;const r=c.buildPricingMatrix(s,"A");assert.deepStrictEqual(Array.from(r.rows,x=>[x.priceLocal,x.status]),[[null,"数据不足"],[null,"数据不足"]]);assert.strictEqual(r.summary.priceableCount,0)});
t("MX10 反向汇率与正向汇率结果相同",()=>{const a=matrixFixture(),b=matrixFixture();b.markets[1].exchangeRate=.5;b.markets[1].exchangeDirection="LOCAL_TO_CNY";const x=c.buildPricingMatrix(a,"A").rows[1],y=c.buildPricingMatrix(b,"A").rows[1];assert.deepStrictEqual([x.priceLocal,x.priceCny,x.costCny,x.netProfitCny,x.adviceLow,x.adviceHigh],[y.priceLocal,y.priceCny,y.costCny,y.netProfitCny,y.adviceLow,y.adviceHigh]);assert.strictEqual(y.exchangeDirection,"LOCAL_TO_CNY")});
t("MX11 CSV公式前缀全部防护",()=>{for(const name of ["=x","+x","-x","@x"]){const s=matrixFixture();s.sources.demo.products[0].name=name;s.markets[0].name=name;const r=c.buildPricingMatrix(s,"A"),row=c.parseCsv(r.csv).rows[1];assert.deepStrictEqual([row[2],row[4]],["'"+name,"'"+name])}});
t("MX12 Markdown转义竖线方括号HTML与换行",()=>{const s=matrixFixture(),name="x|[<]"+String.fromCharCode(10)+"y",slash=String.fromCharCode(92);s.sources.demo.products[0].name=name;s.markets[0].name=name;const r=c.buildPricingMatrix(s,"A");assert(r.markdown.includes("x"+slash+"|"+slash+"[&lt;"+slash+"] y"));assert.doesNotMatch(r.markdown,/<|x\|\[<\]/)});
t("MX13 冻结状态重复调用确定且无修改",()=>{const s=matrixFixture(),before=structuredClone(s);function freeze(x){if(x&&typeof x==="object"){Object.values(x).forEach(freeze);Object.freeze(x)}}freeze(s);const a=c.buildPricingMatrix(s,"A"),b=c.buildPricingMatrix(s,"A");assert.strictEqual(a.rows.length,2);assert.deepStrictEqual(structuredClone(a),structuredClone(b));assert.deepStrictEqual(structuredClone(s),before)});
t("MX14 非法选项未知商品重复市场拒绝",()=>{for(const options of [null,[],{targetMarginPct:100},{targetMarginPct:"20"},{targetMarginPct:NaN},{extra:1}])assert.strictEqual(c.buildPricingMatrix(matrixFixture(),"A",options).ok,false);assert.strictEqual(c.buildPricingMatrix(matrixFixture(),"missing").ok,false);const s=matrixFixture();s.markets.push({...s.markets[0]});const r=c.buildPricingMatrix(s,"A");assert.strictEqual(r.ok,false);assert.strictEqual(r.csv,"")});
t("MX15 无市场返回明确空矩阵",()=>{const s=matrixFixture();s.markets=[];const r=c.buildPricingMatrix(s,"A");assert.strictEqual(r.ok,true);assert.deepStrictEqual([r.rows.length,r.summary.marketCount,r.summary.bestMarketId],[0,0,null])});
t("MX16 成本高于竞品上沿保留不可行原因",()=>{const s=matrixFixture();s.sources.demo.products[0].purchasePrice=100;const r=c.buildPricingMatrix(s,"A"),t=r.rows.find(x=>x.marketId==="t");assert.deepStrictEqual([t.adviceLow,t.adviceHigh],[null,null]);assert.match(t.reasons.join("；"),/不可行.*无可行交集/);assert.strictEqual(t.netProfitCny,-10)});
t("MX17 原市场缺汇率不借用其它币种原价",()=>{const s=matrixFixture();s.markets[0].exchangeRate=null;const r=c.buildPricingMatrix(s,"A");assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.priceLocal,x.netMarginPct,x.status]),[["t",100,null,"缺汇率"],["u",null,null,"数据不足"]]);assert.strictEqual(r.summary.bestMarketId,null)});
t("MX18 目标率改变仅更新建议并标注币种",()=>{const r=c.buildPricingMatrix(matrixFixture(),"A",{targetMarginPct:30}),u=r.rows.find(x=>x.marketId==="u");assert.strictEqual(u.adviceHigh,220);assert.strictEqual(u.netProfitCny,25);assert.match(r.csv,/USD/);assert.match(r.markdown,/当地/)});
t("MX19 极小原价返回有限数据不足",()=>{const s=matrixFixture();s.sources.demo.products[0].price=1e-305;const r=c.buildPricingMatrix(s,"A");assert.strictEqual(r.rows[0].netMarginPct,null);assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/Infinity|NaN/);assert.match(r.warnings.join("；"),/计算范围|有效范围/) });
t("V41-UI01 两面板导航及商品市场HTML完整转义",()=>{const s=promotionFixture();s.sources.demo.products[0].name="<img src=x>";s.markets[0].name="<市场>";const {element:el}=reviewPage(s);assert.match(el("#nav").innerHTML,/data-view="promotion"/);assert.match(el("#nav").innerHTML,/data-view="pricingmatrix"/);for(const id of ["#promotionProduct","#promotionTable","#pricingMatrixProduct","#pricingMatrixTable"]){assert.match(el(id).innerHTML,/&lt;img src=x&gt;/);assert.doesNotMatch(el(id).innerHTML,/<img/)}assert.match(el("#promotionTable").innerHTML,/&lt;市场&gt;/);assert.match(el("#pricingMatrixTable").innerHTML,/&lt;市场&gt;/)});
t("V41-UI02 促销输入更新卡片情景表与CSV下载复制",()=>{const s=promotionFixture();let copied="";const {element:el,downloads,storage}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}}),writes=storage.writes.length;for(const [id,value] of [["promotionDiscount","10"],["promotionDays","10"],["promotionElasticity","10"],["promotionAdSpend","100"]]){el("#"+id).value=value;el("#"+id).oninput()}el("#promotionCsv").onclick();el("#promotionCsvCopy").onclick();const r=c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:10,elasticity:10,adSpend:100});assert.strictEqual(downloads[0].text,r.csv);assert.strictEqual(copied,r.csv);el("#promotionMarkdownCopy").onclick();assert.strictEqual(copied,r.markdown);assert.match(el("#promotionCards").innerHTML,/值得投放/);assert.match(el("#promotionTable").innerHTML,/1,800/);assert.strictEqual(storage.writes.length,writes)});
t("V41-UI03 矩阵输入下载CSV及复制报告完全一致",()=>{const s=matrixFixture();let copied="";const {element:el,downloads}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(text){copied=text}}}});el("#pricingMatrixTarget").value="30";el("#pricingMatrixTarget").oninput();const r=c.buildPricingMatrix(s,"A",{targetMarginPct:30});el("#pricingMatrixCsv").onclick();el("#pricingMatrixCsvCopy").onclick();assert.strictEqual(downloads[0].text,r.csv);assert.strictEqual(copied,r.csv);el("#pricingMatrixMarkdownCopy").onclick();assert.strictEqual(copied,r.markdown);assert.match(el("#pricingMatrixTable").innerHTML,/美元市场/);assert.match(el("#pricingMatrixTable").innerHTML,/USD/)});
t("V41-UI04 促销非法参数清空报告禁用并恢复",()=>{const {element:el,downloads}=reviewPage(promotionFixture());el("#promotionDiscount").value="100";el("#promotionDiscount").oninput();for(const id of ["#promotionCsvText","#promotionMarkdown"])assert.strictEqual(el(id).value,"");assert.strictEqual(el("#promotionCards").innerHTML,"");assert.strictEqual(el("#promotionCsv").disabled,true);assert.match(el("#promotionNotice").textContent,/discountPct/);el("#promotionCsv").onclick();assert.strictEqual(downloads.length,0);el("#promotionDiscount").value="10";el("#promotionDiscount").oninput();assert.strictEqual(el("#promotionCsv").disabled,false)});
t("V41-UI05 矩阵非法目标有效性与错误态清屏",()=>{const {element:el}=reviewPage(matrixFixture());let message="";el("#pricingMatrixTarget").setCustomValidity=t=>message=t;el("#pricingMatrixTarget").value="100";el("#pricingMatrixTarget").oninput();assert.match(message,/\[0,100\)/);assert.strictEqual(el("#pricingMatrixCards").innerHTML,"");assert.strictEqual(el("#pricingMatrixCsvText").value,"");assert.strictEqual(el("#pricingMatrixMarkdown").value,"");assert.strictEqual(el("#pricingMatrixCsv").disabled,true);el("#pricingMatrixTarget").value="99.999";el("#pricingMatrixTarget").oninput();assert.strictEqual(message,"");assert.strictEqual(el("#pricingMatrixCsv").disabled,false)});
t("V41-UI06 来源切换清空两个新面板旧结果",()=>{const {element:el}=reviewPage(promotionFixture());assert.notStrictEqual(el("#promotionMarkdown").value,"");assert.notStrictEqual(el("#pricingMatrixMarkdown").value,"");el("#sourceSelect").value="imported";el("#sourceSelect").onchange();for(const prefix of ["promotion","pricingMatrix"]){assert.strictEqual(el("#"+prefix+"Markdown").value,"");assert.strictEqual(el("#"+prefix+"CsvText").value,"");assert.strictEqual(el("#"+prefix+"Csv").disabled,true);assert.match(el("#"+prefix+"Notice").textContent,/暂无/)}el("#sourceSelect").value="demo";el("#sourceSelect").onchange();assert.strictEqual(el("#promotionCsv").disabled,false);assert.strictEqual(el("#pricingMatrixCsv").disabled,false)});
t("V41-UI07 删除最后商品清除两面板",()=>{const {element:el}=reviewPage(promotionFixture(),undefined,undefined,{confirm:()=>true});el("#productBody").onclick({target:{closest:()=>({dataset:{action:"delete-product",id:"A"}})}});for(const prefix of ["promotion","pricingMatrix"]){assert.strictEqual(el("#"+prefix+"Product").innerHTML,"");assert.strictEqual(el("#"+prefix+"Markdown").value,"");assert.strictEqual(el("#"+prefix+"Csv").disabled,true);assert.match(el("#"+prefix+"Table").innerHTML,/暂无/)}});
t("V41-UI08 无剪贴板时完整报告回退选中",()=>{const {element:el}=reviewPage(promotionFixture());for(const [prefix,suffix,field,preview,title] of [["promotion","CsvCopy","CsvText","CsvPreview","来源"],["promotion","MarkdownCopy","Markdown","MarkdownPreview","促销情景模拟"],["pricingMatrix","CsvCopy","CsvText","CsvPreview","来源"],["pricingMatrix","MarkdownCopy","Markdown","MarkdownPreview","多市场定价矩阵"]]){let text="";el("#"+prefix+field).focus=()=>{};el("#"+prefix+field).select=()=>text=el("#"+prefix+field).value;el("#"+prefix+suffix).onclick();assert.strictEqual(text,el("#"+prefix+field).value);assert(text.includes(title));assert(text.includes("演示数据"));assert(text.includes("A"));assert.strictEqual(el("#"+prefix+preview).open,true)}});
t("V41-UI09 缺预测促销错误态不影响矩阵",()=>{const s=promotionFixture();s.sources.demo.snapshots=[];const {element:el}=reviewPage(s);assert.match(el("#promotionNotice").textContent,/无法模拟/);assert.strictEqual(el("#promotionMarkdown").value,"");assert.strictEqual(el("#promotionCsv").disabled,true);assert.strictEqual(el("#pricingMatrixCsv").disabled,false)});
t("V41-UI10 窄屏复用滚动表格且新控件ID唯一",()=>{const {element:el}=reviewPage(promotionFixture());for(const id of ["#promotionTable","#pricingMatrixTable"])assert.match(el(id).innerHTML,/<div class="tablewrap">/);assert.match(html,/tablewrap\{overflow:auto/);const ids=Array.from(el(".wrap").innerHTML.matchAll(/id="((?:promotion|pricingMatrix)[^"]*)"/g),x=>x[1]);assert.strictEqual(ids.length,30);assert.strictEqual(new Set(ids).size,ids.length)});
t("V41-UI11 促销来源切回仍拒绝迟到失败",()=>{assert.deepStrictEqual(v41LateProbe("promotion","reject"),{selects:0,open:false,toast:"current hint",full:false})});
t("V41-UI12 矩阵来源切回仍拒绝迟到成功",()=>{assert.deepStrictEqual(v41LateProbe("pricingMatrix","success"),{selects:0,open:false,toast:"current hint",full:true})});
t("V41-UI13 促销跨格式复制仅最新回退",()=>{assert.deepStrictEqual(v41LateProbe("promotion","cross-format"),{stale:0,selects:1,open:true,full:true})});
t("V41-UI14 矩阵跨格式复制仅最新回退",()=>{assert.deepStrictEqual(v41LateProbe("pricingMatrix","cross-format"),{stale:0,selects:1,open:true,full:true})});
t("V41-UI15 促销参数改回原值仍拒绝迟到失败",()=>{assert.deepStrictEqual(v41LateProbe("promotion","parameters"),{selects:0,open:false,toast:"current hint",full:true})});
t("MX20 净利率显示同值仍按精确利润率排序",()=>{const s=matrixFixture();s.markets[1]={...s.markets[0],id:"a",name:"略低市场",commissionRate:.100001};const r=c.buildPricingMatrix(s,"A");assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.netMarginPct]),[["t",40],["a",40]]);assert.strictEqual(r.summary.bestMarketId,"t")});
t("R10-13 精确成本底线等于显示P25仍识别竞品来源",()=>{const s=adviceFixture();s.sources.demo.products[0].purchasePrice=67.5;s.sources.demo.competitors=bandRows([75,75.00000000000001,75.00000000000001]);const r=c.buildPricingAdvice(s,"t","A");assert.strictEqual(r.breakEvenPrice,75);assert.strictEqual(r.lowerSource,"竞品P25");assert.strictEqual(r.lowerBound,75.01);assert.strictEqual(r.feasible,false)});
t("V41-UI16 初始空数据禁用所有新导出",()=>{const s=promotionFixture();s.sources.demo.products=[];s.sources.demo.snapshots=[];const {element:el,downloads}=reviewPage(s);for(const prefix of ["promotion","pricingMatrix"]){for(const suffix of ["Csv","CsvCopy","MarkdownCopy"])assert.strictEqual(el("#"+prefix+suffix).disabled,true);assert.strictEqual(el("#"+prefix+"CsvText").value,"");assert.strictEqual(el("#"+prefix+"Markdown").value,"");el("#"+prefix+"Csv").onclick();assert.match(el("#"+prefix+"Notice").textContent,/暂无/)}assert.strictEqual(downloads.length,0)});
t("R10-14 通用及穿透报告极端百分数无溢出文本",()=>{const s=budgetFixture();s.sources.demo.products[0].price=1e-305;const d={source:"演示数据",product:s.sources.demo.products[0],products:s.sources.demo.products,markets:s.markets,competitors:[],weights:s.settings.weights,generatedAt:"2026-12-29T00:00:00Z"};const rows=c.buildReportRows(d.products,[],d.markets,d.source,d.weights);assertFiniteResult(rows);assert.match(rows.rows[1][9],/计算范围错误/);const selection=c.buildSelectionReport(d);assert.strictEqual(selection.ok,true);for(const text of [c.toCsv(rows.rows),c.buildHtmlReport(d),selection.csv,selection.html,c.buildDiagnosisMarkdown(d)])assert.doesNotMatch(text,/Infinity|NaN/)});
t("R10-15 敏感度报告递归有限并明确范围错误",()=>{const s=budgetFixture(),p=s.sources.demo.products[0];p.price=1e-305;const r=c.profitSensitivity({...p,market:s.markets[0]});assert.strictEqual(r.ok,false);assert.match(r.message,/计算范围/);assertFiniteResult(r);assert.strictEqual(c.sensitivitySvg(r.points),"");const matrix=c.profitSensitivityMatrix(p,s.markets[0]);assertFiniteResult(matrix);assert.strictEqual(matrix.ok,false);assert.doesNotMatch(c.sensitivityMatrixCsv(matrix),/Infinity|NaN/)});

// v4.1 第二轮：原商品币种校验回归，保留之前全部断言。
t("MX21 原商品币种错配拒绝且无报告",()=>{const s=matrixFixture();s.sources.demo.products[0].currency="USD";const before=structuredClone(s),r=c.buildPricingMatrix(s,"A");assert.strictEqual(r.ok,false);assert.match(r.errors.join("；"),/原商品币种.*不匹配/);assert.deepStrictEqual([r.rows.length,r.csv,r.markdown],[0,"",""]);assert.deepStrictEqual(structuredClone(s),before);assertFiniteResult(r)});
t("MX22 原商品显式匹配币种保留合法跨市场换算",()=>{const s=matrixFixture();s.sources.demo.products[0].currency="CNY";const r=c.buildPricingMatrix(s,"A");assert.strictEqual(r.ok,true);assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.currency,x.priceLocal,x.priceCny,x.netProfitCny,x.netMarginPct]),[["t","CNY",100,100,40,40],["u","USD",200,100,25,25]]);assert.strictEqual(r.summary.bestMarketId,"t");assert.strictEqual(s.sources.demo.products[0].currency,"CNY")});
// v4.2 固定样例均以分币金额或外部手算值作断言。
function v42Reject(report,pattern){
  assert.strictEqual(report.ok,false);assert.match(report.errors.join("；"),pattern);
  assert.deepStrictEqual([report.rows.length,report.csv,report.markdown],[0,"",""])
}
function v42Stable(fn,s,options){
  // 演示数据来自 VM，先将夹具与深拷贝置于同一运行域。
  s=structuredClone(s);const before=structuredClone([s,options]);
  function freeze(x){if(x&&typeof x==="object"){Object.values(x).forEach(freeze);Object.freeze(x)}}
  freeze(s);freeze(options);
  const a=fn(s,options),b=fn(s,options);assert.strictEqual(a.rows.length,1);
  assert.deepStrictEqual([s,options],before);assert.deepStrictEqual(a,b);assertFiniteResult(a)
}
function stressUS(options){
  const r=c.runStressTest(c.defaultState(),options),x=r.rows.find(p=>p.productId==="SKU-DEMO-001");
  return [x.shockedRevenueCny,x.shockedProfitCny,x.shockedMarginPct,x.profitDeltaCny,x.marginDeltaPp,x.flag]
}
t("ST01 零冲击逐行对照四件演示商品",()=>{
  const s=c.defaultState(),r=c.runStressTest(s,{fxPct:0,costPct:0,logisticsPct:0,commissionPct:0});
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.baselineProfitCny,x.shockedProfitCny,x.profitDeltaCny,x.marginDeltaPp,x.flag]),[
    ["au",246.17,246.17,0,0,"unchanged"],["ca",162.55,162.55,0,0,"unchanged"],["gb",247.11,247.11,0,0,"unchanged"],["us",501.42,501.42,0,0,"unchanged"]]);
  for(const x of r.rows){
    const ref=c.buildPricingMatrix(s,x.productId).rows.find(m=>m.marketId===x.marketId);
    assert.deepStrictEqual([x.baselineRevenueCny,x.baselineProfitCny,x.baselineMarginPct],[ref.priceCny,ref.netProfitCny,ref.netMarginPct])
  }
});
t("ST02 零冲击合计和最差商品空值",()=>{
  const x=c.runStressTest(c.defaultState(),{}).summary;
  assert.deepStrictEqual([x.productCount,x.computedCount,x.skippedCount,x.totalBaselineProfitCny,x.totalShockedProfitCny,x.totalDeltaCny,x.worstProduct],[4,4,0,1157.25,1157.25,0,null])
});
t("ST03 美国汇率上调10%",()=>assert.deepStrictEqual(stressUS({fxPct:10}),[582.08,454.2,78.03,-47.22,-.28,"worsened"]));
t("ST04 美国采购上调10%",()=>assert.deepStrictEqual(stressUS({costPct:10}),[640.29,499.62,78.03,-1.8,-.28,"worsened"]));
t("ST05 美国两项物流上调10%",()=>assert.deepStrictEqual(stressUS({logisticsPct:10}),[640.29,495.74,77.42,-5.68,-.89,"worsened"]));
t("ST06 美国佣金相对上调10%",()=>assert.deepStrictEqual(stressUS({commissionPct:10}),[640.29,495.02,77.31,-6.4,-1,"worsened"]));
t("ST07 美国四项组合冲击",()=>assert.deepStrictEqual(stressUS({fxPct:10,costPct:10,logisticsPct:10,commissionPct:10}),[582.08,441.42,75.83,-60,-2.48,"worsened"]));
t("ST08 反向汇率上升增加人民币收入",()=>{
  const s=promotionFixture();Object.assign(s.markets[0],{exchangeRate:2,exchangeDirection:"LOCAL_TO_CNY"});
  const x=c.runStressTest(s,{fxPct:10}).rows[0];
  assert.deepStrictEqual([x.baselineRevenueCny,x.shockedRevenueCny,x.baselineProfitCny,x.shockedProfitCny,x.profitDeltaCny,x.flag],[200,220,130,148,18,"improved"])
});
t("ST09 四参数上下限可计算",()=>{
  const s=promotionFixture();
  for(const k of ["fxPct","costPct","logisticsPct","commissionPct"])for(const v of [-90,500]){
    const r=c.runStressTest(s,{[k]:v});assert.strictEqual(r.rows[0].status,"ok");assertFiniteResult(r)
  }
});
t("ST10 拒绝越界冲击",()=>{
  for(const k of ["fxPct","costPct","logisticsPct","commissionPct"])for(const v of [-91,501])v42Reject(c.runStressTest(promotionFixture(),{[k]:v}),new RegExp(k))
});
t("ST11 拒绝非数字及非有限冲击",()=>{
  for(const k of ["fxPct","costPct","logisticsPct","commissionPct"])for(const v of ["10",null,undefined,NaN,Infinity,-Infinity,true,false])v42Reject(c.runStressTest(promotionFixture(),{[k]:v}),new RegExp(k))
});
t("ST12 拒绝非对象与未知选项",()=>{
  for(const options of [null,[],false,"0",new Date(0)])v42Reject(c.runStressTest(promotionFixture(),options),/对象/);
  v42Reject(c.runStressTest(promotionFixture(),{extra:0}),/不支持/)
});
t("ST13 缺成本仅跳过该商品",()=>{
  const s=c.defaultState();s.sources.demo.products[0].purchasePrice=null;const r=c.runStressTest(s,{});
  assert.deepStrictEqual([r.summary.computedCount,r.summary.skippedCount,r.summary.totalBaselineProfitCny,r.skipped[0].status,r.skipped[0].marketId],[3,1,655.83,"unavailable","us"]);
  assert.match(r.skipped[0].reason,/采购价/);assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/NaN|Infinity/)
});
t("ST14 缺市场汇率售价均有跳过原因",()=>{
  for(const [edit,reason] of [[s=>delete s.sources.demo.products[0].marketId,/市场/],[s=>s.markets[0].exchangeRate=0,/汇率/],[s=>s.sources.demo.products[0].price=null,/价格/]]){
    const s=promotionFixture();edit(s);const r=c.runStressTest(s,{fxPct:10});
    assert.deepStrictEqual([r.rows.length,r.summary.worstProduct,r.skipped[0].productId],[0,null,"A"]);assert.match(r.skipped[0].reason,reason)
  }
});
t("ST15 佣金恰达100%与越界隔离",()=>{
  const s=promotionFixture();s.markets[0].commissionRate=.2;
  const r=c.runStressTest(s,{commissionPct:400}),over=c.runStressTest(s,{commissionPct:401});
  assert.deepStrictEqual([r.rows[0].shockedProfitCny,r.rows[0].shockedMarginPct,r.rows[0].flag],[-50,-50,"loss_new"]);
  assert.strictEqual(over.rows.length,0);assert.match(over.skipped[0].reason,/佣金/);assertFiniteResult(over)
});
t("ST16 保本转亏损与亏损加深",()=>{
  const s=promotionFixture(),p=s.sources.demo.products[0];p.purchasePrice=90;s.sources.demo.products.push({...p,id:"B",purchasePrice:100});
  const r=c.runStressTest(s,{costPct:10});
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.baselineProfitCny,x.shockedProfitCny,x.flag]),[["B",-10,-20,"loss_deepen"],["A",0,-9,"loss_new"]]);
  assert.deepStrictEqual([r.summary.lossNewCount,r.summary.worsenedCount,r.summary.worstProduct.productId,r.summary.totalDeltaCny],[1,0,"B",-19])
});
t("ST17 全部改善不选最差商品",()=>{
  const r=c.runStressTest(promotionFixture(),{costPct:-10});assert.deepStrictEqual([r.rows[0].flag,r.summary.totalDeltaCny,r.summary.worstProduct],["improved",5,null])
});
t("ST18 按降幅市场及商品ID排序",()=>{
  const s=promotionFixture(),p=s.sources.demo.products[0];s.markets.push({...s.markets[0],id:"a"});
  s.sources.demo.products=[{...p,id:"Z"},p,{...p,id:"Y",marketId:"a"},{...p,id:"B",purchasePrice:60}];
  const r=c.runStressTest(s,{costPct:10});assert.deepStrictEqual(Array.from(r.rows,x=>x.productId),["B","Y","A","Z"]);
  assert.deepStrictEqual([r.summary.worsenedCount,r.summary.totalDeltaCny,r.summary.worstProduct.productId],[4,-21,"B"])
});
t("ST19 超大金额与百分数越界隔离",()=>{
  for(const edit of [s=>s.sources.demo.products[0].price=1e-305,s=>s.markets[0].exchangeRate=Number.MAX_VALUE,s=>s.markets[0].exchangeRate=1e-300]){
    const s=promotionFixture();edit(s);const r=c.runStressTest(s,{fxPct:500});
    assert.strictEqual(r.rows.length,0);assert.match(r.skipped[0].reason,/范围/);assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/NaN|Infinity/)
  }
});
t("ST20 冻结输入与重复计算",()=>v42Stable(c.runStressTest,promotionFixture(),{fxPct:2.25,costPct:1.5,logisticsPct:-10,commissionPct:10}));
t("ST21 CSV固定15列和公式防护",()=>{
  for(const name of ["=x","+y","-z","@a","\t=x"]){
    const s=promotionFixture();s.sources.demo.products[0].name=name;const csv=c.parseCsv(c.runStressTest(s,{costPct:10}).csv);
    assert.deepStrictEqual(Array.from(csv.rows,x=>x.length),[15,15]);
    assert.deepStrictEqual([csv.rows[1][3],csv.rows[1][10],csv.rows[1][12],csv.rows[1][13]],["'"+name,"-5","worsened","ok"])
  }
});
function v42Markdown(text,cols,count){
  assert(text.includes("x\\|\\[&lt;\\] y"));assert.doesNotMatch(text,/<|\ny/);
  const lines=text.split("\n").filter(x=>x.startsWith("|"));assert.strictEqual(lines.length,count);
  for(const line of lines)assert.strictEqual(line.split(/(?<!\\)\|/).length,cols+2)
}
t("ST22 Markdown转义与列宽固定",()=>{
  const s=promotionFixture();s.sources.demo.products[0].name="x|[<]\ny";v42Markdown(c.runStressTest(s,{}).markdown,15,3)
});
t("ST23 切换来源隔离同ID商品",()=>{
  const s=promotionFixture();s.sources.imported.products=[{...s.sources.demo.products[0],source:"imported",purchasePrice:30}];s.activeSource="imported";
  const r=c.runStressTest(s,{costPct:10});assert.deepStrictEqual([r.source,r.rows.length,r.summary.totalShockedProfitCny],["已导入",1,57])
});
function clearanceFor(stock,opts={},s=promotionFixture()){
  return c.planClearance(s,{stockByProduct:{A:stock},...opts})
}
function clearanceDemo(){
  const s=c.defaultState();
  s.sources.demo.snapshots=[20,21,22].map(d=>({productId:"SKU-DEMO-001",date:"2026-12-"+d,sales:300}));
  return s
}
t("CL01 未填与零库存均排除",()=>{
  for(const options of [{},{stockByProduct:{A:0}}]){
    const r=c.planClearance(promotionFixture(),options);
    assert.deepStrictEqual([r.rows.length,r.excluded[0].reason,r.summary.totalStockUnits,r.summary.totalRecommendedProfitCny],[0,"NO_STOCK",0,0])
  }
});
t("CL02 覆盖恰为目标天数",()=>{
  const r=clearanceFor(14);assert.deepStrictEqual([r.rows.length,r.excluded[0].reason,r.excluded[0].daysOfCover],[0,"NO_OVERSTOCK",14])
});
t("CL03 多一天超储且最低折扣达标",()=>{
  const r=clearanceFor(15),x=r.rows[0];
  assert.deepStrictEqual([r.targetDays,r.maxDiscountPct,r.elasticity,x.dailySales,x.daysOfCover,x.unitProfitCny,x.recommended.discountPct,x.recommended.daysToClear,x.recommended.totalProfitCny],[14,30,1.5,1,15,40,10,14,465])
});
t("CL04 零弹性所有档均超期",()=>{
  const r=clearanceFor(15,{elasticity:0}),x=r.rows[0];
  assert.deepStrictEqual(Array.from(x.scenarios,a=>a.daysToClear),[15,15,15,15]);
  assert.deepStrictEqual([x.recommended,x.reason,x.reasonCode,r.summary.noFeasibleCount],[null,"NO_FEASIBLE_DISCOUNT","NO_CLEAR_WITHIN_TARGET",1])
});
t("CL05 多档可行选最小折扣",()=>{
  const x=clearanceFor(18).rows[0];assert.deepStrictEqual(Array.from(x.scenarios,a=>[a.discountPct,a.daysToClear,a.feasible]),[[0,18,false],[10,16,false],[20,14,true],[30,13,true]]);
  assert.deepStrictEqual([x.recommended.discountPct,x.recommended.unitProfitCny,x.recommended.totalProfitCny,x.baselineScenario.totalProfitCny],[20,22,396,720])
});
t("CL06 美国演示商品整批换汇后取分",()=>{
  const r=c.planClearance(clearanceDemo(),{stockByProduct:{"SKU-DEMO-001":200}}),x=r.rows[0];
  assert.deepStrictEqual(Array.from(x.scenarios,a=>[a.discountPct,a.promoPrice,a.unitProfitCny,a.daysToClear,a.totalProfitCny]),[
    [0,89,501.42,20,100284.89],[10,80.1,443.8,18,88759.71],[20,71.2,386.17,16,77234.53],[30,62.3,328.55,14,65709.35]]);
  assert.deepStrictEqual([x.recommended.discountPct,r.summary.totalStockUnits,r.summary.totalBaselineProfitCny,r.summary.totalRecommendedProfitCny],[30,200,100284.89,65709.35])
});
t("CL07 清完但亏损不推荐",()=>{
  const s=promotionFixture();s.sources.demo.products[0].purchasePrice=82;
  const x=clearanceFor(15,{},s).rows[0],a=x.scenarios[1];
  assert.deepStrictEqual([a.clearsWithinTarget,a.unitProfitCny,a.profitable,a.feasible,x.recommended,x.reason,x.reasonCode],[true,-1,false,false,null,"NO_FEASIBLE_DISCOUNT","NO_PROFITABLE_SCENARIO"])
});
t("CL08 达标保本也不算盈利",()=>{
  const s=promotionFixture();s.sources.demo.products[0].purchasePrice=81;
  const x=clearanceFor(15,{maxDiscountPct:10},s).rows[0];assert.deepStrictEqual([x.scenarios[1].unitProfitCny,x.scenarios[1].profitable,x.recommended],[0,false,null])
});
t("CL09 清不完优先于亏损原因",()=>{
  const s=promotionFixture();s.sources.demo.products[0].purchasePrice=100;
  const x=clearanceFor(100,{},s).rows[0];assert.deepStrictEqual([x.reasonCode,x.scenarios[3].daysToClear,x.scenarios[3].profitable],["NO_CLEAR_WITHIN_TARGET",69,false])
});
t("CL10 零分折后价保留无效档",()=>{
  const s=promotionFixture();Object.assign(s.sources.demo.products[0],{price:.01,purchasePrice:0});
  const x=clearanceFor(30,{maxDiscountPct:90},s).rows[0],a=x.scenarios[3];
  assert.deepStrictEqual([a.promoPrice,a.priceValid,a.unitProfitCny,a.totalProfitCny,a.clearsWithinTarget,a.feasible,x.recommended],[0,false,null,null,true,false,null]);
  assert.match(a.reason,/售价 P 必须大于 0/)
});
t("CL11 折后半分进位与促销一致",()=>{
  const s=promotionFixture();Object.assign(s.sources.demo.products[0],{price:10.05,purchasePrice:0});
  const a=clearanceFor(15,{},s).rows[0].scenarios[1];
  assert.deepStrictEqual([a.promoPrice,a.unitProfitCny,a.totalProfitCny],[9.05,8.15,122.18]);
  assert.strictEqual(a.promoPrice,c.simulatePromotion(s,"t","A",{discountPct:10,durationDays:14}).promoPrice)
});
t("CL12 折扣上限去重裁剪与升序",()=>{
  for(const [maxDiscountPct,expected] of [[1,[0,1]],[10,[0,10]],[15,[0,10,15]],[20,[0,10,20]],[90,[0,10,20,90]]])
    assert.deepStrictEqual(Array.from(clearanceFor(15,{maxDiscountPct}).rows[0].scenarios,x=>x.discountPct),expected)
});
t("CL13 覆盖天数先判定再显示两位",()=>{
  const s=restockFixture([9000,9000,9000]),r=clearanceFor(4201,{},s),x=r.rows[0];
  assert.deepStrictEqual([r.summary.overstockCount,x.dailySales,x.daysOfCover,x.baselineScenario.daysToClear],[1,300,14,15])
});
t("CL14 分数日销与清仓整日边界",()=>{
  const x=clearanceFor(5,{targetDays:10,elasticity:5},restockFixture([10,10,10])).rows[0];
  assert.deepStrictEqual([x.dailySales,x.daysOfCover,x.recommended.discountPct,x.recommended.daysToClear],[1/3,15,10,10]);
  assert.strictEqual(clearanceFor(14,{},restockFixture([29,29,29])).rows[0].daysOfCover,14.48)
});
t("CL15 缺样本和非正预测不借商品销量",()=>{
  for(const sales of [[],[30,30],[0,0,0],[60,30,0]]){
    const r=clearanceFor(50,{},restockFixture(sales));assert.deepStrictEqual([r.rows.length,r.excluded[0].reason],[0,"SALES_INSUFFICIENT"])
  }
});
t("CL16 预测窗口截止与最少样本",()=>{
  for(const opt of [{days:2},{minSamples:4},{endDate:"2026-12-21"}])assert.strictEqual(clearanceFor(18,opt).excluded[0].reason,"SALES_INSUFFICIENT");
  const r=clearanceFor(18,{days:3,minSamples:3,endDate:"2026-12-22"},restockFixture([12,18,24]));
  assert.deepStrictEqual([r.endDate,r.rows[0].dailySales,r.rows[0].recommended.discountPct],["2026-12-22",1,20])
});
t("CL17 成本售价或汇率缺失",()=>{
  for(const edit of [s=>s.sources.demo.products[0].purchasePrice=null,s=>s.sources.demo.products[0].price=null,s=>s.markets[0].exchangeRate=null]){
    const s=promotionFixture();edit(s);const r=clearanceFor(15,{},s);
    assert.deepStrictEqual([r.rows.length,r.excluded[0].reason],[0,"MISSING_COST_OR_PRICE"]);assertFiniteResult(r)
  }
});
t("CL18 超储排序与推荐汇总范围",()=>{
  const s=promotionFixture(),b=s.sources.demo;b.products=["Z","B","A"].map(id=>({...b.products[0],id}));
  b.snapshots=b.products.flatMap(p=>b.snapshots.map(x=>({...x,productId:p.id})));
  const r=c.planClearance(s,{stockByProduct:{A:15,B:22,Z:15}}),x=r.summary;
  assert.deepStrictEqual(Array.from(r.rows,p=>p.productId),["B","A","Z"]);
  assert.deepStrictEqual([x.overstockCount,x.recommendedCount,x.noFeasibleCount,x.totalStockUnits,x.totalRecommendedProfitCny,x.totalBaselineProfitCny],[3,2,1,52,930,2080])
});
t("CL19 天数上下界与拒绝非法天数",()=>{
  for(const targetDays of [0,181,1.5,"14",null])v42Reject(clearanceFor(20,{targetDays}),/targetDays/);
  for(const targetDays of [1,180])assert.strictEqual(clearanceFor(181,{targetDays}).summary.overstockCount,1)
});
t("CL20 拒绝非法折扣上限",()=>{
  for(const maxDiscountPct of [0,91,2.5,"30",null,Infinity])v42Reject(clearanceFor(15,{maxDiscountPct}),/maxDiscountPct/)
});
t("CL21 弹性上界与非法类型",()=>{
  for(const elasticity of [-.01,10.01,true,"1",NaN,Infinity,null])v42Reject(clearanceFor(15,{elasticity}),/elasticity/);
  assert.strictEqual(clearanceFor(28,{elasticity:10}).rows[0].recommended.daysToClear,14)
});
t("CL22 拒绝非安全整数库存",()=>{
  for(const n of [-1,1.5,"15",true,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])v42Reject(clearanceFor(n),/库存必须是非负安全整数/)
});
t("CL23 拒绝非法库存映射与未知商品",()=>{
  for(const stockByProduct of [null,[],false,1])v42Reject(c.planClearance(promotionFixture(),{stockByProduct}),/stockByProduct/);
  v42Reject(c.planClearance(promotionFixture(),{stockByProduct:{B:0}}),/不存在的商品 B/)
});
t("CL24 拒绝非法预测参数与额外键",()=>{
  for(const [o,why] of [[{days:0},/days/],[{minSamples:2},/minSamples/],[{endDate:"2026-02-29"},/endDate/],[{productId:"A"},/不支持/],[null,/对象/],[[],/对象/]])
    v42Reject(c.planClearance(promotionFixture(),o),why)
});
t("CL25 极大库存金额或天数越界",()=>{
  for(const s of [promotionFixture(),restockFixture([1,1,1])]){
    const r=clearanceFor(Number.MAX_SAFE_INTEGER,{},s);
    assert.deepStrictEqual([r.ok,r.rows.length,r.excluded[0].reason],[true,0,"CALCULATION_RANGE"]);
    assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/NaN|Infinity/)
  }
});
t("CL26 冻结库存选项与确定性",()=>v42Stable(c.planClearance,promotionFixture(),{stockByProduct:{A:18},targetDays:14,maxDiscountPct:30,elasticity:1.5}));
t("CL27 CSV每档17列推荐标记与防注入",()=>{
  for(const name of ["=x","+y","-z","@a"]){
    const s=promotionFixture();s.sources.demo.products[0].name=name;const rows=c.parseCsv(clearanceFor(18,{},s).csv).rows;
    assert.deepStrictEqual(Array.from(rows,x=>x.length),[17,17,17,17,17]);
    assert.deepStrictEqual(Array.from(rows.slice(1),x=>[x[3],x[7],x[15]]),[["'"+name,"0","否"],["'"+name,"10","否"],["'"+name,"20","是"],["'"+name,"30","否"]])
  }
});
t("CL28 Markdown情景及排除文本转义",()=>{
  const s=promotionFixture();s.sources.demo.products[0].name="x|[<]\ny";
  s.sources.demo.products.push({...s.sources.demo.products[0],id:"B",name:"<排除>"});
  const r=clearanceFor(15,{},s);v42Markdown(r.markdown,17,6);assert.match(r.markdown,/&lt;排除&gt;/)
});
function setPlanStock(el,value,fromRestock=false){
  const event={target:{dataset:{stockIndex:"0"},value:String(value)}};
  if(fromRestock)el("#restockStockEditor").onchange(event);else el("#clearanceStockEditor").oninput(event)
}
function v42Empty(el,prefix){
  for(const key of ["Csv","CsvCopy","MarkdownCopy"])assert.strictEqual(el("#"+prefix+key).disabled,true);
  for(const key of ["CsvText","Markdown"])assert.strictEqual(el("#"+prefix+key).value,"");
  el("#"+prefix+"Csv").onclick()
}
t("V42-UI01 导航大屏与窄屏滚动容器",()=>{
  const {element:el}=reviewPage(promotionFixture());setPlanStock(el,18);
  for(const id of ["stress","clearance"]){
    assert(el("#nav").innerHTML.includes('data-view="'+id+'"'));assert(el("#view-overview").innerHTML.includes('data-go="'+id+'"'));
    assert.match(el("#"+id+"Table").innerHTML,/<div class="tablewrap">/);assert.strictEqual(el("#"+id+"Source").textContent,"演示数据")
  }
  const ids=Array.from(el(".wrap").innerHTML.matchAll(/id="((?:stress|clearance)[^"]*)"/g),x=>x[1]);
  assert.deepStrictEqual([ids.length,new Set(ids).size],[32,32]);assert.match(html,/\.tablewrap\{overflow:auto/)
});
t("V42-UI02 商品名和库存属性转义",()=>{
  const s=promotionFixture();s.sources.demo.products[0].name='<img src=x> "引号" &';
  const {element:el}=reviewPage(s);setPlanStock(el,18,true);
  for(const id of ["#stressTable","#clearanceTable","#clearanceStockEditor"]){
    assert.match(el(id).innerHTML,/&lt;img src=x&gt; &quot;引号&quot; &amp;/);assert.doesNotMatch(el(id).innerHTML,/<img/)
  }
});
t("V42-UI03 运行压力测试与亏损高亮",()=>{
  const {element:el}=reviewPage(promotionFixture());el("#stressCostPct").value="100";el("#stressRun").onclick();
  assert.match(el("#stressTable").innerHTML,/class="loss_new"><td>新增亏损/);assert.match(el("#stressCards").innerHTML,/>-50</);
  assert.strictEqual(c.parseCsv(el("#stressCsvText").value).rows[1][9],"-10")
});
t("V42-UI04 共享库存与推荐档实时更新",()=>{
  const {element:el}=reviewPage(promotionFixture());setPlanStock(el,18,true);
  assert.match(el("#clearanceStockEditor").innerHTML,/value="18"/);assert.match(el("#clearanceTable").innerHTML,/推荐降价 20%/);
  setPlanStock(el,15);assert.match(el("#restockStockEditor").innerHTML,/value="15"/);assert.match(el("#clearanceTable").innerHTML,/推荐降价 10%/);
  el("#clearanceElasticity").value="0";el("#clearanceRun").onclick();assert.match(el("#clearanceTable").innerHTML,/最高折扣仍超期/)
});
t("V42-UI05 空商品不输出历史报告",()=>{
  const s=promotionFixture();s.sources.demo.products=[];s.sources.demo.snapshots=[];const {element:el,downloads}=reviewPage(s);
  for(const id of ["stress","clearance"]){v42Empty(el,id);assert.match(el("#"+id+"Notice").textContent,/暂无商品/);assert.strictEqual(el("#"+id+"Cards").innerHTML,"")}
  assert.strictEqual(downloads.length,0)
});
t("V42-UI06 压力参数报错清空并恢复",()=>{
  const {element:el,downloads}=reviewPage(promotionFixture());const field=el("#stressFxPct");field.value="501";field.oninput();
  v42Empty(el,"stress");assert.match(el("#stressNotice").textContent,/fxPct/);assert.strictEqual(el("#stressCards").innerHTML,"");assert.strictEqual(downloads.length,0);
  field.value="10";field.oninput();assert.strictEqual(el("#stressCsv").disabled,false);assert.match(el("#stressTable").innerHTML,/净利下降/)
});
t("V42-UI07 清仓非法目标和非法库存禁用导出",()=>{
  const {element:el,downloads}=reviewPage(promotionFixture());setPlanStock(el,15);const input=el("#clearanceTargetDays");input.value="0";input.oninput();
  v42Empty(el,"clearance");assert.match(el("#clearanceNotice").textContent,/targetDays/);assert.doesNotMatch(el("#clearanceTable").innerHTML,/推荐降价/);
  input.value="14";input.oninput();setPlanStock(el,"-1");v42Empty(el,"clearance");assert.match(el("#clearanceNotice").textContent,/非负安全整数/);assert.strictEqual(downloads.length,0)
});
t("V42-UI08 两种复制和下载一致且不写存储",()=>{
  const copied=[],{element:el,downloads,storage}=reviewPage(promotionFixture(),undefined,undefined,{navigator:{clipboard:{writeText(t){copied.push(t)}}}});
  const writes=storage.writes.length;setPlanStock(el,18);
  for(const id of ["stress","clearance"]){
    el("#"+id+"Csv").onclick();el("#"+id+"CsvCopy").onclick();el("#"+id+"MarkdownCopy").onclick();
    const csv=el("#"+id+"CsvText").value,md=el("#"+id+"Markdown").value;
    assert.match(csv,/普通商品/);assert.match(md,/普通商品/);assert.deepStrictEqual(copied.splice(0),[csv,md]);
    assert.deepStrictEqual(downloads.pop(),{name:"crossborder-"+id+".csv",text:csv})
  }
  assert.strictEqual(storage.writes.length,writes)
});
t("V42-UI09 来源切换清库存及两个报告",()=>{
  const {element:el,downloads}=reviewPage(promotionFixture());setPlanStock(el,18);assert.match(el("#clearanceMarkdown").value,/普通商品/);
  el("#sourceSelect").value="imported";el("#sourceSelect").onchange();
  for(const id of ["stress","clearance"]){v42Empty(el,id);assert.doesNotMatch(el("#"+id+"Table").innerHTML,/普通商品/);assert.strictEqual(el("#"+id+"Source").textContent,"已导入")}
  el("#sourceSelect").value="demo";el("#sourceSelect").onchange();v42Empty(el,"clearance");
  assert.doesNotMatch(el("#clearanceStockEditor").innerHTML,/value="18"/);assert.strictEqual(downloads.length,0)
});
t("V42-UI10 删除最后商品清两面板",()=>{
  const {element:el,downloads}=reviewPage(promotionFixture(),undefined,undefined,{confirm:()=>true});setPlanStock(el,18);
  el("#productBody").onclick({target:{closest:()=>({dataset:{action:"delete-product",id:"A"}})}});
  for(const id of ["stress","clearance"]){v42Empty(el,id);assert.match(el("#"+id+"Table").innerHTML,/暂无/)}
  assert.strictEqual(downloads.length,0)
});
t("V42-UI11 无样本与缺成本分面板提示",()=>{
  const s=promotionFixture();s.sources.demo.snapshots=[];s.sources.demo.products[0].purchasePrice=null;
  const {element:el}=reviewPage(s);setPlanStock(el,18);
  assert.match(el("#stressTable").innerHTML,/已跳过.*缺采购价/);assert.match(el("#clearanceTable").innerHTML,/至少 3 个有效日期/);v42Empty(el,"clearance")
});
t("V42-UI12 压力复制迟到成功不覆盖提示",()=>{
  assert.deepStrictEqual(v41LateProbe("stress","success"),{selects:0,open:false,toast:"current hint",full:true})
});
t("V42-UI13 压力跨格式仅最新复制可回退",()=>{
  assert.deepStrictEqual(v41LateProbe("stress","cross-format"),{stale:0,selects:1,open:true,full:true})
});
function clearanceLateProbe(change){
  const run=async function(s,change){
    let fail,selects=0;
    const {element:el}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(){return new Promise((_,reject)=>fail=reject)}}}});
    setPlanStock(el,18);const area=el("#clearanceMarkdown"),before=area.value;
    area.focus=()=>{};area.select=()=>selects++;el("#clearanceMarkdownPreview").open=false;
    const pending=el("#clearanceMarkdownCopy").onclick();
    if(change==="stock"){setPlanStock(el,15,true);setPlanStock(el,18,true)}
    else{const input=el("#clearanceTargetDays");input.value="0";input.oninput();input.value="14";input.oninput()}
    el("#toast").textContent="新结果";fail(new Error("复制被拒绝"));await pending;
    return [selects,el("#clearanceMarkdownPreview").open,el("#toast").textContent,before.includes("普通商品")&&area.value===before]
  };
  const boot='const fs=require("fs"),vm=require("vm"),assert=require("assert"),html=fs.readFileSync("dist/index.html","utf8"),script=html.split("<script>")[1].split("</script>")[0],key='+JSON.stringify(key)+';';
  const code=[boot,storageFor.toString(),reviewPage.toString(),setPlanStock.toString(),
    '('+run.toString()+')('+JSON.stringify(promotionFixture())+','+JSON.stringify(change)+').then(x=>console.log(JSON.stringify(x)))'].join("\n");
  return JSON.parse(require("child_process").execFileSync(process.execPath,["-"],{encoding:"utf8",input:code,timeout:15000}))
}
t("V42-UI14 清仓库存改回拒绝迟到回退",()=>assert.deepStrictEqual(clearanceLateProbe("stock"),[0,false,"新结果",true]));
t("V42-UI15 清仓参数改回拒绝迟到回退",()=>assert.deepStrictEqual(clearanceLateProbe("target"),[0,false,"新结果",true]));
t("ST24 佣金精确值略超100%也须跳过",()=>{
  const s=promotionFixture();s.markets[0].commissionRate=.33333333333333337;
  const r=c.runStressTest(s,{commissionPct:200});
  assert.deepStrictEqual([r.rows.length,r.summary.skippedCount],[0,1]);assert.match(r.skipped[0].reason,/佣金/)
});
t("ST25 省略选项使用默认值而显式非对象报错",()=>{
  assert.strictEqual(c.runStressTest(promotionFixture()).summary.totalBaselineProfitCny,40);
  v42Reject(c.runStressTest(promotionFixture(),undefined),/压力测试选项必须是对象/)
});
t("CL29 显式未定义的清仓选项拒绝",()=>{
  const s=promotionFixture();
  assert.strictEqual(c.planClearance(s).excluded[0].reason,"NO_STOCK");
  v42Reject(c.planClearance(s,undefined),/清仓选项必须是对象/);
  for(const field of ["targetDays","maxDiscountPct","elasticity","stockByProduct"]){
    v42Reject(c.planClearance(s,{[field]:undefined}),new RegExp(field))
  }
});
t("CL30 只读取自有参数与自有库存",()=>{
  const s=promotionFixture(),inherited=Object.create({stockByProduct:{A:18},targetDays:2,maxDiscountPct:1,elasticity:0});
  const r=c.planClearance(s,inherited);
  assert.deepStrictEqual([r.targetDays,r.maxDiscountPct,r.elasticity,r.rows.length,r.excluded[0].reason],[14,30,1.5,0,"NO_STOCK"]);
  inherited.stockByProduct=Object.assign(Object.create({B:99}),{A:18});
  const next=c.planClearance(s,inherited);
  assert.deepStrictEqual([next.rows[0].stock,next.rows[0].recommended.discountPct],[18,20])
});

// v4.3 演示商品的固定值按当地金额与十进制汇率独立核算，日净利只在整日结算时取分。
function salesFixture(product={},market={}){
  const s=promotionFixture();
  Object.assign(s.sources.demo.products[0],product);Object.assign(s.markets[0],market);
  return s
}
function usPrice(elasticity,priceStepPct){
  const r=c.optimizePrice(c.defaultState(),{marketId:"us",elasticity,priceStepPct});
  assert.strictEqual(r.rows.length,1);
  const x=r.rows[0];
  return [x.productId,x.optimalK,x.optimalPrice,x.optimalUnits,x.optimalDailyProfitCny,x.upliftCny,x.upliftPct,x.priceDeltaPct,x.direction]
}
t("PO01 零涨跌逐行对照四市场",()=>{
  const r=c.optimizePrice(c.defaultState(),{maxUpliftPct:0,maxDiscountPct:0});
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.baselinePrice,x.optimalPrice,x.baselineDailyProfitCny,x.optimalDailyProfitCny,x.optimalK,x.upliftCny]),[
    ["au",69,69,24616.67,24616.67,0,0],["ca",49,49,16255.26,16255.26,0,0],
    ["gb",39,39,24711.01,24711.01,0,0],["us",89,89,50142.45,50142.45,0,0]])
});
t("PO02 零提升汇总与空最佳商品",()=>{
  const s=c.optimizePrice(c.defaultState(),{maxUpliftPct:0,maxDiscountPct:0}).summary;
  assert.deepStrictEqual([s.productCount,s.computedCount,s.unavailableCount,s.totalBaselineDailyProfitCny,s.totalOptimalDailyProfitCny,s.totalUpliftCny,s.improvedCount,s.maxUpliftProduct],
    [4,4,0,115725.39,115725.39,0,0,null])
});
t("PO03 美国零弹性保留基线",()=>assert.deepStrictEqual(usPrice(0,1),["SKU-DEMO-001",0,89,100,50142.45,0,0,0,"keep"]));
t("PO04 美国弹性一与五点步长",()=>assert.deepStrictEqual(usPrice(1,5),["SKU-DEMO-001",10,133.5,66.67,52636.93,2494.48,4.97,50,"raise"]));
t("PO05 美国弹性二与小数步长",()=>assert.deepStrictEqual(usPrice(2,2.5),["SKU-DEMO-001",-12,62.3,204.08,67050.36,16907.91,33.72,-30,"lower"]));
t("PO06 美国降幅不足整档不越界",()=>assert.deepStrictEqual(usPrice(2,7),["SKU-DEMO-001",-4,64.08,192.9,65600.3,15457.85,30.83,-28,"lower"]));
t("PO07 高弹性内部最优降价",()=>{
  // 80、85、90 三档日净利分别为 4296.88、4315.08、4252.40。
  const x=c.optimizePrice(salesFixture(),{elasticity:3,priceStepPct:5}).rows[0];
  assert.deepStrictEqual([x.optimalPrice,x.optimalK,x.optimalUnits,x.optimalDailyProfitCny,x.upliftCny,x.direction],[85,-3,162.83,4315.08,315.08,"lower"])
});
t("PO08 日净利同分优先较近价格",()=>{
  // 售价 190 仍为 99.99，200 与 300 均取分至 100。
  const x=c.optimizePrice(salesFixture({purchasePrice:.01},{commissionRate:0}),{elasticity:1,priceStepPct:10,maxUpliftPct:200,baseDailyUnits:1}).rows[0];
  assert.deepStrictEqual([x.optimalK,x.optimalPrice,x.upliftCny],[10,200,.01])
});
t("PO09 同一分币保留最小绝对档位",()=>{
  const x=c.optimizePrice(salesFixture({price:.1,purchasePrice:.07},{commissionRate:0}),{elasticity:1}).rows[0];
  assert.deepStrictEqual([x.optimalK,x.optimalPrice,x.optimalDailyProfitCny,x.priceDeltaPct],[45,.15,5.33,50])
});
t("PO10 十进制除法不丢最后一档",()=>{
  const x=c.optimizePrice(salesFixture(),{elasticity:1,priceStepPct:.58,maxUpliftPct:2.9}).rows[0];
  assert.deepStrictEqual([x.optimalK,x.optimalPrice,x.optimalDailyProfitCny],[5,102.9,4140.91])
});
t("PO11 全档同利保持原价",()=>{
  const x=c.optimizePrice(salesFixture({purchasePrice:0}),{elasticity:1}).rows[0];
  assert.deepStrictEqual([x.optimalK,x.optimalPrice,x.optimalDailyProfitCny,x.upliftCny,x.direction],[0,100,9000,0,"keep"])
});
t("PO12 基线零利润提升率为空",()=>{
  const x=c.optimizePrice(salesFixture({purchasePrice:90}),{elasticity:1}).rows[0];
  assert.deepStrictEqual([x.baselineDailyProfitCny,x.upliftCny,x.upliftPct],[0,3000,null])
});
t("PO13 正向提升汇总与最大商品",()=>{
  const r=c.optimizePrice(salesFixture(),{elasticity:1}),s=r.summary;
  assert.deepStrictEqual([s.totalBaselineDailyProfitCny,s.totalOptimalDailyProfitCny,s.totalUpliftCny,s.improvedCount,s.maxUpliftProduct.productId],[4000,5666.67,1666.67,1,"A"])
});
t("PO14 步长上下界拒绝",()=>{
  for(const priceStepPct of [.4,10.1])v42Reject(c.optimizePrice(salesFixture(),{priceStepPct}),/priceStepPct/)
});
t("PO15 涨跌幅边界拒绝",()=>{
  for(const [field,value] of [["maxUpliftPct",201],["maxUpliftPct",-1],["maxDiscountPct",51],["maxDiscountPct",-1]])
    v42Reject(c.optimizePrice(salesFixture(),{[field]:value}),new RegExp(field))
});
t("PO16 弹性范围拒绝",()=>{
  for(const elasticity of [-.1,10.1])v42Reject(c.optimizePrice(salesFixture(),{elasticity}),/elasticity/)
});
t("PO17 基线销量正数及上限",()=>{
  for(const baseDailyUnits of [0,-1,1000001])v42Reject(c.optimizePrice(salesFixture(),{baseDailyUnits}),/baseDailyUnits/)
});
t("PO18 非数字与显式空字段拒绝",()=>{
  for(const field of ["priceStepPct","maxUpliftPct","maxDiscountPct","elasticity","baseDailyUnits"])
    for(const value of ["1",false,NaN,Infinity,-Infinity,null,undefined])v42Reject(c.optimizePrice(salesFixture(),{[field]:value}),new RegExp(field))
});
t("PO19 选项类型与额外键拒绝",()=>{
  for(const o of [undefined,null,[],true,"us",new Date(0)])v42Reject(c.optimizePrice(salesFixture(),o),/对象/);
  for(const o of [{extra:1},{[Symbol("x")]:1}])v42Reject(c.optimizePrice(salesFixture(),o),/不支持/)
});
t("PO20 未知市场和无效市场类型",()=>{
  for(const marketId of ["","gone",true,1,null,undefined])v42Reject(c.optimizePrice(salesFixture(),{marketId}),/marketId/)
});
t("PO21 合法空市场与当前来源隔离",()=>{
  const s=c.defaultState();assert.strictEqual(c.optimizePrice(s,{marketId:"jp"}).summary.productCount,0);
  s.activeSource="imported";const r=c.optimizePrice(s);
  assert.deepStrictEqual([r.source,r.rows.length,r.summary.totalUpliftCny],["已导入",0,0])
});
t("PO22 允许上限与最小步长",()=>{
  const x=c.optimizePrice(salesFixture(),{priceStepPct:.5,maxUpliftPct:200,maxDiscountPct:50,elasticity:1,baseDailyUnits:1e6}).rows[0];
  assert.deepStrictEqual([x.optimalK,x.optimalPrice,x.optimalDailyProfitCny],[400,300,73333333.33])
});
t("PO23 缺成本保留标识并清空数值",()=>{
  const r=c.optimizePrice(salesFixture({purchasePrice:null})),x=r.rows[0];
  assert.deepStrictEqual([x.productId,x.status,x.direction,r.summary.computedCount,r.summary.unavailableCount],["A","unavailable",null,0,1]);
  assert.match(x.reason,/采购价/);
  for(const k of ["baselinePrice","baselineDailyProfitCny","baselineUnits","optimalPrice","optimalK","optimalUnits","optimalDailyProfitCny","upliftCny","upliftPct","priceDeltaPct"])assert.strictEqual(x[k],null);
  assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/NaN|Infinity/)
});
t("PO24 缺价格缺汇率或基线低于半分",()=>{
  for(const [s,why] of [[salesFixture({price:null}),/价格/],[salesFixture({},{exchangeRate:0}),/汇率/],[salesFixture({price:.004}),/售价/]]){
    const x=c.optimizePrice(s,{maxUpliftPct:200}).rows[0];assert.strictEqual(x.status,"unavailable");assert.match(x.reason,why)
  }
});
t("PO25 价格上限跳过无效涨价档",()=>{
  const x=c.optimizePrice(salesFixture({price:1e12,purchasePrice:1e10}),{elasticity:1,baseDailyUnits:1}).rows[0];
  assert.deepStrictEqual([x.status,x.optimalK,x.optimalPrice,x.upliftCny],["ok",0,1e12,0])
});
t("PO26 超大日利润不可用且无溢出",()=>{
  const r=c.optimizePrice(salesFixture({price:1e12}),{baseDailyUnits:1e6});
  assert.strictEqual(r.rows[0].status,"unavailable");assert.match(r.rows[0].reason,/范围/);assertFiniteResult(r)
});
t("PO27 排序优先提升再市场商品缺项末尾",()=>{
  const s=salesFixture(),p=s.sources.demo.products[0];s.markets.push({...s.markets[0],id:"a"});
  s.sources.demo.products=[{...p,id:"Z",purchasePrice:null},{...p,id:"Y"},p,{...p,id:"X",marketId:"a"},{...p,id:"B",purchasePrice:80}];
  const r=c.optimizePrice(s,{elasticity:1});
  assert.deepStrictEqual(Array.from(r.rows,x=>x.productId),["B","X","A","Y","Z"]);assert.strictEqual(r.summary.maxUpliftProduct.productId,"B")
});
t("PO28 冻结输入深比较及确定性",()=>v42Stable(c.optimizePrice,salesFixture(),{marketId:"t",elasticity:1.25,baseDailyUnits:10.5}));
t("PO29 定价 CSV 公式防护与列数",()=>{
  const r=c.optimizePrice(salesFixture({name:'=1,"x"'})),csv=c.priceOptCsv(r);
  assert.strictEqual(csv,r.csv);assert.match(csv,/"'=1,""x"""/);assert.strictEqual(csv.split("\r\n")[0].split(",").length,17)
});
t("PO30 定价 Markdown 转义与列数",()=>{
  const r=c.optimizePrice(salesFixture({name:"x|[<]\ny"}));assert.strictEqual(c.priceOptMarkdown(r),r.markdown);v42Markdown(r.markdown,17,3)
});

function breakRow(options={},product={},market={}){
  return c.analyzeBreakEven(salesFixture(product,market),options).rows[0]
}
t("BE01 零固定成本与默认促销",()=>{
  const x=breakRow();
  assert.deepStrictEqual([x.unitProfitCny,x.fixedCostCny,x.breakEvenUnits,x.targetUnits,x.breakEvenRevenueCny,x.targetRevenueCny,x.promoPrice,x.promoUnitProfitCny,x.promoBreakEvenUnits,x.promoTargetUnits],[40,0,0,0,0,0,90,31,0,0])
});
t("BE02 整除时不多算一件",()=>{
  const x=breakRow({fixedCostByMarket:{t:120},targetProfitCny:80});
  assert.deepStrictEqual([x.breakEvenUnits,x.targetUnits,x.breakEvenRevenueCny,x.targetRevenueCny],[3,5,300,500])
});
t("BE03 超过整除边界一分向上取整",()=>{
  const x=breakRow({fixedCostByMarket:{t:120.01},targetProfitCny:80});
  assert.deepStrictEqual([x.breakEvenUnits,x.targetUnits,x.breakEvenRevenueCny,x.targetRevenueCny],[4,6,400,600])
});
t("BE04 固定成本与目标先精确相加",()=>{
  const x=breakRow({fixedCostByMarket:{t:.1},targetProfitCny:.2},{price:1,purchasePrice:.6});
  assert.deepStrictEqual([x.unitProfitCny,x.breakEvenUnits,x.targetUnits],[.3,1,1])
});
t("BE05 正利润目标与促销销量",()=>{
  const x=breakRow({fixedCostByMarket:{t:124},targetProfitCny:1});
  assert.deepStrictEqual([x.breakEvenUnits,x.targetUnits,x.promoPrice,x.promoUnitProfitCny,x.promoStatus,x.promoBreakEvenUnits,x.promoTargetUnits],[4,4,90,31,"ok",4,5])
});
t("BE06 基线亏损单列且保留促销亏损",()=>{
  const x=breakRow({fixedCostByMarket:{t:100},targetProfitCny:25},{purchasePrice:100});
  assert.deepStrictEqual([x.status,x.reason,x.unitProfitCny,x.breakEvenUnits,x.targetUnits,x.breakEvenRevenueCny,x.targetRevenueCny],
    ["unprofitable","UNPROFITABLE_UNIT",-10,null,null,null,null]);
  assert.deepStrictEqual([x.promoStatus,x.promoUnitProfitCny,x.promoBreakEvenUnits,x.promoTargetUnits],["unprofitable",-19,null,null])
});
t("BE07 原价恰好保本促销取分后仍可盈利",()=>{
  const x=breakRow({fixedCostByMarket:{t:.01},targetProfitCny:.02,promoDiscountPct:0},{price:1.005,purchasePrice:1.005},{commissionRate:0});
  assert.deepStrictEqual([x.unitProfitCny,x.status,x.reason,x.breakEvenUnits,x.targetUnits],[0,"unprofitable","UNPROFITABLE_UNIT",null,null]);
  assert.deepStrictEqual([x.promoPrice,x.promoUnitProfitCny,x.promoStatus,x.promoBreakEvenUnits,x.promoTargetUnits],[1.01,.01,"ok",2,6])
});
t("BE08 原价盈利而促销净利为零",()=>{
  const x=breakRow({fixedCostByMarket:{t:9}},{purchasePrice:81});
  assert.deepStrictEqual([x.status,x.breakEvenUnits,x.promoStatus,x.promoUnitProfitCny,x.promoBreakEvenUnits,x.promoTargetUnits],["ok",1,"unprofitable",0,null,null])
});
t("BE09 促销售价不足半分不影响原价",()=>{
  const x=breakRow({fixedCostByMarket:{t:.012},promoDiscountPct:50},{price:.006,purchasePrice:0},{commissionRate:0});
  assert.deepStrictEqual([x.status,x.breakEvenUnits,x.promoPrice,x.promoStatus,x.promoUnitProfitCny,x.promoBreakEvenUnits,x.promoTargetUnits],["ok",2,null,"unavailable",null,null,null])
});
t("BE10 美国演示商品收入整批换汇",()=>{
  const x=c.analyzeBreakEven(c.defaultState(),{fixedCostByMarket:{us:1200},targetProfitCny:1000}).rows[0];
  assert.deepStrictEqual([x.productId,x.unitProfitCny,x.breakEvenUnits,x.targetUnits,x.breakEvenRevenueCny,x.targetRevenueCny],["SKU-DEMO-001",501.42,3,5,1920.86,3201.44]);
  assert.deepStrictEqual([x.promoPrice,x.promoUnitProfitCny,x.promoBreakEvenUnits,x.promoTargetUnits],[80.1,443.8,3,5])
});
t("BE11 显示分币不参与销量反推",()=>{
  // 美国商品三件精确净利约 1504.27338，显示单价乘三只得 1504.26。
  const x=c.analyzeBreakEven(c.defaultState(),{fixedCostByMarket:{us:1504.27},targetProfitCny:.01}).rows[0];
  assert.deepStrictEqual([x.breakEvenUnits,x.targetUnits],[3,4])
});
t("BE12 反向汇率换算净利与收入",()=>{
  const x=breakRow({fixedCostByMarket:{t:260},targetProfitCny:1},{},{exchangeRate:2,exchangeDirection:"LOCAL_TO_CNY"});
  assert.deepStrictEqual([x.unitProfitCny,x.breakEvenUnits,x.targetUnits,x.breakEvenRevenueCny,x.targetRevenueCny,x.promoUnitProfitCny],[130,2,3,400,600,112])
});
t("BE13 各市场成本隔离与汇总",()=>{
  const r=c.analyzeBreakEven(c.defaultState(),{fixedCostByMarket:{us:1200},targetProfitCny:1000}),s=r.summary;
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.marketId,x.fixedCostCny,x.targetUnits]),[["us",1200,5],["au",0,5],["ca",0,7],["gb",0,5]]);
  assert.deepStrictEqual([s.computedCount,s.okCount,s.totalBreakEvenUnits,s.totalTargetUnits],[4,4,3,22]);
  assert.deepStrictEqual(structuredClone(s.marketBreakEven),{us:3,gb:0,au:0,ca:0})
});
t("BE14 销量降序再市场和商品亏损末尾",()=>{
  const s=salesFixture(),p=s.sources.demo.products[0];s.markets.push({...s.markets[0],id:"a"});
  s.sources.demo.products=[{...p,id:"L",purchasePrice:90},{...p,id:"Z"},p,{...p,id:"B",marketId:"a"},{...p,id:"M",purchasePrice:80},{...p,id:"N",purchasePrice:null}];
  const r=c.analyzeBreakEven(s,{fixedCostByMarket:{t:120,a:120}}),sum=r.summary;
  assert.deepStrictEqual(Array.from(r.rows,x=>[x.productId,x.breakEvenUnits]),[["M",12],["B",3],["A",3],["Z",3],["L",null]]);
  assert.deepStrictEqual([sum.computedCount,sum.okCount,sum.unprofitableCount,sum.unavailableCount,sum.totalBreakEvenUnits],[5,4,1,1,21]);
  assert.deepStrictEqual(structuredClone(sum.marketBreakEven),{t:18,a:3});assert.strictEqual(r.unavailable[0].productId,"N")
});
t("BE15 缺成本售价汇率或超限商品不出行",()=>{
  for(const [s,reason] of [[salesFixture({purchasePrice:null}),/采购价/],[salesFixture({price:0}),/价格/],[salesFixture({},{exchangeRate:null}),/汇率/],[salesFixture({price:1e13}),/范围/]]){
    const r=c.analyzeBreakEven(s,{});assert.deepStrictEqual([r.rows.length,r.summary.unavailableCount,r.unavailable[0].productId],[0,1,"A"]);
    assert.match(r.unavailable[0].reason,reason);assert.strictEqual(r.csv.split("\r\n").length,1);assertFiniteResult(r)
  }
});
t("BE16 超大成本不产生不安全销量",()=>{
  const r=c.analyzeBreakEven(salesFixture(),{fixedCostByMarket:{t:Number.MAX_VALUE}});
  assert.deepStrictEqual([r.ok,r.rows.length,r.summary.unavailableCount],[true,0,1]);assert.match(r.unavailable[0].reason,/整数范围/);
  assertFiniteResult(r);assert.doesNotMatch(r.csv+r.markdown,/NaN|Infinity/)
});
t("BE17 收入超出分币范围单列",()=>{
  const r=c.analyzeBreakEven(salesFixture({price:1e12,purchasePrice:899999999999}),{fixedCostByMarket:{t:1000}});
  assert.deepStrictEqual([r.rows.length,r.summary.totalBreakEvenUnits],[0,0]);assert.match(r.unavailable[0].reason,/收入/)
});
t("BE18 固定成本拒绝负数非数和字符串",()=>{
  for(const t of [-1,NaN,Infinity,-Infinity,null,undefined,true,"10"])v42Reject(c.analyzeBreakEven(salesFixture(),{fixedCostByMarket:{t}}),/fixedCostByMarket/)
});
t("BE19 固定成本映射类型及未知市场拒绝",()=>{
  for(const fixedCostByMarket of [undefined,null,1,"t",[],false,new Date(),{u:0},{[Symbol("u")]:1}])
    v42Reject(c.analyzeBreakEven(salesFixture(),{fixedCostByMarket}),/fixedCostByMarket/)
});
t("BE20 目标利润上下界及非法类型",()=>{
  for(const targetProfitCny of [-1,1e12+1,"10",NaN,Infinity,false,null,undefined])
    v42Reject(c.analyzeBreakEven(salesFixture(),{targetProfitCny}),/targetProfitCny/);
  assert.strictEqual(breakRow({targetProfitCny:1e12}).targetUnits,25000000000)
});
t("BE21 促销折扣范围及非法类型",()=>{
  for(const promoDiscountPct of [-1,50.1,"5",NaN,Infinity,true,null,undefined])
    v42Reject(c.analyzeBreakEven(salesFixture(),{promoDiscountPct}),/promoDiscountPct/)
});
t("BE22 无效选项与额外字段拒绝",()=>{
  for(const o of [null,undefined,"",[],1,true,new Date(0)])v42Reject(c.analyzeBreakEven(salesFixture(),o),/对象/);
  v42Reject(c.analyzeBreakEven(salesFixture(),{unknown:1}),/不支持/)
});
t("BE23 仅用自有成本和目标不取原型值",()=>{
  const o=Object.create({targetProfitCny:100});o.fixedCostByMarket=Object.create({t:90,u:-2});
  const x=breakRow(o);assert.deepStrictEqual([x.fixedCostCny,x.targetProfitCny,x.targetUnits],[0,0,0])
});
t("BE24 冻结成本映射深比较及确定性",()=>v42Stable(c.analyzeBreakEven,salesFixture(),{fixedCostByMarket:{t:80.01},promoDiscountPct:5.5,targetProfitCny:22}));
t("BE25 保本 CSV 公式防护与列数",()=>{
  const r=c.analyzeBreakEven(salesFixture({name:"=2+2"}),{}),csv=c.breakEvenCsv(r);
  assert.strictEqual(csv,r.csv);assert.match(csv,/"'=2\+2"/);assert.strictEqual(csv.split("\r\n")[0].split(",").length,18)
});
t("BE26 保本 Markdown 含缺项转义与列数",()=>{
  const s=salesFixture({name:"x|[<]\ny"});s.sources.demo.products.push({...s.sources.demo.products[0],id:"B",name:"<缺失>\n|[",price:null});
  const r=c.analyzeBreakEven(s);assert.strictEqual(c.breakEvenMarkdown(r),r.markdown);v42Markdown(r.markdown,18,3);
  assert.match(r.markdown,/&lt;缺失&gt; \\\|\\\[/)
});

t("V43-UI01 导航大屏与滚动明细",()=>{
  const {element:el}=reviewPage(salesFixture());
  for(const id of ["priceOpt","breakEven"]){
    assert(el("#nav").innerHTML.includes('data-view="'+id+'"'));assert(el("#view-overview").innerHTML.includes('data-go="'+id+'"'));
    assert.match(el("#"+id+"Table").innerHTML,/<div class="tablewrap">/);assert.strictEqual(el("#"+id+"Source").textContent,"演示数据");
    assert.strictEqual(el("#"+id+"Cards").innerHTML.match(/class="card metric"/g).length,4)
  }
});
t("V43-UI02 市场名商品名及摘要转义",()=>{
  const name='<img src=x> "引号" &',{element:el}=reviewPage(salesFixture({name},{name}));
  for(const id of ["priceOptTable","breakEvenTable","priceOptMarketId","breakEvenCosts"]){
    const text=el("#"+id).innerHTML;assert.match(text,/&lt;img src=x&gt; &quot;引号&quot; &amp;/);assert.doesNotMatch(text,/<img/)
  }
});
t("V43-UI03 运行定价与方向高亮",()=>{
  const {element:el}=reviewPage(salesFixture()),field=el("#priceOptElasticity"),table=el("#priceOptTable");
  assert.match(table.innerHTML,/class="raise"><td>涨价/);
  el("#priceOptPriceStepPct").value="5";field.value="3";el("#priceOptRun").onclick();
  assert.match(table.innerHTML,/class="lower"><td>降价.*100 → 85/);assert.match(el("#priceOptCards").innerHTML,/315\.08/);
  field.value="0";field.oninput();assert.match(table.innerHTML,/class="keep"><td>维持.*100 → 100/)
});
t("V43-UI04 市场筛选与无商品市场",()=>{
  const {element:el}=reviewPage(),market=el("#priceOptMarketId");
  market.value="us";market.onchange();assert.match(el("#priceOptTable").innerHTML,/SKU-DEMO-001/);assert.doesNotMatch(el("#priceOptTable").innerHTML,/SKU-DEMO-002/);
  market.value="jp";market.onchange();v42Empty(el,"priceOpt");assert.match(el("#priceOptTable").innerHTML,/暂无/);
  assert.strictEqual(el("#breakEvenCsv").disabled,false)
});
t("V43-UI05 动态市场成本留空归零",()=>{
  const {element:el}=reviewPage(),cost=el("#breakEvenCost0");
  assert.strictEqual(el("#breakEvenCosts").innerHTML.match(/type="number"/g).length,8);
  cost.value="1200";el("#breakEvenTargetProfitCny").value="1000";el("#breakEvenRun").onclick();
  assert.match(el("#breakEvenTable").innerHTML,/us 3 件/);assert.match(el("#breakEvenCsvText").value,/501\.42,1200,1000,3,5,1920\.86,3201\.44/);
  cost.value="";cost.oninput();assert.match(el("#breakEvenTable").innerHTML,/us 0 件/)
});
t("V43-UI06 未盈利高亮与缺成本说明",()=>{
  const {element:el}=reviewPage(salesFixture({purchasePrice:100}));
  assert.match(el("#breakEvenTable").innerHTML,/class="unprofitable"><td>未盈利/);
  const {element:missing}=reviewPage(salesFixture({purchasePrice:null}));
  for(const id of ["priceOpt","breakEven"])assert.match(missing("#"+id+"Table").innerHTML,/class="unavailable".*缺采购价/);
  v42Empty(missing,"breakEven")
});
t("V43-UI07 定价错误清除报告且可恢复",()=>{
  const {element:el,downloads}=reviewPage(salesFixture()),field=el("#priceOptBaseDailyUnits");
  field.value="0";field.oninput();v42Empty(el,"priceOpt");
  assert.match(el("#priceOptNotice").textContent,/baseDailyUnits/);assert.strictEqual(el("#priceOptCards").innerHTML,"");
  assert.doesNotMatch(el("#priceOptTable").innerHTML,/普通商品/);assert.strictEqual(downloads.length,0);
  field.value="125";field.oninput();assert.match(el("#priceOptCsvText").value,/5000,125,/)
});
t("V43-UI08 保本成本与折扣错误清除报告",()=>{
  const {element:el}=reviewPage(salesFixture()),cost=el("#breakEvenCost0"),discount=el("#breakEvenPromoDiscountPct");
  cost.value="-1";cost.oninput();v42Empty(el,"breakEven");assert.match(el("#breakEvenNotice").textContent,/fixedCostByMarket/);
  cost.value="";cost.validity={badInput:true};cost.oninput();v42Empty(el,"breakEven");assert.match(el("#breakEvenTable").innerHTML,/fixedCostByMarket/);
  cost.validity.badInput=false;discount.value="51";discount.oninput();v42Empty(el,"breakEven");assert.match(el("#breakEvenNotice").textContent,/promoDiscountPct/);
  assert.strictEqual(el("#breakEvenCards").innerHTML,"");discount.value="5";discount.oninput();assert.strictEqual(el("#breakEvenCsv").disabled,false)
});
t("V43-UI09 两种复制和下载等于预览且不写存储",()=>{
  const copied=[],{element:el,storage,downloads}=reviewPage(salesFixture(),undefined,undefined,{navigator:{clipboard:{writeText(t){copied.push(t)}}}});
  const writes=storage.writes.length;
  for(const id of ["priceOpt","breakEven"]){
    el("#"+id+"Run").onclick();el("#"+id+"CsvCopy").onclick();el("#"+id+"MarkdownCopy").onclick();el("#"+id+"Csv").onclick();
    const csv=el("#"+id+"CsvText").value,md=el("#"+id+"Markdown").value;
    assert.match(csv,/普通商品/);assert.match(md,/普通商品/);assert.deepStrictEqual(copied.splice(0),[csv,md]);
    assert.deepStrictEqual(downloads.pop(),{name:"crossborder-"+id+".csv",text:csv})
  }
  assert.strictEqual(storage.writes.length,writes)
});
t("V43-UI10 来源切换清成本选择和旧报告",()=>{
  const {element:el,downloads}=reviewPage(salesFixture());
  el("#breakEvenCost0").value="999";el("#breakEvenCost0").oninput();el("#priceOptMarketId").value="t";el("#priceOptMarketId").onchange();
  el("#sourceSelect").value="imported";el("#sourceSelect").onchange();
  for(const id of ["priceOpt","breakEven"]){
    v42Empty(el,id);assert.strictEqual(el("#"+id+"Source").textContent,"已导入");assert.strictEqual(el("#"+id+"Cards").innerHTML,"");
    assert.match(el("#"+id+"Table").innerHTML,/暂无/);assert.doesNotMatch(el("#"+id+"Table").innerHTML,/普通商品/)
  }
  el("#sourceSelect").value="demo";el("#sourceSelect").onchange();
  assert.deepStrictEqual([el("#breakEvenCost0").value,el("#priceOptMarketId").value,downloads.length],["","",0])
});
t("V43-UI11 删除最后商品清空两面板",()=>{
  const {element:el,downloads}=reviewPage(salesFixture(),undefined,undefined,{confirm:()=>true});
  el("#productBody").onclick({target:{closest:()=>({dataset:{action:"delete-product",id:"A"}})}});
  for(const id of ["priceOpt","breakEven"]){v42Empty(el,id);assert.match(el("#"+id+"Notice").textContent,/暂无商品/)}
  assert.strictEqual(downloads.length,0)
});
t("V43-UI12 定价来源往返忽略迟到成功",()=>assert.deepStrictEqual(v41LateProbe("priceOpt","success"),{selects:0,open:false,toast:"current hint",full:true}));
t("V43-UI13 保本来源往返忽略迟到失败",()=>assert.deepStrictEqual(v41LateProbe("breakEven","source"),{selects:0,open:false,toast:"current hint",full:true}));
t("V43-UI14 定价跨格式仅最新复制回退",()=>assert.deepStrictEqual(v41LateProbe("priceOpt","cross-format"),{stale:0,selects:1,open:true,full:true}));
t("V43-UI15 保本跨格式仅最新复制回退",()=>assert.deepStrictEqual(v41LateProbe("breakEven","cross-format"),{stale:0,selects:1,open:true,full:true}));
function salesInputLateProbe(id,field){
  const run=async function(s,id,field){
    let fail,selected=0;
    const {element:el}=reviewPage(s,undefined,undefined,{navigator:{clipboard:{writeText(){return new Promise((_,reject)=>fail=reject)}}}});
    const input=el("#"+field),area=el("#"+id+"Markdown"),preview=el("#"+id+"MarkdownPreview"),old=input.value,before=area.value;
    area.focus=()=>{};area.select=()=>selected++;preview.open=false;
    const pending=el("#"+id+"MarkdownCopy").onclick();
    input.value="8";input.oninput();const changed=area.value!==before;input.value=old;input.oninput();
    el("#toast").textContent="已更新";fail(new Error("复制失败"));await pending;
    return [changed,area.value===before,selected,preview.open,el("#toast").textContent]
  };
  const boot='const fs=require("fs"),vm=require("vm"),assert=require("assert"),html=fs.readFileSync("dist/index.html","utf8"),script=html.split("<script>")[1].split("</script>")[0],key='+JSON.stringify(key)+';';
  const code=[boot,storageFor.toString(),reviewPage.toString(),
    '('+run.toString()+')(...'+JSON.stringify([salesFixture(),id,field])+').then(x=>console.log(JSON.stringify(x)))'].join("\n");
  return JSON.parse(require("child_process").execFileSync(process.execPath,["-"],{encoding:"utf8",input:code,timeout:15000}))
}
t("V43-UI16 弹性改回忽略迟到回退",()=>assert.deepStrictEqual(salesInputLateProbe("priceOpt","priceOptElasticity"),[true,true,0,false,"已更新"]));
t("V43-UI17 成本改回忽略迟到回退",()=>assert.deepStrictEqual(salesInputLateProbe("breakEven","breakEvenCost0"),[true,true,0,false,"已更新"]));
console.log("TOTAL PASS "+pass);if(process.exitCode)process.exit(process.exitCode);
