# HANDOFF

## v4.3 定价优化与保本销量 · 2026-12-29

### 当前进度

已完成 `optimizePrice` 与 `analyzeBreakEven` 两项能力及配套面板/导出，`node tests/run.js` 实测 `TOTAL PASS 593`（原 520+新增 73），失败 0。首轮会话在最终回复前遇网关 429 中断，文档章节由监督方按实际实现补齐，代码与测试未改动。

### 已改文件清单

- `dist/index.html`：新增 2940 行起 `optimizePrice`、2979 行起 `analyzeBreakEven`、`priceOptCsv/priceOptMarkdown/breakEvenCsv/breakEvenMarkdown` 及「定价优化」「保本销量」两个面板；挂载 `window.__ecCore`。
- `tests/run.js`：追加 PO01~PO30、BE01~BE26、V43-UI01~V43-UI17 共 73 项，未删改旧断言。
- `README.md`、`VERSIONS.md`、`THIRD_PARTY_NOTICES.md`、`HANDOFF.md`：同步 v4.3 说明。

### 验证结果与真实输出

- `node tests/run.js` → `TOTAL PASS 593`，失败 0。
- `git diff --check` 无输出；新增行禁用字面量扫描 0 命中；测试无删除行。

### 下一步清单

- 待 Plus r11 复审（当前 HEAD 6cc0d4f 之后的 v4.3 提交）后按 P0/P1 修复。

### 关键约束

- 纯前端单文件离线、不引入依赖；不改既有利润口径；不删改旧断言。


## v4.2 第二轮验收 · 2026-12-29

### 当前进度

已在同一工作区复核压力测试和清仓计划。修正两个接口对显式未定义参数的处理，并修正清仓读取原型继承值的问题。省略整个参数时继续支持默认运行，字段缺省才应用本功能的默认值。窗口字段交由原有预测接口校验。这样既兼容无参调用，又能报告调用方显式传入的无效配置。

两项功能均通过 `profitBasis` 计算单件利润。它也是 `calculateProfit` 的内部校验与计算入口。清仓在乘完库存后才对总利润取分，避免累计单件显示舍入。压力测试按原始汇率方向施加百分比。美国演示市场按人民币兑换当地币报价，报价上升会降低同价商品折回的人民币收入。未改变既有换汇方向。

### 已改文件清单

- `dist/index.html` 只给缺省参数提供默认值，清仓与压力测试统一按自有属性读取选项。
- `tests/run.js` 第二轮仅追加 ST25、CL29、CL30，累计新增 70 项。
- `README.md` 更新输入约定、实跑总数和分类数。
- `VERSIONS.md` 记录第二轮复现和修复。
- `THIRD_PARTY_NOTICES.md` 记录第二轮独立实现。
- `HANDOFF.md` 补充本五节、逐项断言及源文件行号，下方首轮记录保留当时的结果。

### 验证结果与真实输出

修复前的三项定向测试分别输出以下失败行。

```text
FAIL ST25 省略选项使用默认值而显式非对象报错
FAIL CL29 显式未定义的清仓选项拒绝
FAIL CL30 只读取自有参数与自有库存
```

修复后运行 `node tests/run.js`，末行统计由命令包装器按实际 PASS、FAIL 前缀及退出码计算。

```text
PASS ST25 省略选项使用默认值而显式非对象报错
PASS CL29 显式未定义的清仓选项拒绝
PASS CL30 只读取自有参数与自有库存
TOTAL PASS 520
exit=0 failures=0 baseline=450 new=70
```

与 `git show HEAD:tests/run.js` 统一换行后，原正文及最终计数与退出代码逐字相同。对新增区逐项检查了直接断言、共享断言助手及固定数据。ST01 和 CL11 在固定数字之外另与既有接口交叉核对。ST20 与 CL26 以深冻结、输入副本和重复结果验证只读与确定性。自动筛查用于辅助查找常量断言、同值自比、空测试与复制的公式，未发现恒真断言。

```text
original prefix same true counter/footer same true
added lines 383 new test names match run 70 true
constant or self-comparison candidates 0
new business function definitions 0
new numerical formula helpers 0
empty test candidates 0
```

#### 压力测试的 25 条回归

| 测试名 | 断言要点 |
| --- | --- |
| ST01 零冲击逐行对照四件演示商品 | 按 au、ca、gb、us 核对两侧净利 246.17、162.55、247.11、501.42，差值全为 0，并与定价矩阵交叉核对 |
| ST02 零冲击合计和最差商品空值 | 4 件全算，跳过 0，两侧合计 1157.25，变化为 0，最差项为空 |
| ST03 美国汇率上调10% | 收入 582.08，净利 454.20，净利率 78.03%，下降 47.22 和 0.28 个百分点 |
| ST04 美国采购上调10% | 收入 640.29，净利 499.62，净利率 78.03%，下降 1.80 和 0.28 个百分点 |
| ST05 美国两项物流上调10% | 基础费与每公斤费同步变化后净利 495.74，净利率 77.42%，下降 5.68 |
| ST06 美国佣金相对上调10% | 净利 495.02，净利率 77.31%，下降 6.40 和 1 个百分点 |
| ST07 美国四项组合冲击 | 收入 582.08，净利 441.42，净利率 75.83%，下降 60 和 2.48 个百分点 |
| ST08 反向汇率上升增加人民币收入 | 反向报价上调后收入 200→220，净利 130→148，标记 improved |
| ST09 四参数上下限可计算 | 四个字段各取 −90、500，均有 ok 行，所有派生数值有限 |
| ST10 拒绝越界冲击 | 四个字段各取 −91、501，逐项报错并清空报告 |
| ST11 拒绝非数字及非有限冲击 | 分别拒绝数字文本、空值、未定义值、非有限数和布尔值 |
| ST12 拒绝非对象与未知选项 | 拒绝空值、数组、布尔、字符串、日期对象与 extra 键 |
| ST13 缺成本仅跳过该商品 | 仅跳过美国商品，剩 3 件合计 655.83，原因含采购价，输出中无非有限值 |
| ST14 缺市场汇率售价均有跳过原因 | 缺市场、汇率为零、缺售价均无可计算行，保留 A 的原因且最差项为空 |
| ST15 佣金恰达100%与越界隔离 | 佣金达到 100% 时净利 −50，标记 loss_new，超过上限后跳过 |
| ST16 保本转亏损与亏损加深 | B 从 −10 降至 −20，A 从 0 降至 −9，新增亏损 1，合计下降 19 |
| ST17 全部改善不选最差商品 | 降成本后净利增加 5，标记 improved，最差项为空 |
| ST18 按降幅市场及商品ID排序 | 期望顺序 B、Y、A、Z，4 件净利下降，合计 −21，最差 B |
| ST19 超大金额与百分数越界隔离 | 极小售价或极端汇率都跳过，明确范围原因，数值与文本无非有限值 |
| ST20 冻结输入与重复计算 | 深度冻结状态与选项，比较副本和两次完整结果，必须有 1 行且数值有限 |
| ST21 CSV固定15列和公式防护 | 表头及明细均 15 列，五类危险文本加前导单引号，数值 −5 保持数值语义 |
| ST22 Markdown转义与列宽固定 | 压平换行，转义竖线、方括号和尖括号，表格 3 行且每行 15 列 |
| ST23 切换来源隔离同ID商品 | 仅使用已导入来源的同 ID 商品，1 行，冲击后净利 57 |
| ST24 佣金精确值略超100%也须跳过 | 原佣金率 0.33333333333333337 上调 200%，计算 0 件、跳过 1 件并提示佣金 |
| ST25 省略选项使用默认值而显式非对象报错 | 省略整个选项时基线净利 40，显式传入 undefined 时返回对象类型错误 |

#### 清仓计划的 30 条回归

| 测试名 | 断言要点 |
| --- | --- |
| CL01 未填与零库存均排除 | 缺库存与库存 0 均为 NO_STOCK，库存及推荐合计为 0 |
| CL02 覆盖恰为目标天数 | 14 天覆盖等于目标，NO_OVERSTOCK 保留 14 天 |
| CL03 多一天超储且最低折扣达标 | 默认 14 天、30%、弹性 1.5，覆盖 15 天时推荐 10%，14 天清完，净利 465 |
| CL04 零弹性所有档均超期 | 四档均需 15 天，无推荐，原因 NO_FEASIBLE_DISCOUNT 和 NO_CLEAR_WITHIN_TARGET |
| CL05 多档可行选最小折扣 | 四档天数 18、16、14、13，后两档可行，选 20%，单件 22，整批 396，基线 720 |
| CL06 美国演示商品整批换汇后取分 | 美国商品四档天数 20、18、16、14，整批净利 100284.89、88759.71、77234.53、65709.35，选 30% |
| CL07 清完但亏损不推荐 | 达标档单件 −1，盈利及可行均为否，无推荐，NO_PROFITABLE_SCENARIO |
| CL08 达标保本也不算盈利 | 达标档单件 0，盈利为否，无推荐 |
| CL09 清不完优先于亏损原因 | 最高折扣需 69 天且亏损，优先 NO_CLEAR_WITHIN_TARGET |
| CL10 零分折后价保留无效档 | 折后价为 0，价格无效，利润为空，虽达标仍无推荐，并给出正售价错误 |
| CL11 折后半分进位与促销一致 | 售价 10.05 降价 10% 得 9.05，单件 8.15，整批 122.18，并交叉核对促销模拟 |
| CL12 折扣上限去重裁剪与升序 | 上限 1、10、15、20、90 对照五组固定档位，边界不重复 |
| CL13 覆盖天数先判定再显示两位 | 日销 300、库存 4201，显示覆盖 14 天，仍为超储，基线需 15 天 |
| CL14 分数日销与清仓整日边界 | 日销三分之一，10% 档恰需 10 天，另一组覆盖 14.48 天 |
| CL15 缺样本和非正预测不借商品销量 | 无样本、仅两日、零值与负预测均为 SALES_INSUFFICIENT |
| CL16 预测窗口截止与最少样本 | 短窗口、提高样本数和提前截止均排除，截止 2026-12-22 时日销 1，推荐 20% |
| CL17 成本售价或汇率缺失 | 缺采购价、售价或汇率均为 MISSING_COST_OR_PRICE，所有数值有限 |
| CL18 超储排序与推荐汇总范围 | 排序 B、A、Z，3 件超储、2 件有推荐、1 件无解，库存 52，推荐净利 930，基线 2080 |
| CL19 天数上下界与拒绝非法天数 | 接受 1 和 180，拒绝 0、181、小数、字符串及空值 |
| CL20 拒绝非法折扣上限 | 拒绝 0、91、小数、字符串、空值和非有限上限 |
| CL21 弹性上界与非法类型 | 拒绝负数、超过 10、布尔、字符串、非有限数和空值，弹性 10 时恰好 14 天 |
| CL22 拒绝非安全整数库存 | 负数、小数、文本、布尔、非有限和超过安全整数上限的库存均报错 |
| CL23 拒绝非法库存映射与未知商品 | 拒绝非对象库存、数组和当前来源不存在的 B，即使 B 库存为 0 |
| CL24 拒绝非法预测参数与额外键 | 拒绝 0 天、最少样本 2、无效闰日、额外商品键、空值和数组 |
| CL25 极大库存金额或天数越界 | 最大安全整数库存分别触发金额与天数越界，CALCULATION_RANGE，报告无非有限数 |
| CL26 冻结库存选项与确定性 | 深度冻结状态、选项及库存映射，两次报告一致，输入与副本一致 |
| CL27 CSV每档17列推荐标记与防注入 | 表头和四档共 5 行，每行 17 列，四类公式前缀被保护，只有 20% 档标记推荐 |
| CL28 Markdown情景及排除文本转义 | 表格 6 行、每行 17 列，情景名与排除商品名均转义且换行压平 |
| CL29 显式未定义的清仓选项拒绝 | 省略参数时 NO_STOCK，显式 undefined 的选项对象和四个清仓字段均拒绝 |
| CL30 只读取自有参数与自有库存 | 忽略继承的清仓参数和库存，保留默认值，只读取自有 A 库存 18，推荐 20% |

#### 面板与复制的 15 条回归

| 测试名 | 断言要点 |
| --- | --- |
| V42-UI01 导航大屏与窄屏滚动容器 | 两处入口、来源标识和滚动容器存在，32 个控件 ID 唯一 |
| V42-UI02 商品名和库存属性转义 | 两张表和库存属性均转义尖括号、双引号及连接符，不能出现原始图片标签 |
| V42-UI03 运行压力测试与亏损高亮 | 采购上调 100% 出现 loss_new 高亮，变化 −50，CSV 冲击后净利 −10 |
| V42-UI04 共享库存与推荐档实时更新 | 补货录入 18 对应推荐 20%，清仓改为 15 对应 10%，弹性 0 提示超期 |
| V42-UI05 空商品不输出历史报告 | 两面板空态无卡片、无历史报告，三个导出按钮禁用且无下载 |
| V42-UI06 压力参数报错清空并恢复 | 汇率 501 清屏并报错，恢复 10 后可导出且出现净利下降 |
| V42-UI07 清仓非法目标和非法库存禁用导出 | 目标 0 或库存 −1 时清空报告并禁用导出，无下载 |
| V42-UI08 两种复制和下载一致且不写存储 | 两种复制与预览一致，下载名称及正文一致，存储写入次数不增加 |
| V42-UI09 来源切换清库存及两个报告 | 切到已导入清空两份报告，切回演示库存 18 不恢复，无下载 |
| V42-UI10 删除最后商品清两面板 | 删除最后商品后两表出现暂无，报告清空，无下载 |
| V42-UI11 无样本与缺成本分面板提示 | 压力面板显示缺采购价，清仓提示至少 3 个有效日期，清仓导出禁用 |
| V42-UI12 压力复制迟到成功不覆盖提示 | 来源切回后的迟到成功不覆盖提示，选中 0 次，预览保持关闭，正文完整 |
| V42-UI13 压力跨格式仅最新复制可回退 | 旧 CSV 请求回退 0 次，新 Markdown 请求回退 1 次并完整选中 |
| V42-UI14 清仓库存改回拒绝迟到回退 | 库存改动后恢复，旧请求失败不选中、不展开、不改提示，正文完整 |
| V42-UI15 清仓参数改回拒绝迟到回退 | 目标天数改动后恢复，旧请求失败不选中、不展开、不改提示，正文完整 |

#### 实现核对

下列是修复后 `git grep -n -E '.' -- dist/index.html` 按行号筛选的结果，省略统一文件名前缀。行号以当前工作区为准。

#### 公共计算与导出

```text
16:function esc(x){return String(x==null?"":x).replace(/[&<>'"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]})}
17:function finite(x){return typeof x==="number"&&Number.isFinite(x)} function present(x){return finite(x)||(typeof x==="string"&&x.trim()!==""&&finite(Number(x)))}
598:  if(!present(x.price)||x.price<=0)return{ok:false,errorCode:"invalid_price",message:"售价 P 必须大于 0"};
607:  var fixed=decimalUnits([x.purchasePrice,m.exchangeRate,m.baseShipping,x.weightKg,m.perKgFee,x.price,m.commissionRate]);
631:function calculateProfit(x){return profitSummary(profitBasis(x))}
681:  if(/^[=+\-@]/.test(stripped)||/^[\t\r\n]/.test(s))s="'"+s;
684:function toCsv(rows){return"\ufeff"+rows.map(function(r){return r.map(csvSafeCell).join(",")}).join("\r\n")}
1694:  var text=String(value??"").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g," ").trim();
1695:  return text?text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
1696:    .replace(/[\\|~`*_[\]{}()#!+^$:=.-]/g,"\\$&"):"数据不足"
2338:function finiteDecisionValues(value){return typeof value==="number"?Number.isFinite(value):value&&typeof value==="object"?Object.values(value).every(finiteDecisionValues):true}
2640:  var money=cnyFraction(n,d,m);
2641:  return money.n<0n?-ratioCents(-money.n,money.d):ratioCents(money.n,money.d)
2651:function reportOptions(x){return record(x)&&Object.prototype.toString.call(x)==="[object Object]"}
2653:function reportOption(options,key,fallback){return Object.hasOwn(options,key)?options[key]:fallback}
2656:    "| "+(i===1?row:row.map(x=>markdownText(x==null||x===""?"—":x))).join(" | ")+" |").join("\n")
2857:Object.assign(root.__ecCore,{runStressTest,planClearance});
```

#### 压力测试的输入、冲击、跳过、分类与排序

```text
2659:var STRESS_KEYS=["fxPct","costPct","logisticsPct","commissionPct"];
2663:  var numerator=base*(100n*f.unit+change);
2665:  if(upperBound!==undefined&&numerator>upperBound*100n*f.unit*f.unit)return null;
2666:  var result=decimalNumber(numerator,2*f.places+2);
2670:  var basis=profitBasis({...p,market:m},shock);
2677:function runStressTest(state,options){
2678:  if(arguments.length<2)options={};
2679:  if(!reportOptions(options))return decisionFailure(["压力测试选项必须是对象"]);
2681:  if(Reflect.ownKeys(options).some(k=>!STRESS_KEYS.includes(k)))errors.push("存在不支持的压力测试选项");
2683:    var value=reportOption(options,k,0);
2684:    if(!finite(value)||value< -90||value>500)errors.push(k+" 须为 -90 至 500 的有限数字");
2690:    var identity=reportIdentity(p,m),issues=profitMissingReasons(p,m);
2691:    function skip(reason){skipped.push({...identity,status:"unavailable",reason})}
2695:    var nextMarket={...m,exchangeRate:shockedValue(m.exchangeRate,changes.fxPct),
2696:      baseShipping:shockedValue(m.baseShipping,changes.logisticsPct),perKgFee:shockedValue(m.perKgFee,changes.logisticsPct),
2697:      commissionRate:shockedValue(m.commissionRate,changes.commissionPct,1n)};
2698:    var nextProduct={...p,purchasePrice:shockedValue(p.purchasePrice,changes.costPct)};
2699:    if(nextMarket.commissionRate===null){skip("冲击后佣金率超出 [0,1] 或计算范围");continue}
2703:    var base=stressAmounts(p,m,false),after=stressAmounts(nextProduct,nextMarket,true);
2705:    var delta=after.profit-base.profit,profitDeltaCny=reportAmount(delta),marginDeltaPp=r2(after.margin-base.margin)+0;
2706:    if(profitDeltaCny===null||!finite(marginDeltaPp)){skip("利润或净利率变动超出计算范围");continue}
2707:    var flag=delta===0n?"unchanged":delta>0n?"improved":after.profit>=0n?"worsened":base.profit>=0n?"loss_new":"loss_deepen";
2713:  rows.sort((a,b)=>a.profitDeltaCny-b.profitDeltaCny||reportIdOrder(a.marketId,b.marketId)||reportIdOrder(a.productId,b.productId));
2718:    worstProduct:rows[0]?.profitDeltaCny<0?rows[0]:null,warnings};
2722:  if(!finiteDecisionValues(report))return decisionFailure(["压力测试结果超出计算范围"]);
2726:  report.csv=toCsv([headers,...lines]);
2730:    reportTable(headers,lines)].join("\n");
```

#### 清仓的销量、价格、选项、推荐与汇总

```text
2736:  var salesN=monthly*(scale+elasticity*BigInt(discountPct)),salesD=30n*unit*scale;
2737:  var days=(BigInt(stock)*salesD+salesN-1n)/salesN;
2738:  if(days>9007199254740991n)return {error:"清仓天数超出安全整数范围"};
2739:  var promoPrice=campaignPrice(p.price,discountPct,0),basis=profitBasis({...p,price:promoPrice,market:m});
2741:    clearsWithinTarget:days<=BigInt(targetDays),profitable:false,feasible:false,priceValid:basis.ok,reason:""};
2744:    scenario.reason="折后售价不足最小正分币 0.01，"+basis.message;
2747:  var total=cnyCents(basis.profit*BigInt(stock),basis.scale,m);
2751:  scenario.profitable=basis.profit>0n;
2752:  scenario.feasible=scenario.clearsWithinTarget&&scenario.profitable;
2755:function planClearance(state,options){
2756:  if(arguments.length<2)options={};
2757:  if(!reportOptions(options))return decisionFailure(["清仓选项必须是对象"]);
2759:  var forecastKeys=["days","minSamples","endDate"],allowed=["stockByProduct","targetDays","maxDiscountPct","elasticity",...forecastKeys];
2760:  if(Reflect.ownKeys(options).some(k=>!allowed.includes(k)))errors.push("存在不支持的清仓选项");
2761:  var stockByProduct=reportOption(options,"stockByProduct",{}),targetDays=reportOption(options,"targetDays",14);
2762:  var maxDiscountPct=reportOption(options,"maxDiscountPct",30),elasticity=reportOption(options,"elasticity",1.5);
2763:  if(!Number.isSafeInteger(targetDays)||targetDays<1||targetDays>180)errors.push("目标天数 targetDays 必须是 1 至 180 的整数");
2764:  if(!Number.isSafeInteger(maxDiscountPct)||maxDiscountPct<1||maxDiscountPct>90)errors.push("最高折扣 maxDiscountPct 必须是 1 至 90 的整数");
2765:  if(!finite(elasticity)||elasticity<0||elasticity>10)errors.push("销量弹性 elasticity 必须是 0 至 10 的有限数字");
2767:  if(!reportOptions(stockByProduct))errors.push("库存 stockByProduct 必须是商品ID到非负整数的映射");
2769:    if(!ids.has(id))errors.push("库存引用了当前来源不存在的商品 "+String(id));
2770:    else if(!Number.isSafeInteger(stockByProduct[id])||stockByProduct[id]<0)errors.push("商品 "+id+" 的库存必须是非负安全整数")
2773:  var forecast=forecastSnapshots(state,Object.fromEntries(forecastKeys.filter(k=>Object.hasOwn(options,k)).map(k=>[k,options[k]])),ctx);
2775:  var sales=new Map(forecast.rows.filter(r=>r.metric==="sales").map(r=>[r.productId,r]));
2776:  var discounts=Array.from(new Set([0,10,20,maxDiscountPct])).filter(d=>d<=maxDiscountPct).sort((a,b)=>a-b);
2779:    var identity=reportIdentity(p,m),stock=Object.hasOwn(stockByProduct,p.id)?stockByProduct[p.id]:0,f=sales.get(p.id);
2781:    if(!stock){exclude("NO_STOCK","未填库存或库存为零");continue}
2782:    if(f?.status!=="ok"||!finite(f.predictionValue)||f.predictionValue<=0){
2783:      exclude("SALES_INSUFFICIENT","需要至少 "+forecast.minSamples+" 个有效日期且销量预测须为正");continue
2785:    var dailySales=f.predictionValue/30,fixed=decimalUnits([f.predictionValue,elasticity]),[monthly,el]=fixed.values;
2786:    var coverN=BigInt(stock)*30n*fixed.unit,daysOfCover=roundRatio2(coverN,monthly);
2788:    if(coverN<=monthly*BigInt(targetDays)){exclude("NO_OVERSTOCK","现有库存可在目标天数内售完",{daysOfCover});continue}
2790:    if(issues.length){exclude("MISSING_COST_OR_PRICE",issues.join("；"));continue}
2791:    if(p.price>MAX_SAFE_PRICE){exclude("CALCULATION_RANGE","售价超出计算范围");continue}
2796:    var scenarios=results.map(x=>x.scenario),baselineScenario=scenarios[0];
2797:    if(!baselineScenario.priceValid){exclude("INVALID_PRICE",baselineScenario.reason);continue}
2798:    var choice=results.find(x=>x.scenario.feasible),recommended=choice?.scenario??null;
2799:    var reasonCode=recommended?"":!scenarios.some(x=>x.clearsWithinTarget)?"NO_CLEAR_WITHIN_TARGET":"NO_PROFITABLE_SCENARIO";
2801:      reason:recommended?"":"NO_FEASIBLE_DISCOUNT",reasonCode});
2802:    stockSum+=BigInt(stock);baseSum+=results[0].total;if(choice)recommendedSum+=choice.total
2804:  rows.sort((a,b)=>b.daysOfCover-a.daysOfCover||reportIdOrder(a.productId,b.productId));
2808:    totalRecommendedProfitCny:reportAmount(recommendedSum),totalBaselineProfitCny:reportAmount(baseSum),warnings};
2815:  if(!finiteDecisionValues(report))return decisionFailure(["清仓结果超出计算范围"]);
2820:    x===row.recommended?"是":"否",x.reason||row.reasonCode]);
2821:  report.csv=toCsv([headers,...lines]);
2825:    ...warnings.map(markdownText),"",reportTable(headers,lines)];
2828:    excluded.forEach(x=>md.push("- "+[x.productId,x.name,x.reason,x.message].map(markdownText).join(" · ")))
```

#### 面板、来源切换、转义、空态、错误态和迟到保护

```text
2954:  renderStressTest();renderClearanceStocks();renderClearance();
3596:  function current(){return markdownCopyRequests.get(field)===request&&(!fresh||fresh())&&read()===text}
3599:    if(current())toast(message)
3601:    if(!current())return;
3988:  return '<div class="tablewrap"><table class="table"><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+
3989:    rows.map((row,i)=>(tones[i]?'<tr class="'+esc(tones[i])+'">':'<tr>')+row.map(cell=>'<td>'+esc(cell)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>'
4058:  if(restockBucket!==b()){restockBucket=b();restockStocks=Object.create(null)}
4143:  var version=decisionRevisions[panel],request=++decisionCopyRequests[panel];
4144:  return copyMarkdown(read,preview,field,message,function(){return decisionRevisions[panel]===version&&decisionCopyRequests[panel]===request})
4207:  for(var suffix of ["Csv","CsvCopy","MarkdownCopy"])$("#"+prefix+suffix).disabled=!r.ok||!r.rows.length
4213:  $("#"+id+"Csv").onclick=function(){var r=get();if(r.ok&&r.rows.length)download("crossborder-"+id+".csv",r.csv,"text/csv;charset=utf-8")};
4214:  $("#"+id+"CsvCopy").onclick=function(){return copyDecisionReport(()=>read("csv"),"#"+id+"CsvPreview","#"+id+"CsvText","CSV已复制",key)};
4215:  $("#"+id+"MarkdownCopy").onclick=function(){return copyDecisionReport(()=>read("markdown"),"#"+id+"MarkdownPreview","#"+id+"Markdown","Markdown已复制",key)}
4231:  return planClearance(state,{stockByProduct:stockInputs(),targetDays:parseDecimalNumber($("#clearanceTargetDays").value),
4244:  decisionRevisions[prefix]++;
4248:  notice.textContent=r.ok?[r.message,...r.warnings].join("；"):r.errors.join("；");
4250:    '<div class="card metric"><div class="label">'+esc(title)+'</div><div class="value">'+esc(value)+'</div></div>').join(""):"";
4251:  $("#"+prefix+"Table").innerHTML=!r.ok?'<div class="notice warn">'+esc(r.message)+'</div>':table||emptyStateHtml(empty);
4252:  v41ReportFields(prefix,hasRows?r:{ok:false,rows:[],csv:"",markdown:""});
4253:  if(!hasRows){$("#"+prefix+"CsvPreview").open=false;$("#"+prefix+"MarkdownPreview").open=false}
4255:function renderStressTest(){
4260:    var labels={loss_new:"新增亏损",loss_deepen:"亏损扩大",improved:"净利上升",worsened:"净利下降",unchanged:"持平"};
4268:    if(r.skipped.length)table+='<h2>无法计算</h2>'+decisionTable(["状态","商品 / ID","市场","原因"],
4273:function renderClearance(){
4280:      var verdict=row.recommended?"推荐降价 "+row.recommended.discountPct+"%":row.reasonCode==="NO_CLEAR_WITHIN_TARGET"?"最高折扣仍超期":"达标档无有效盈利价";
4292:      table+='<h2>折扣档位对比</h2>'+decisionTable(["状态","商品 / ID","降价幅度","当地售价","清仓天数","单件净利 CNY","总利润 CNY","说明"],choices,tones)
4308:  $("#nav").insertAdjacentHTML("beforeend",'<button data-view="stress">↘ 压力测试</button><button data-view="clearance">▤ 清仓计划</button>');
4311:    var inputs=fields.map(([key,label,min,max,step])=>'<label>'+esc(label)+'<input class="select" type="number" id="'+esc(key)+'" min="'+esc(min)+'" max="'+esc(max)+'" step="'+esc(step)+'" required></label>').join("");
4315:    $("#"+id+"Run").onclick=render;
4316:    bindReportExports(id,id,read)
4319:    ["stressFxPct","汇率变动 %",-90,500,"any",0],["stressCostPct","采购价变动 %",-90,500,"any",0],
4320:    ["stressLogisticsPct","物流费变动 %",-90,500,"any",0],["stressCommissionPct","佣金率变动 %",-90,500,"any",0]
4323:    ["clearanceTargetDays","目标天数",1,180,1,14],["clearanceMaxDiscountPct","最高降价 %",1,90,1,30],["clearanceElasticity","销量弹性",0,10,"any",1.5]
4325:  $("#clearanceStockEditor").oninput=e=>changePlanStock(e,false)
```

### 下一步清单

本轮本地验收已完成。首轮已验证浏览器直开、两种视口及实际 CSV 下载。第二轮只改参数读取，复跑完整 Node 套件和 DOM 模拟。系统原生剪贴板读写未验证。

### 关键约束

- 基线 `0d0ce00`，只做本地修改，不提交、推送或部署。后续继续保留原断言。
- 保持 UTF-8 单文件离线使用，库存与临时选项不写存档。保留演示数据标识，无真实平台接口。

## v4.2 多因素压力测试与清仓计划 · 2026-12-29

### 当前进度

- 在 `0d0ce00` 基线上完成两项功能、面板、导出、回归和文档。仅修改本地工作区。两个入口均可从侧栏和大屏进入。
- 决策与理由如下。既有市场有两种汇率方向，直接对原始报价施加百分比才能与利润引擎、定价矩阵一致。美国市场的正向报价上升时，同价折回的人民币收入下降。反向报价上升时，人民币收入增加。
- 清仓复用补货的临时库存，避免两处库存不一致。清仓将留空视为零，补货保留原有缺失口径。库存覆盖和清仓天数按有理数判定，整批利润在乘完库存后取分。基线汇总含所有可计算超储商品，推荐汇总只含有推荐方案的商品。
- 需求同时指定无解总原因和细分原因，故用 `reason` 给出 `NO_FEASIBLE_DISCOUNT`，用 `reasonCode` 区分最高降幅仍超期与达标档无有效盈利价。佣金恰达 100% 仅允许在压力情景中求净利，常规利润接口的边界保持原样。

### 已改文件清单

- `dist/index.html` 新增两个只读核心函数，接入面板、共享库存、来源切换和导出。
- `tests/run.js` 仅新增 67 项独立回归及测试辅助函数。
- `README.md` 增加参数范围、计算规则、假设和固定示例。
- `VERSIONS.md` 记录 v4.2 本地验收。
- `THIRD_PARTY_NOTICES.md` 沿用既有记录，说明独立实现。
- `HANDOFF.md` 顶部新增本五节，保留历史交接。

### 验证结果与真实输出

初始 `git status --short --branch` 仅显示 `## master...github/main`，`git log -1` 为 `0d0ce00`。Node v22.23.4 基线为 `TOTAL PASS 450`。按 LF 统一换行后与 HEAD 测试文件比较，输出为 `original prefix and final counter intact true`、`added lines 363`。

新增 ST24 曾实测失败。佣金率 0.33333333333333337 上调 200% 时，精确值为 1.00000000000000011。先转换为浮点会错误地允许计算。改为精确比较后 ST15 和 ST24 同时通过。最终运行 `node tests/run.js` 的新增测试名和汇总如下，末行是命令退出码与失败计数。

```text
PASS ST01 零冲击逐行对照四件演示商品
PASS ST02 零冲击合计和最差商品空值
PASS ST03 美国汇率上调10%
PASS ST04 美国采购上调10%
PASS ST05 美国两项物流上调10%
PASS ST06 美国佣金相对上调10%
PASS ST07 美国四项组合冲击
PASS ST08 反向汇率上升增加人民币收入
PASS ST09 四参数上下限可计算
PASS ST10 拒绝越界冲击
PASS ST11 拒绝非数字及非有限冲击
PASS ST12 拒绝非对象与未知选项
PASS ST13 缺成本仅跳过该商品
PASS ST14 缺市场汇率售价均有跳过原因
PASS ST15 佣金恰达100%与越界隔离
PASS ST16 保本转亏损与亏损加深
PASS ST17 全部改善不选最差商品
PASS ST18 按降幅市场及商品ID排序
PASS ST19 超大金额与百分数越界隔离
PASS ST20 冻结输入与重复计算
PASS ST21 CSV固定15列和公式防护
PASS ST22 Markdown转义与列宽固定
PASS ST23 切换来源隔离同ID商品
PASS CL01 未填与零库存均排除
PASS CL02 覆盖恰为目标天数
PASS CL03 多一天超储且最低折扣达标
PASS CL04 零弹性所有档均超期
PASS CL05 多档可行选最小折扣
PASS CL06 美国演示商品整批换汇后取分
PASS CL07 清完但亏损不推荐
PASS CL08 达标保本也不算盈利
PASS CL09 清不完优先于亏损原因
PASS CL10 零分折后价保留无效档
PASS CL11 折后半分进位与促销一致
PASS CL12 折扣上限去重裁剪与升序
PASS CL13 覆盖天数先判定再显示两位
PASS CL14 分数日销与清仓整日边界
PASS CL15 缺样本和非正预测不借商品销量
PASS CL16 预测窗口截止与最少样本
PASS CL17 成本售价或汇率缺失
PASS CL18 超储排序与推荐汇总范围
PASS CL19 天数上下界与拒绝非法天数
PASS CL20 拒绝非法折扣上限
PASS CL21 弹性上界与非法类型
PASS CL22 拒绝非安全整数库存
PASS CL23 拒绝非法库存映射与未知商品
PASS CL24 拒绝非法预测参数与额外键
PASS CL25 极大库存金额或天数越界
PASS CL26 冻结库存选项与确定性
PASS CL27 CSV每档17列推荐标记与防注入
PASS CL28 Markdown情景及排除文本转义
PASS V42-UI01 导航大屏与窄屏滚动容器
PASS V42-UI02 商品名和库存属性转义
PASS V42-UI03 运行压力测试与亏损高亮
PASS V42-UI04 共享库存与推荐档实时更新
PASS V42-UI05 空商品不输出历史报告
PASS V42-UI06 压力参数报错清空并恢复
PASS V42-UI07 清仓非法目标和非法库存禁用导出
PASS V42-UI08 两种复制和下载一致且不写存储
PASS V42-UI09 来源切换清库存及两个报告
PASS V42-UI10 删除最后商品清两面板
PASS V42-UI11 无样本与缺成本分面板提示
PASS V42-UI12 压力复制迟到成功不覆盖提示
PASS V42-UI13 压力跨格式仅最新复制可回退
PASS V42-UI14 清仓库存改回拒绝迟到回退
PASS V42-UI15 清仓参数改回拒绝迟到回退
PASS ST24 佣金精确值略超100%也须跳过
TOTAL PASS 517
exit=0 failures=0
```

美国演示商品 SKU-DEMO-001 的 Node 实测，列依次为输入、收入 CNY、净利 CNY、净利率百分数、净利差 CNY、百分点差、标记。零冲击时四件商品均可计算，基线与冲击后合计均为 1157.25 CNY，差值为 0，最差商品为 null。

```text
{} 640.29 501.42 78.31 0 0 unchanged
{"fxPct":10} 582.08 454.2 78.03 -47.22 -0.28 worsened
{"costPct":10} 640.29 499.62 78.03 -1.8 -0.28 worsened
{"logisticsPct":10} 640.29 495.74 77.42 -5.68 -0.89 worsened
{"commissionPct":10} 640.29 495.02 77.31 -6.4 -1 worsened
{"fxPct":10,"costPct":10,"logisticsPct":10,"commissionPct":10} 582.08 441.42 75.83 -60 -2.48 worsened
```

同一商品另设 2026-12-20 至 22 日三条销量快照，每条 300，库存 200 件。默认参数下的实测列为降价百分比、当地售价、单件净利 CNY、清仓天数、整批净利 CNY、可行性。

```text
[ 0, 89, 501.42, 20, 100284.89, false ]
[ 10, 80.1, 443.8, 18, 88759.71, false ]
[ 20, 71.2, 386.17, 16, 77234.53, false ]
[ 30, 62.3, 328.55, 14, 65709.35, true ]
```

在隔离的 Chrome 159.0.8154.113 无头会话中直接打开本地文件，验证 1366 和 375 像素视口、演示标识、压力结果和清仓推荐。窄屏的压力表和清仓表分别测得 `[290,916]`、`[290,770]`，分别表示可视宽度与内容宽度。实际下载后统一换行与预览核对。切换来源后，压力 CSV 和清仓 Markdown 长度均为 0，库存输入清空，压力下载按钮禁用。

```text
stress download 5 lines, BOM true matches preview true
clearance download 5 lines, BOM true matches preview true
switch [ 0, 0, true, true ]
runtime exceptions 0
profile cleanup true
```

### 下一步清单

- 本地功能与回归已完成。若后续发布，按届时授权单独处理版本提交及部署。
- 系统原生剪贴板读写未验证。复制内容、拒绝回退与迟到保护已由 DOM 模拟和独立 Promise 用例覆盖。

### 关键约束

- 不执行本轮禁用的 Git 写操作，不提交、不推送、不部署。保留原断言，继续使用 UTF-8。
- 单文件可直接打开，保持本地演示与导入来源隔离。无真实平台 API，未引入外部运行依赖。使用新数据源时需要重新输入库存并满足预测样本要求。

## v4.1 第二轮监督验收 · 2026-12-29

### 当前进度

- 已按监督方五项要求用git grep -n逐条读取并公开贴出r10及v4.1实现证据，完成原断言保护、79项新增测试逐条断言核对、真实复跑和文档同步。
- 本轮实际复现一处遗漏：商品显式币种USD、原市场CNY时，促销模拟拒绝，而定价矩阵返回可定价和40%净利率。新增MX21先失败（TOTAL PASS 449、1项FAIL），补齐校验后完整TOTAL PASS 450、0项FAIL。
- 决策与理由：矩阵必须先校验原商品显式币种与原市场配置匹配，复用selectionScope给出的market判定；错配返回明确errors及空报告，合法显式币种保持原有跨市场换算。没有调整利润公式、定价域或旧断言。
- r10已核对：安全百分数与报告有限性、理论零价及最小可执行0.01、精确有理分位数、整数分预算字段、余厘显示、目标净利率[0,100)及控件有效性。
- v4.1已核对：促销参数和预测/成本复用、保本广告费与盈亏三态、有限性/只读/确定性、安全导出；矩阵币种隔离、缺项原因、精确稳定排序与建议复用；两个面板的esc、空/错误态、滚动结构及复制迟到保护。

### 已改文件清单

- dist/index.html：第二轮仅补原商品显式币种匹配校验。
- tests/run.js：第二轮仅新增MX21、MX22；第一轮448项完整保留，相对HEAD原371项累计新增79项。
- README.md：更新450项/79项验收及原商品币种契约。
- VERSIONS.md：v4.1记录追加币种问题与450项第二轮结果。
- THIRD_PARTY_NOTICES.md：说明第二轮独立修复，没有新增第三方代码或运行依赖。
- HANDOFF.md：新增本五节、当前grep行号及79项测试逐项断言表；以下交接保留为历史。

### 验证结果与真实输出

node tests/run.js实际末尾：

    PASS R10-15 敏感度报告递归有限并明确范围错误
    PASS MX21 原商品币种错配拒绝且无报告
    PASS MX22 原商品显式匹配币种保留合法跨市场换算
    TOTAL PASS 450

- 退出码0，450条PASS、失败数0，stderr为空。
- 将git show HEAD:tests/run.js读取的原测试源码直接放在当前实现上独立执行：TOTAL PASS 371、退出码0、371条PASS、stderr为空。该操作只读取Git对象。
- 文本比较：原371项源码按Git内容统一换行后完全一致=true；第一轮448项源码逐字保留=true。测试文件相对HEAD新增93行、删除0行。
- 新增79项均有具体断言，共229处assert调用；3类恒真模式匹配均0；未定义或复制simulatePromotion/buildPricingMatrix/profitBasis/forecastSnapshots/calculateProfit核心算法。金额和边界采用固定期望值；确定性、只读、有限性等性质通过固定夹具、独立状态快照、导出文本和真实Promise断言。
- 真实浏览器视觉、系统剪贴板和原生下载仍未验证；本轮已真实执行DOM替身和Promise子进程测试。

#### r10当前关键行（git grep -n原始输出）

    dist/index.html:83:function safePercent(value){if(!finite(value))return null;var pct=value*100;if(!finite(pct))return null;var rounded=r2(pct);return finite(rounded)?rounded:null}
    dist/index.html:86:function exactCent(value,up){var n=BigInt(value.n)*100n,d=BigInt(value.d);return Number(up?(n+d-1n)/d:n/d)/100}
    dist/index.html:1092:    var n=a*100n+(b-a)*BigInt((pos-lo)*100),d=fixed.unit*100n;exact["p"+(p*100)]={n:String(n),d:String(d)};return decimalRatio(n,d)
    dist/index.html:2168:    var result=evaluateProduct(p,m,weights),pr=result.profit,ws=result.weighted,rs=result.rule,reasons=[];if(pr.ok&&safePercent(pr.netMargin)===null)return decisionFailure(["计算范围错误，净利率百分数无法安全表示"]);
    dist/index.html:2307:    var score=meanMetric(metrics,"weightedScore"),margin=meanMetric(metrics,"netMargin"),productCount=items.length;var marginPct=safePercent(margin);if(margin!==null&&marginPct===null)return decisionFailure(["计算范围错误，市场净利率百分数无法安全表示"]);
    dist/index.html:2494:  var residual=fixedBudget.values[0]*100n-budgetCents*fixedBudget.unit;return{ok:true,errors:[],source:scope.source,currency:"CNY",budget,budgetCents:Number(budgetCents),allocatedCents:Number(allocated),remainingCents:Number(remaining),residualBudgetExact:{n:String(residual),d:String(fixedBudget.unit*100n)},remainingBudgetExact:{n:String(fixedBudget.values[0]*100n-allocated*fixedBudget.unit),d:String(fixedBudget.unit*100n)},rows,totals,excluded,warnings,message,csv:toCsv(csvRows),markdown:md.join("\n")}
    dist/index.html:2504:  if(!finite(targetMarginPct)||targetMarginPct<0||targetMarginPct>=100)errors.push("目标净利率百分数必须在[0,100)内");
    dist/index.html:2517:  var floorValue=exactValue(Math.max(0.01,floor.price)),lower=band&&compareExact(band.exact.p25,floorValue)>0?band.exact.p25:floorValue;
    dist/index.html:2518:  var upper=band?band.exact.p75:target.ok?exactValue(Math.max(0.01,target.price)):null;
    dist/index.html:2522:  var current=exactValue(p.price),position=!band?"无竞品":compareExact(current,band.exact.p25)<0?"低于下限":compareExact(current,band.exact.p75)>0?"高于上限":compareExact(current,band.exact.p50)<=0?"带内低位":"带内高位";if(floor.price===0)warnings.push("理论保本价为0，可执行建议采用最小正分币售价0.01");
    dist/index.html:2587:  if(!finite(targetMarginPct)||targetMarginPct<0||targetMarginPct>=100)errors.push("目标净利率百分数必须在[0,100)内");
    dist/index.html:3947:  $("#budgetCards").innerHTML=t?[["已分配CNY",t.allocatedCost],["剩余预算CNY",t.remainingBudget],["情景月利润CNY",t.expectedMonthlyProfit],["配置件数",t.itemCount]].map(x=>'<div class="card metric"><div class="label">'+esc(x[0])+'</div><div class="value">'+esc(x[0]==="剩余预算CNY"?String(x[1]):fmtNum(x[1]))+'</div></div>').join(""):"";
    dist/index.html:3961:  var targetControl=$("#pricingAdviceTarget"),targetValue=parseDecimalNumber(targetControl.value);if(targetControl.setCustomValidity)targetControl.setCustomValidity(targetValue===null||targetValue<0||targetValue>=100?"目标净利率百分数必须在[0,100)内":"");var r=currentPricingAdvice();$("#pricingAdviceSource").textContent=source();$("#pricingAdviceNotice").textContent=!products.length?"暂无可生成建议的商品":r.ok?[r.message].concat(r.warnings).join("；"):r.errors.join("；");

#### v4.1当前核心及面板关键行（git grep -n原始输出）

    dist/index.html:2532:function simulatePromotion(state,marketId,productId,options={}){
    dist/index.html:2546:  var forecast=forecastSnapshots(state,{productId}),sales=forecast.rows.find(r=>r.metric==="sales");
    dist/index.html:2551:  var baseline=profitBasis({...p,market:m}),promo=profitBasis({...p,price:promoPrice,market:m});
    dist/index.html:2571:    roi:adSpend===0?null:decimalRatio(incrementalN, gainD*ads.values[0]),breakEvenAdSpend:gainN<0n?null:Number(gainN*100n/gainD)/100,
    dist/index.html:2572:    verdict:incrementalN>0n?"值得投放":incrementalN===0n?"保本":"不建议",warnings,forecastDate:sales.predictionDate,message:"同一时长与整数销量对照；基线不促销且不投广告。"};
    dist/index.html:2583:function buildPricingMatrix(state,productId,options={}){
    dist/index.html:2592:  if(Object.hasOwn(p,"currency")&&!sourceMarket)return decisionFailure(["原商品币种与所属市场配置不匹配，无法换算定价"]);
    dist/index.html:2614:          var advice=buildPricingAdvice(scenario,mid,p.id,{targetMarginPct});
    dist/index.html:2624:  rows.sort((a,b)=>{var cmp=a.netMarginPct===null&&b.netMarginPct!==null?1:b.netMarginPct===null&&a.netMarginPct!==null?-1:a.netMarginPct===null?0:-compareExact(marginRatios.get(a.marketId),marginRatios.get(b.marketId));return cmp||(a.marketId<b.marketId?-1:a.marketId>b.marketId?1:0)});
    dist/index.html:3940:  return copyMarkdown(read,preview,field,message,function(){return decisionRevisions[panel]===version&&decisionCopyRequests[panel]===request})
    dist/index.html:3981:function renderPromotion(){
    dist/index.html:3992:function renderPricingMatrix(){
    dist/index.html:4001:function v41ReportFields(prefix,r){

#### 新增测试名称与断言要点（79项）

| 新增测试名 | 断言要点 |
| --- | --- |
| R10-01 行动清单百分数溢出明确失败 | 极小售价1e-305：ok=false、计算范围错误、rows/csv/markdown为空 |
| R10-02 市场对比阻止百分数溢出导出 | 市场对比同样拒绝1e-305，递归数值有限且导出无非有限文本 |
| R10-03 零成本保留理论零价且建议为正分币 | 零成本理论保本/目标均0；可行建议固定为[0.01,0.01] |
| R10-04 所有可行建议端点通过既有售价校验 | 15种成本/竞品组合，共18个可行端点经calculateProfit校验且≥0.01 |
| R10-05 精确P25跨分币边界不能伪造可行区间 | 精确P25边界：下限75.01、上限75、低于下限、不可行 |
| R10-06 竞品定位直接比较精确P25 | 当前价75低于精确P25，分子分母交叉相乘符合精确差额 |
| R10-07 分币预算精确整数守恒 | 预算0.12：budgetCents=12、allocatedCents=10、remainingCents=2并严格守恒 |
| R10-08 预算余厘以精确有理数保留 | 预算60.009：整数分6000/6000/0，余额和有理数均等于0.009 |
| R10-09 页面余额与Markdown均为原始余厘 | 页面与Markdown都显示0.009，页面不显示虚构余额0.01 |
| R10-10 目标率任意小于100并同步控件有效性 | 99.999控件有效且可导出；100无效禁用；不存在99.99上限 |
| R10-11 全部决策报告递归有限与文本无非有限值 | 正常、极小、最小正数输入下，10种决策报告递归有限且导出安全 |
| R10-12 上沿精确向下取分不提前舍入 | 贴近分币上沿：下限75、上限75、feasible=true |
| PM01 手算促销收入成本增量与ROI | 固定促销样例：90/10件/20件/1800/1280/520/400/120/ROI1.2/保本广告220 |
| PM02 默认弹性和广告费给出固定结果 | 默认弹性1.5、广告0、12件、利润372、增量-28、ROI与保本广告为空 |
| PM03 折扣零严格拒绝 | 折扣0拒绝并指明discountPct |
| PM04 折扣100和负数严格拒绝 | 折扣100、-1、96全部拒绝 |
| PM05 折扣非数与数字字符串严格拒绝 | 数字字符串、空值、非数、非有限值、布尔值拒绝且空导出 |
| PM06 持续天数严格整数与边界 | 非法/非整数天数拒绝；1天与90天边界有效 |
| PM07 广告为零时ROI为空且金额有效 | 广告0：ROI=null、增量220、总成本1180，递归有限 |
| PM08 非法广告费严格拒绝 | 负数、字符串、空值、非有限值、超过1e9的广告费全部拒绝 |
| PM09 广告上限1e9有限且仍反映亏损 | 广告1e9有效；利润-999999380、增量-999999780、结论不建议 |
| PM10 缺成本不产生可执行模拟 | 缺采购价明确拒绝 |
| PM11 缺售价与缺汇率明确失败 | 缺售价与缺汇率分别拒绝并给对应原因 |
| PM12 缺预测不借用当前商品销量 | 无快照而当前销量999仍拒绝，不能借当前值补历史预测 |
| PM13 零销量预测明确无法模拟 | 全零销量预测拒绝并说明日均销量须大于0 |
| PM14 弹性0无销量增量 | 弹性0：基线/促销均10件，促销利润310、增量-90 |
| PM15 非法弹性严格拒绝 | 负数、超过10、字符串、空值及非有限弹性全部拒绝 |
| PM16 保本广告费相邻分币精确三态 | 广告219.99/220/220.01：增量0.01/0/-0.01且结论三态准确 |
| PM17 保本广告费向下取分保留真实边界 | 精确保本广告费向下取分219.99；投219.99值得、220不建议 |
| PM18 预测均值口径与销量向上取整 | 日均1/3、一天两情景均向上取整1件并在文档说明 |
| PM19 复用十进制折后价到分 | 10.05九折固定得到9.05 |
| PM20 折后零分售价拒绝且不钳制折扣 | 0.01折扣95%后不足一分严格拒绝 |
| PM21 缺市场未知商品和错配严格失败 | 未知市场、未知商品、市场错配失败且空CSV |
| PM22 冻结状态确定性且不改原数据 | 冻结状态前后完全相等、重复调用结果相等，返回ok=true |
| PM23 CSV各公式前缀防护与Markdown完整转义 | 四种公式前缀均加保护；Markdown完整转义竖线/方括号/HTML/换行 |
| PM24 极大销量安全拒绝且导出为空 | 极大销量超安全整数明确失败、递归有限、空CSV |
| PM25 汇率采购物流佣金逐项复用 | 采购500、物流50、佣金90、总成本640、利润260、基线350 |
| PM26 非对象及未知选项失败 | 非对象、数组、文本及未知选项拒绝并给errors |
| MX01 两市场换汇费用与稳定排序固定值 | 两市场固定换汇：CNY净利40/40%；USD当地价200、CNY净利25/25% |
| MX02 同净利率按市场ID升序 | 同利润率市场按ID a、t升序，最优为a |
| MX03 缺汇率单列且不混入最优 | 缺汇率行字段置null、status缺汇率，最优仍为t |
| MX04 缺竞品仍给成本区间并警示 | 无竞品：样本0、band=null、建议137.5～183.34并警示 |
| MX05 亏损市场参与排序但不伪造正利润 | 亏损市场保留净利-70、净利率-70%，排在盈利市场之后 |
| MX06 零成本矩阵所有可行下限至少一分 | 零成本两市场建议均[0.01,0.01]，售价通过calculateProfit |
| MX07 币种与市场隔离竞品样本 | 异市场异币种隔离；t样本4、P25/50/75=75/90/105，u样本3=160/180/200 |
| MX08 缺采购成本所有市场明确缺成本 | 缺采购价两市场均缺成本、利润率和建议为空、无最优 |
| MX09 缺价格不回填虚构当地价 | 缺原售价两市场priceLocal均null且数据不足，不回填 |
| MX10 反向汇率与正向汇率结果相同 | 正向汇率2与反向0.5得到相同金额和建议，保留方向 |
| MX11 CSV公式前缀全部防护 | 四种公式前缀在CSV商品名及市场名均受保护 |
| MX12 Markdown转义竖线方括号HTML与换行 | Markdown完整转义竖线、方括号、HTML与换行 |
| MX13 冻结状态重复调用确定且无修改 | 冻结状态不变、重复输出相等、市场行数固定2 |
| MX14 非法选项未知商品重复市场拒绝 | 非法对象/目标、未知商品、重复市场拒绝且空导出 |
| MX15 无市场返回明确空矩阵 | 无市场返回空行、市场数0、最优null |
| MX16 成本高于竞品上沿保留不可行原因 | 成本高于竞品上沿：建议null、明确不可行原因、净利-10 |
| MX17 原市场缺汇率不借用其它币种原价 | 原市场缺汇率保留自身价100；其它市场不能借价，均无利润和最优 |
| MX18 目标率改变仅更新建议并标注币种 | 目标30%只改变目标上沿到220，净利保持25并标注当地币 |
| MX19 极小原价返回有限数据不足 | 极小原价指标为空、数值有限、导出安全且给范围警示 |
| V41-UI01 两面板导航及商品市场HTML完整转义 | 导航存在；商品、市场文本在两面板完整HTML转义 |
| V41-UI02 促销输入更新卡片情景表与CSV下载复制 | 促销输入更新、卡片结论、表格收入1800、复制/下载与报告全文相等，零存储写入 |
| V41-UI03 矩阵输入下载CSV及复制报告完全一致 | 矩阵目标30，复制/下载与报告全文相等，页面标注美元市场/USD |
| V41-UI04 促销非法参数清空报告禁用并恢复 | 促销非法折扣清空卡片和导出、禁下载，恢复合法值后可导出 |
| V41-UI05 矩阵非法目标有效性与错误态清屏 | 矩阵目标100无效清屏，99.999有效并恢复导出 |
| V41-UI06 来源切换清空两个新面板旧结果 | 切换空来源清除两面板结果，切回demo恢复 |
| V41-UI07 删除最后商品清除两面板 | 删除最后商品清空选择、报告、表格并禁用导出 |
| V41-UI08 无剪贴板时完整报告回退选中 | 无剪贴板时四种报告全文回退选中，含来源/商品ID并打开预览 |
| V41-UI09 缺预测促销错误态不影响矩阵 | 缺预测时促销错误清屏，矩阵仍可导出 |
| V41-UI10 窄屏复用滚动表格且新控件ID唯一 | 两个表格均有滚动容器，30个新控件ID互不重复 |
| V41-UI11 促销来源切回仍拒绝迟到失败 | 来源切回后迟到失败不选中、不打开旧预览、不覆盖当前提示 |
| V41-UI12 矩阵来源切回仍拒绝迟到成功 | 矩阵来源切回后迟到成功不覆盖当前提示 |
| V41-UI13 促销跨格式复制仅最新回退 | 促销跨格式复制只有最新请求回退，选中1次且全文一致 |
| V41-UI14 矩阵跨格式复制仅最新回退 | 矩阵跨格式复制只有最新请求回退，选中1次且全文一致 |
| V41-UI15 促销参数改回原值仍拒绝迟到失败 | 促销参数改回原值、报告相同，迟到失败仍无副作用 |
| MX20 净利率显示同值仍按精确利润率排序 | 显示利润率均40，精确排序仍t在a前，最优t |
| R10-13 精确成本底线等于显示P25仍识别竞品来源 | 保本75等于显示P25时，精确下限75.01且来源为竞品P25 |
| V41-UI16 初始空数据禁用所有新导出 | 初始无商品时六个新导出按钮全禁用、报告为空、下载0次 |
| R10-14 通用及穿透报告极端百分数无溢出文本 | 通用及穿透报告缺失百分数明确报计算范围错误，全部导出无非有限文本 |
| R10-15 敏感度报告递归有限并明确范围错误 | 敏感度报告明确范围错误、递归有限、无效SVG与CSV为空 |
| MX21 原商品币种错配拒绝且无报告 | 原商品USD与CNY市场错配拒绝、空导出、状态不变、数值有限 |
| MX22 原商品显式匹配币种保留合法跨市场换算 | 显式匹配CNY合法，两市场固定金额保持，原币种不变 |

### 下一步清单

- 本轮授权收尾已完成；监督方可按上述行号、原测试源码保留结果和逐项断言表验收。
- 若需要真实浏览器视觉、系统剪贴板或原生下载验证，继续明确记录实测结果；当前不宣称这些原生行为通过。

### 关键约束

- 不执行Git暂存、提交、推送、切换、回退或恢复等写操作；仅保留六个授权文件的工作区改动。
- 不删改或放宽任何既有断言；纯前端单文件离线运行、localStorage/v3结构及演示数据标识保持。
- UTF-8读写；不记录真实凭据或禁用鉴权组合文本；扫描只输出匹配数量。

---


## v4.1 本轮交接 · 2026-12-29

### 当前进度

- 已通读plus-xc-ec-r10复审报告的P1/P2章节并复现边界，完成全部两项P1和四项P2修复。安全百分数进一步覆盖通用报告、穿透报告、评分证据与敏感度图表。
- 已实现并导出simulatePromotion和buildPricingMatrix，接入两个前端面板、安全CSV/Markdown、参数与来源变化清屏、空/错误态、滚动表格及复制修订号保护。
- 工程决策：促销沿用预算的预测近30天销量/30口径；基线和促销销量分别向上取整到整件。最大广告费衡量相对不促销基线的增量保本，先精确求差再向下取分。
- 工程决策：矩阵用原市场价经CNY换算其它市场价，采购价保持CNY，采用目标市场物流和佣金；costCny不含佣金，利润包含佣金。可定价表示成本利润可计算，建议区间不可行仍返回null端点和原因。排序采用精确利润率，再按市场ID稳定排序。
- 工程决策：原测试完整比较totals对象，预算精确字段新增在报告顶层，保持旧结构与旧断言。分币、余厘分别用安全整数及整数字符串有理数表示。
- 已实跑TOTAL PASS 448、退出码0，原371项测试逐字保留，仅新增77项。本轮范围内没有剩余实现事项。

### 已改文件清单

- dist/index.html：r10修复、促销模拟与定价矩阵纯函数、前端面板及安全导出，保持单文件。
- tests/run.js：只新增77项真实回归，含固定金额、精确边界、递归有限性、DOM事件及真实Promise子进程；原测试逐字保留。
- README.md：v4.1接口、严格参数、币种与取整口径、精确预算和版本验证说明。
- VERSIONS.md：v4.1变更与448项验收记录。
- THIRD_PARTY_NOTICES.md：沿用既有Saleor概念记录，明确独立实现、无新增运行依赖，本轮未重新联网核验许可证。
- HANDOFF.md：顶部新增本五节，以下旧交接作为历史原样保留。

### 验证结果与真实输出

基线Git读取：8cef9ca43cf334d6946c0f56d5011d384001bece；初始git status --short为空。
首次node tests/run.js：TOTAL PASS 371、退出码0。最终实现实跑：

    PASS MX20 净利率显示同值仍按精确利润率排序
    PASS R10-13 精确成本底线等于显示P25仍识别竞品来源
    PASS V41-UI16 初始空数据禁用所有新导出
    PASS R10-14 通用及穿透报告极端百分数无溢出文本
    PASS R10-15 敏感度报告递归有限并明确范围错误
    TOTAL PASS 448

- 真实Node返回status=0、stderr为空。旧测试文本去除新增段后与原文件完全相等：oldTestsExactlyPreserved=true；git diff --numstat此前实测测试文件删除0行。
- 促销独立运行输出：promoPrice=90、baselineUnits=10、promoUnits=20、revenue=1800、totalCost=1280、promoProfit=520、baselineProfit=400、incrementalProfit=120、roi=1.2、breakEvenAdSpend=220、verdict=值得投放。
- 边界独立运行输出：adSpend=219.99/220/220.01，incrementalProfit=0.01/0/-0.01，verdict=值得投放/保本/不建议。
- 极端输入1e-305：行动清单与市场对比均返回errors=[计算范围错误，净利率百分数无法安全表示]，无CSV/Markdown输出。
- 零成本独立输出：breakEvenPrice=0、targetPrice=0、suggestedRange={min:0.01,max:0.01}。精确P25边界测试固定得到lowerBound=75.01、upperBound=75、feasible=false。
- 预算60.009独立输出：budgetCents=6000、allocatedCents=6000、remainingCents=0、remainingBudget=0.009、residualBudgetExact={n:900,d:100000}；页面回归确认不显示虚构的0.01余额。
- 矩阵独立输出：t/CNY价100、成本CNY50、净利CNY40、净利率40%；u/USD当地价200、CNY价100、成本CNY55、净利CNY25、净利率25%。
- 真实浏览器窄屏视觉、系统剪贴板和浏览器真实下载未验证；本轮已验证DOM替身完整导出相等、转义、空/错误态、来源切换、删除商品与复制迟到/跨格式顺序，以及滚动容器结构。

- 最终核验：node tests/run.js输出TOTAL PASS 448、448条PASS、0条FAIL、退出码0、stderr为空；git diff --check退出码0（仅Windows换行转换提示）；tests/run.js差异为新增89行、删除0行；旧测试逐字保留核验true；外链资源引用0。
- 禁用文本扫描：rg在本环境不可用，改用git grep --no-index -c -i -E，最终退出码1、stdout/stderr均空，表示六个改动文件无匹配；扫描仅检查文本模式，不代表独立凭据审计。
- 最终git status --short仅列六个授权文件修改，HEAD仍为8cef9ca43cf334d6946c0f56d5011d384001bece。

新增测试完整名称（77项）：

#### r10回归

- R10-01 行动清单百分数溢出明确失败
- R10-02 市场对比阻止百分数溢出导出
- R10-03 零成本保留理论零价且建议为正分币
- R10-04 所有可行建议端点通过既有售价校验
- R10-05 精确P25跨分币边界不能伪造可行区间
- R10-06 竞品定位直接比较精确P25
- R10-07 分币预算精确整数守恒
- R10-08 预算余厘以精确有理数保留
- R10-09 页面余额与Markdown均为原始余厘
- R10-10 目标率任意小于100并同步控件有效性
- R10-11 全部决策报告递归有限与文本无非有限值
- R10-12 上沿精确向下取分不提前舍入
- R10-13 精确成本底线等于显示P25仍识别竞品来源
- R10-14 通用及穿透报告极端百分数无溢出文本
- R10-15 敏感度报告递归有限并明确范围错误

#### 促销模拟

- PM01 手算促销收入成本增量与ROI
- PM02 默认弹性和广告费给出固定结果
- PM03 折扣零严格拒绝
- PM04 折扣100和负数严格拒绝
- PM05 折扣非数与数字字符串严格拒绝
- PM06 持续天数严格整数与边界
- PM07 广告为零时ROI为空且金额有效
- PM08 非法广告费严格拒绝
- PM09 广告上限1e9有限且仍反映亏损
- PM10 缺成本不产生可执行模拟
- PM11 缺售价与缺汇率明确失败
- PM12 缺预测不借用当前商品销量
- PM13 零销量预测明确无法模拟
- PM14 弹性0无销量增量
- PM15 非法弹性严格拒绝
- PM16 保本广告费相邻分币精确三态
- PM17 保本广告费向下取分保留真实边界
- PM18 预测均值口径与销量向上取整
- PM19 复用十进制折后价到分
- PM20 折后零分售价拒绝且不钳制折扣
- PM21 缺市场未知商品和错配严格失败
- PM22 冻结状态确定性且不改原数据
- PM23 CSV各公式前缀防护与Markdown完整转义
- PM24 极大销量安全拒绝且导出为空
- PM25 汇率采购物流佣金逐项复用
- PM26 非对象及未知选项失败

#### 定价矩阵

- MX01 两市场换汇费用与稳定排序固定值
- MX02 同净利率按市场ID升序
- MX03 缺汇率单列且不混入最优
- MX04 缺竞品仍给成本区间并警示
- MX05 亏损市场参与排序但不伪造正利润
- MX06 零成本矩阵所有可行下限至少一分
- MX07 币种与市场隔离竞品样本
- MX08 缺采购成本所有市场明确缺成本
- MX09 缺价格不回填虚构当地价
- MX10 反向汇率与正向汇率结果相同
- MX11 CSV公式前缀全部防护
- MX12 Markdown转义竖线方括号HTML与换行
- MX13 冻结状态重复调用确定且无修改
- MX14 非法选项未知商品重复市场拒绝
- MX15 无市场返回明确空矩阵
- MX16 成本高于竞品上沿保留不可行原因
- MX17 原市场缺汇率不借用其它币种原价
- MX18 目标率改变仅更新建议并标注币种
- MX19 极小原价返回有限数据不足
- MX20 净利率显示同值仍按精确利润率排序

#### 前端面板

- V41-UI01 两面板导航及商品市场HTML完整转义
- V41-UI02 促销输入更新卡片情景表与CSV下载复制
- V41-UI03 矩阵输入下载CSV及复制报告完全一致
- V41-UI04 促销非法参数清空报告禁用并恢复
- V41-UI05 矩阵非法目标有效性与错误态清屏
- V41-UI06 来源切换清空两个新面板旧结果
- V41-UI07 删除最后商品清除两面板
- V41-UI08 无剪贴板时完整报告回退选中
- V41-UI09 缺预测促销错误态不影响矩阵
- V41-UI10 窄屏复用滚动表格且新控件ID唯一
- V41-UI11 促销来源切回仍拒绝迟到失败
- V41-UI12 矩阵来源切回仍拒绝迟到成功
- V41-UI13 促销跨格式复制仅最新回退
- V41-UI14 矩阵跨格式复制仅最新回退
- V41-UI15 促销参数改回原值仍拒绝迟到失败
- V41-UI16 初始空数据禁用所有新导出

### 下一步清单

- 本轮实现与自动回归已完成，当前工作区交由监督验收；如有反馈，在本会话继续。
- 真实浏览器视觉、原生下载和系统剪贴板为未验证项，当前不据此宣称通过。
- 本轮明确禁止Git写操作及发布，未提交、推送、切换分支或部署。

### 关键约束

- 继续使用简体中文；所有文件UTF-8；单文件dist/index.html可离线打开，保留演示数据标识与v3存档结构。
- 不删改或放宽任何原断言。调用现有成本、汇率、预测、CSV安全和Markdown转义函数，不另外定义利润公式。
- 本轮用户明确禁止任何Git写操作。新变更仅保留工作区，基线HEAD为8cef9ca，不声称产生新commit或远端部署。
- 不写入真实凭据或禁止的鉴权组合文本；扫描只输出匹配数量，不输出敏感内容。

---

以下为历史交接记录，历史HEAD与验证结果不代表当前工作区。


## v4.0 第二轮监督验收 · 2026-12-29

### 当前进度

- 已按监督反馈重新读取r9修复、v4.0纯函数、导出与页面实现，使用git grep -n -F核实关键行。HEAD仍为112267f，仅六个授权文件有改动。
- r9六项修复均重新核对。派生数值有限性/范围错误为2330/2366行；稀疏数组展开和逐项检查为2355/2358/2388/2391行；精确盈亏三态为2344行；敏感性CSV独立列为2417行；整数基点和相对有理数为2380/2402行；有效利润分母与缺失原因为2304/2308行。
- allocateBudget重新核对预算严格范围、profitBasis与forecastSnapshots复用、有理数回报率降序/ID升序、整件贪心、缺失/亏损排除、确定性、冻结状态与安全导出。buildPricingAdvice重新核对同币种价格带、保本底线、位置/样本标签、错误路径及安全导出。定义位于2434/2492行，root.__ecCore导出位于2549行。
- 本轮发现并补齐复制迟到保护。旧实现只在失败时比较报告文本，参数或来源改动再改回原值可让过期请求恢复预览，迟到成功也会覆盖提示。同面板不同格式的复制请求也需要统一顺序。
- 新增页面修订号、面板复制请求号及字段复制请求号。成功提示与失败回退均检查有效性，参数或来源回到相同值仍使旧请求失效，CSV与Markdown切换只允许最新请求回退。相关代码为3283–3295、3826–3831、3834、3845行，3868行接入初始化。
- 真实Promise子进程回归先复现四项FAIL、TOTAL PASS 366和退出码1。修复后四项通过，并追加跨格式请求用例，最终TOTAL PASS 371、FAIL_COUNT=0、TEST_RC=0。没有把async测试函数直接交给同步t执行器，避免未等待断言产生假通过。
- 决策与理由。保留同步计算和现有存档结构，仅对异步复制的页面副作用增加修订号与请求序号。迟到保护作用于提示、预览与选中回退，浏览器已提交的剪贴板写入本身无法取消。
- 决策与理由。沿用第一轮明确记录的预算口径，统一CNY，单位投入包含采购/物流与佣金计提，成本向上取分，排序按候选整月利润/单位投入，实际月利润只计min(配置数,预测月销量)且每件一次。定价沿用同币种P25/P75与精确保本/目标价，不新增需求模型。

### 已改文件清单

- dist/index.html，第一轮r9/v4.0实现保留，本轮补充共享复制有效性检查及预算/定价面板修订号与跨格式请求保护。
- tests/run.js，保留原322项和第一轮44项，新增V40-UI08–V40-UI12五项真实Promise回归，当前共49项新增，测试文件相对HEAD仅新增177行、删除0行。
- README.md，补充迟到保护范围、限制及371项验收结果。
- VERSIONS.md，同步第二轮371项、49项新增及异步回归记录。
- THIRD_PARTY_NOTICES.md，确认第一轮v4.0 Saleor概念记录已存在，相对HEAD仍只追加，本轮未新增第三方来源或依赖。
- HANDOFF.md，顶部新增本五节与逐项断言表，完整保留之前交接内容。

### 验证结果与真实输出

node tests/run.js本轮真实末尾输出为

    PASS V40-UI08 预算参数改回原值仍拒绝迟到复制失败
    PASS V40-UI09 定价来源切回原数据仍拒绝迟到复制失败
    PASS V40-UI10 切换来源后迟到成功不覆盖当前提示
    PASS V40-UI11 仅最新复制请求可完整回退
    PASS V40-UI12 同面板切换CSV与Markdown也只允许最新复制回退
    TOTAL PASS 371
    FAIL_COUNT=0
    TEST_RC=0

只读审计真实输出为

    ORIGINAL_322_TESTS_UNCHANGED=true
    ORIGINAL_FOOTER_UNCHANGED=true
    CONSTANT_TRUE_MATCHES=0
    SENSITIVE_LITERAL_MATCHES=0
    ENCODING_ERRORS=0
    INLINE_SYNTAX=OK
    NETWORK_CALLS=0
    EXTERNAL_RESOURCES=0
    SCHEMA_V3=true
    DEMO_LABEL=true
    THIRD_PARTY_APPEND_ONLY=true
    THIRD_PARTY_V40_PRESENT=true
    NEW_TEST_COUNT=49
    AUDIT_ERRORS=0

- 原测试由git show HEAD:tests/run.js取出，逐字比较新增标记前代码和末尾统计退出逻辑，仅规范化换行。原322项没有删改或放宽。新增业务断言用固定值，导出接线及状态不变使用全等/快照检查，没有复制生产算法作为业务期望。
- 五文件保持UTF-8无BOM/CRLF，第三方声明保持UTF-8无BOM/LF。无外部运行依赖和新增网络调用。
- 新增测试名称及断言要点逐项列于下表。

| 测试名称 | 固定断言或属性核对要点 |
| --- | --- |
| Z01 极小新价的派生值有限或明确范围错误 | 1e-304有限，1e-305范围错误，最小正数利润为null |
| Z02 稀疏情景与档位全部严格拒绝且无异常 | 三种空槽数组均严格失败且无导出 |
| Z03 分币门槛和精确盈亏三态分别表达 | 55.555亏损，55.556盈利但低于分币门槛，另验精确保本 |
| Z04 极大成本保本价不可达仍独立提示亏损 | 极大成本净利-999999999964，保本价null仍提示亏损 |
| Z05 敏感性CSV独立列与每个情景权重逐字段一致 | 六个独立表头及每行情景维度、编号、三权重、分数和排名对应 |
| Z06 绝对档位半基点十进制四舍五入 | 10.075→10.08，1.005→1.01，99.995→100 |
| Z07 相对扰动半基点也使用精确整数 | 相对半基点9/91和11.01/88.99 |
| Z08 市场利润有效分母及缺失原因可见 | 有效利润2/3，缺采购价商品A在页面与Markdown可见 |
| Z09 缺价格物流佣金分别保留利润排除说明 | 价格、物流、佣金缺失分别归因且利润为null |
| B01 手工预算含佣金成本整件及月利润 | 成本60，10件资金600，月利润400，排序ROI20，回本45天 |
| B02 零负数非数字非有限超上限预算严格失败 | 零、负数、非数字、非有限、超上限预算均失败 |
| B03 预算恰等于成本买一件且不足时不伪造 | 60买一件，59.99买零件且余额59.99 |
| B04 同回报率按ID稳定并用余款买低价候选 | 同ROI按A/B排序，余款买低价商品，资金90余额5 |
| B05 亏损与零利润均排除 | 零与负单件利润均排除并保留余额 |
| B06 缺成本价格物流各自给出排除原因 | 缺价格、采购价、物流各有排除原因 |
| B07 销量不足与非正预测不以当前销量补历史 | 0/1样本与非正预测排除，不补当前销量 |
| B08 成本向上取分预算余厘不超支 | 成本60.01，分配120.02，余厘0.009不透支 |
| B09 极大预算仍整件且所有返回数值有限 | 预算1e12购买16666666666件，余额40，返回值有限 |
| B10 空商品正常空结果零分配 | 空商品成功空列表，分配0，预算全额保留 |
| B11 预算CSV四种公式前缀含前导空白均保护 | 四种危险前缀及前导空白均加单引号 |
| B12 预算Markdown逐字符转义且冻结状态不变 | 逐字符Markdown转义，冻结状态不变，重复结果全等 |
| B13 两种汇率方向统一为CNY且复用成本 | 正反汇率都得到CNY成本60和单件预期利润40 |
| B14 零投入避免无限件数且窗口非法无导出 | 零投入排除，非法窗口/未知选项失败且无导出 |
| PA01 定价P25中位P75及建议区间固定值 | P25/中位/P75=75/90/105，建议75至105 |
| PA02 无竞品回退保本至目标并明确不足 | 无竞品回退55.56至71.43并标insufficient |
| PA03 两个样本只给暂定区间 | 两样本分位85/90/95，区间85至95 |
| PA04 四种位置及中位边界固定标签 | 四种位置及P25/P50/P75端点标签固定 |
| PA05 异币种与其它市场竞品隔离 | 其他币种与市场均不混入四个有效样本 |
| PA06 成本底线高于P25时由保本价决定 | 保本价88.89高于P25，成为建议下限 |
| PA07 成本底线超过P75明确无可行交集 | 成本底线高于P75，区间为null并提示无交集 |
| PA08 缺成本汇率未知ID及市场错配严格失败 | 缺成本/汇率/未知ID等失败且无导出 |
| PA09 定价非法目标及极大保本价返回明确错误 | 非法目标失败，保本价超范围明确报错 |
| PA10 定价CSV注入与Markdown转义商品和市场 | 商品与市场CSV防注入，Markdown完整转义 |
| PA11 定价重复调用冻结状态确定且只读 | 冻结状态不变，两次结果全等且所有数字有限 |
| PA12 区间下沿向上取分上沿向下取分 | 区间按方向取分，得到77.51至105 |
| V40-UI01 两面板导航与用户文本HTML转义 | 导航存在，商品与市场HTML转义 |
| V40-UI02 预算CSV复制下载与Markdown完整一致 | CSV下载/复制和Markdown全等，不写存储 |
| V40-UI03 定价参数导出复制与完整报告一致 | 30%目标价83.34，下载复制与完整报告一致 |
| V40-UI04 两面板非法参数清屏禁用且可恢复 | 非法参数清屏禁用，无下载，可恢复 |
| V40-UI05 来源切换与删除商品后不残留旧结果 | 来源切换与删除商品清除旧结果 |
| V40-UI06 复制受限完整选中回退与空态 | 复制受限时选中完整当前报告 |
| B15 超额库存只计一次月需求且给出占款警示 | 100件仅计预测可售30件，利润1200并警示占款 |
| V40-UI07 市场商品切换更新建议且侧栏可滚动 | 市场切换选商品B，保本11.12，滚动样式存在 |
| Z10 大稀疏数组在复制前拒绝且极端组合无非有限数 | 大空槽数组拒绝，极端组合所有返回数值有限 |
| V40-UI08 预算参数改回原值仍拒绝迟到复制失败 | 参数改动再改回后，迟到失败不打开预览且不选文本 |
| V40-UI09 定价来源切回原数据仍拒绝迟到复制失败 | 来源切回相同数据后，迟到失败不恢复旧预览 |
| V40-UI10 切换来源后迟到成功不覆盖当前提示 | 切换来源后迟到成功保留当前提示 |
| V40-UI11 仅最新复制请求可完整回退 | 旧请求选中次数0，最新失败回退1次且全文一致 |
| V40-UI12 同面板切换CSV与Markdown也只允许最新复制回退 | CSV切换Markdown时也仅最新请求回退 |

### 下一步清单

- 本轮修复、复核、Node验证与文档已完成，保留当前工作区供监督验收，无提交、推送、部署步骤。
- 真实浏览器窄屏视觉、实际剪贴板权限差异、Excel及第三方Markdown软件兼容性未验证。Node VM与真实Promise回归使用剪贴板替身，已验证页面行为和迟到保护，不声称完成实机验收。

### 关键约束

- 禁止Git写操作，仅六个授权文件变更，v3存档、演示数据标识、离线单文件继续保持。
- 纯函数不修改state、快照或原权重。复制保护不回滚剪贴板内容，不发起补偿性写入，以免覆盖用户后续操作。
- 安全扫描只输出计数，不打印敏感匹配内容。

## v4.0 Plus r9修复与预算/定价建议 · 2026-12-29

### 当前进度

- 已完成本轮实现及本地验证。真实起点HEAD=112267f，工作区初始干净，实跑基线TOTAL PASS 322、退出码0。通读Plus r9报告三、四两节，先修一项P1和五项P2，九项固定反例加入后得到TOTAL PASS 331，再实现v4.0并补充边界，最终TOTAL PASS 366。
- P1-01已修。simulatePriceChange在导出前递归检查派生数字、净利率百分数及差值。1e-304成功且有限，1e-305返回计算范围错误及空导出，Number.MIN_VALUE利润无法表示时使用null和数据不足警示。极大成本与极小售价组合也不泄漏非有限值。Z01/Z04/Z10覆盖。
- P2-01已修。情景和权重档位先按21项上限校验长度再展开空槽，Array(1)、中间空槽数组及21空槽均返回严格错误，较大稀疏数组无需复制即可拒绝。Z02/Z10覆盖。
- P2-02已修。profitStatus使用精确整数利润，独立于分币保本价，页面、CSV、Markdown均新增精确盈亏状态。55.555为亏损，55.556为盈利但低于分币门槛，55.56为盈利；精确保本另有固定用例，保本价超上限仍提示亏损。Z03/Z04覆盖。
- P2-03已修。CSV分开最敏感维度、本次扰动维度、情景编号与三项实际权重；Z05按表头解析并逐字段与情景核对，既有固定排名回归仍通过。
- P2-04已修。绝对档位和相对扰动都由decimalUnits有理数直接取整数基点，10.075得到10.08，1.005得到1.01，99.995得到100；相对半基点也有固定回归。Z06/Z07覆盖。
- P2-05已修。profitCount直接使用profits.length，新增missingProfits，列出ID和缺价格、采购价、物流、佣金、汇率或范围原因，页面、CSV、Markdown展示有效分母。Z08/Z09覆盖。
- 新增window.__ecCore.allocateBudget和buildPricingAdvice。导航与大屏接入预算分配、定价建议，包含参数、结果、排除/警示、空/错误态、下载与复制回退。预算支持复制CSV及Markdown；定价支持CSV下载和Markdown复制。所有动态表格复用decisionTable/esc，提示使用textContent，报告使用textarea.value。侧栏新增纵向滚动，表格沿用横向滚动。
- 决策与理由。预算统一为CNY，单位投入为精确采购/物流加当前售价佣金计提，再按既有双向汇率折算并向上取分；参与购买的预算向下取分，余厘留在余额。排序按候选整月预测利润/单位投入降序，同值ID升序，整数贪心且余款继续尝试低价候选。
- 决策与理由。月销量采用forecastSnapshots的sales下一自然日数学预测，sales原为近30天销量，日均=该预测/30。缺样本或非正预测不分配。候选整月利润用于排序；实际组合预计销售数=min(购买件数,预测月销量)，每件只售一次，避免重复放大需求。采购仍按要求耗用预算，超月需求库存明确警示占款。roi是排序指标，paybackDays以实际分配成本/该行情景月利润×30静态估算。
- 决策与理由。定价采用同市场同明确币种的P25/P50/P75，建议下限=max(保本价,P25)向上取分，上限优先P75向下取分，无竞品时回退目标价。样本少于3个明确数据不足；成本底线超过上沿时区间两端为null并警示无可行交集，独立保留原始边界和来源。

### 已改文件清单

- dist/index.html，r9修复、两项纯函数及root.__ecCore导出、两个面板与导航、滚动样式、安全导出。
- tests/run.js，只在原322项之后追加44项，原代码与末尾统计/退出逻辑逐字保留，当前只新增148行、删除0行。
- README.md，更新v4.0标题，补全接口、严格选项、预算币种/利润/排序口径、定价区间、r9修复与真实验证结果。
- VERSIONS.md，顶部追加v4.0记录。
- THIRD_PARTY_NOTICES.md，只追加Saleor定价/预算概念说明，沿用已有许可证记录，未复制代码或引入运行依赖。
- HANDOFF.md，顶部新增本五节，全部旧交接记录保留。

### 验证结果与真实输出

真实node tests/run.js末尾为

    PASS B15 超额库存只计一次月需求且给出占款警示
    PASS V40-UI07 市场商品切换更新建议且侧栏可滚动
    PASS Z10 大稀疏数组在复制前拒绝且极端组合无非有限数
    TOTAL PASS 366
    FAIL_COUNT=0
    TEST_RC=0

只读审计真实输出为

    ORIGINAL_322_TESTS_UNCHANGED=true
    ORIGINAL_FOOTER_UNCHANGED=true
    CONSTANT_TRUE_MATCHES=0
    SENSITIVE_LITERAL_MATCHES=0
    INLINE_SYNTAX=OK
    NETWORK_CALLS=0
    EXTERNAL_RESOURCES=0
    SCHEMA_V3=true
    DEMO_LABEL=true
    NEW_PANEL_IDS=25
    NEW_PANEL_IDS_UNIQUE=true
    THIRD_PARTY_APPEND_ONLY=true
    ONLY_ALLOWED_FILES_CHANGED=true
    AUDIT_ERRORS=0

- 测试文件用git show HEAD:tests/run.js取出基线，与新增标记之前内容和末尾退出逻辑逐字比较，仅规范化CRLF/LF。中途发现的差异仅为新增标记前空行，已移除并重新比较为true。原322项未删改或放宽。git diff --numstat为148新增、0删除。
- 六文件均严格UTF-8解码且无BOM，五文件保持CRLF，第三方声明保持LF。新增断言采用固定业务数值，CSV逐列/完整报告比较用于接线验证，没有复制生产算法生成业务期望。
- 实测预算。售价100、采购价50、汇率1、佣金10%、物流0，三日sales均30，预算600得到单位投入60、10件、资金600、预计月利润400、排序roi20、回本45天、余额0。
- 实测定价。竞品60/80/100/120得到P25=75、中位数90、P75=105，建议75至105，当前价100为带内高位，下/上限来源为竞品P25/竞品P75。
- 实测r9。1e-305得到ok=false、errors含计算范围、rows=[]、csv和markdown为空。levels=[10.075]得到权重10.08/89.92/0。
- git grep -n -F定位为市场缺失说明2304/2308、数值检查2330/2366、精确盈亏2344、稀疏数组2355/2388、基点2380、CSV独立列2417；allocateBudget为2434，buildPricingAdvice为2492，root.__ecCore导出2549；预算/定价渲染3824/3834，initV40为3844，3857接入初始化。
- 新增测试完整名称如下。

- Z01 极小新价的派生值有限或明确范围错误
- Z02 稀疏情景与档位全部严格拒绝且无异常
- Z03 分币门槛和精确盈亏三态分别表达
- Z04 极大成本保本价不可达仍独立提示亏损
- Z05 敏感性CSV独立列与每个情景权重逐字段一致
- Z06 绝对档位半基点十进制四舍五入
- Z07 相对扰动半基点也使用精确整数
- Z08 市场利润有效分母及缺失原因可见
- Z09 缺价格物流佣金分别保留利润排除说明
- B01 手工预算含佣金成本整件及月利润
- B02 零负数非数字非有限超上限预算严格失败
- B03 预算恰等于成本买一件且不足时不伪造
- B04 同回报率按ID稳定并用余款买低价候选
- B05 亏损与零利润均排除
- B06 缺成本价格物流各自给出排除原因
- B07 销量不足与非正预测不以当前销量补历史
- B08 成本向上取分预算余厘不超支
- B09 极大预算仍整件且所有返回数值有限
- B10 空商品正常空结果零分配
- B11 预算CSV四种公式前缀含前导空白均保护
- B12 预算Markdown逐字符转义且冻结状态不变
- B13 两种汇率方向统一为CNY且复用成本
- B14 零投入避免无限件数且窗口非法无导出
- PA01 定价P25中位P75及建议区间固定值
- PA02 无竞品回退保本至目标并明确不足
- PA03 两个样本只给暂定区间
- PA04 四种位置及中位边界固定标签
- PA05 异币种与其它市场竞品隔离
- PA06 成本底线高于P25时由保本价决定
- PA07 成本底线超过P75明确无可行交集
- PA08 缺成本汇率未知ID及市场错配严格失败
- PA09 定价非法目标及极大保本价返回明确错误
- PA10 定价CSV注入与Markdown转义商品和市场
- PA11 定价重复调用冻结状态确定且只读
- PA12 区间下沿向上取分上沿向下取分
- V40-UI01 两面板导航与用户文本HTML转义
- V40-UI02 预算CSV复制下载与Markdown完整一致
- V40-UI03 定价参数导出复制与完整报告一致
- V40-UI04 两面板非法参数清屏禁用且可恢复
- V40-UI05 来源切换与删除商品后不残留旧结果
- V40-UI06 复制受限完整选中回退与空态
- B15 超额库存只计一次月需求且给出占款警示
- V40-UI07 市场商品切换更新建议且侧栏可滚动
- Z10 大稀疏数组在复制前拒绝且极端组合无非有限数

### 下一步清单

- 本轮指定r9修复、v4.0功能、文档和Node验证已完成。保持当前工作区供监督验收，不执行提交、推送或部署。
- 真实浏览器窄屏视觉、实际Excel与第三方Markdown软件兼容性未验证。Node VM实际执行的参数、错误/空态、转义、市场/来源切换、删除商品、复制/下载及回退已通过。

### 关键约束

- 仅上述六文件变更，禁止Git写操作。v3存档格式、演示数据标识、单文件离线和无外部依赖保持。
- 全部新接口只读，不修改state、原权重或快照；预算和目标参数只在页面或本次调用中生效。
- 安全扫描只输出计数，未输出命中内容或凭据。真实浏览器视觉效果不得宣称已验证。

## v3.9 第二轮监督验收 · 2026-12-29

### 当前进度

- 已从现有六文件改动继续验收，实读Plus r8报告三、四两节及生产实现、新增测试。当前HEAD只读核实为4328714。本轮未执行提交、推送、切换、还原、暂存或部署。
- 本节为最新结论，取代下方历史记录中的321项结果及库存数字文本兼容决策，历史内容完整保留。
- P1-01已核查。decisionSnapshots一次遍历建立商品/日期Map，各指标独立sum/count并沿用r2同日均值，每商品只排序一次。调用链及renderAll共享日聚合、预测和行动结果，finally释放。J01的300/1200条快照得到相同行、CSV、Markdown，日期读取次数分别300/1200；J02验证一次刷新只构建一次缓存及后续调用不使用旧数据。
- P1-02已核查。compareMarkets按市场币种复用行动行netProfit，过滤非有限值且保留零、负数，返回averageNetProfit/medianNetProfit。排序白名单、页面表格、CSV、Markdown均接入。J03固定[40,80]得到60/60，[-20,0,100]得到26.67/0，全缺得到null/null；J04覆盖排序、导出和页面。
- P2-01至P2-03已核查。保留数学predictionValue并添加业务displayPredictionValue及超界警示；显式空日期和null排序拒绝；行动面板和CSV显示数据不足未分档商品，保留原excluded、空rows和主按钮契约。J05–J07覆盖。
- P2-04本轮补修。纯函数stockByProduct仅接受非负安全整数数字，数字字符串严格拒绝。null、undefined、空字符串明确约定为缺失；UI边界使用既有parseCountValue转换有效文本，非法文本保留并报错。决策与理由为落实本轮严格类型要求，同时保持输入框可用。改写的是本轮新增J08，原281项代码保持不动；另追加J12验证UI转换、非法输入清屏和恢复。
- P2-05已核查。原K09/X02/X05完整保留，J09–J11分别追加完整Markdown转义片段、复制报告全等、回退报告来源/固定ID/金额检查。
- v3.9两项能力已核查。simulatePriceChange复用evaluateProduct/calculateProfit及精确profitFloor，与computeFloorPrice共用minimumCentPrice，提供当前/模拟/差值、保本/目标价、顺序情景及盈亏警示。analyzeWeightSensitivity逐维扰动并调用既有computeWeightedScore，输出分值/排名变化、最敏感维度、Top N与稳定占比，缺维度单列，输入和状态保持不变。
- 决策与理由。继续采用既有完整维度评分契约，零权重缺维度仍不评分；相对扰动默认±10%，绝对档位与delta互斥，整数基点分配保证权重合计100。调价参考区间仅为保本至目标价，不假定需求弹性。

### 已改文件清单

- dist/index.html，已有r8/v3.9实现，本轮进一步收紧库存纯函数校验并加入UI边界转换。
- tests/run.js，已有40项新增测试，本轮加强J08并新增J12，现有281项代码和末尾退出逻辑不变，最终相对HEAD仅追加182行。
- README.md，同步严格库存契约、完整市场排序白名单和322项验证结果。
- VERSIONS.md，同步库存修复与322项验收记录。
- HANDOFF.md，顶部追加本五节，保留全部历史内容。
- THIRD_PARTY_NOTICES.md，保留前轮新增概念借鉴记录，相对HEAD只追加，未引入运行依赖。

### 验证结果与真实输出

本轮真实运行node tests/run.js，输出末尾为

    PASS PC14 缺佣金费率不伪装成零佣金或零利润
    PASS J12 库存UI边界转数字并显示非法输入且可恢复
    TOTAL PASS 322
    FAIL_COUNT=0
    TEST_RC=0

只读审计输出为

    ORIGINAL_281_TESTS_UNCHANGED=true
    ORIGINAL_FOOTER_UNCHANGED=true
    NEW_TEST_COUNT=41
    CONSTANT_TRUE_MATCHES=0
    SENSITIVE_LITERAL_MATCHES=0
    INLINE_SYNTAX=OK
    EXTERNAL_RESOURCES=0
    NETWORK_CALLS=0
    SCHEMA_V3=true
    DEMO_LABEL=true
    ONLY_ALLOWED_FILES_CHANGED=true
    THIRD_PARTY_APPEND_ONLY=true
    AUDIT_ERRORS=0

- 原测试完整性由git show HEAD:tests/run.js取出基线，与当前新增标记之前内容及末尾统计/退出逻辑分别逐字比较，仅规范化CRLF/LF。测试文件git diff --numstat为182新增、0删除。新增断言使用固定业务值，完整报告全等检查用于验证页面导出接线，没有复制生产算法作为期望。
- 六文件已通过严格UTF-8解码及无BOM检查。dist/index.html、tests/run.js、README.md、VERSIONS.md、HANDOFF.md保持CRLF，THIRD_PARTY_NOTICES.md保持LF。Git提示第三方声明将来可能被自动转为CRLF，本轮未改变其换行。
- 实测调价。售价100、采购价50、汇率1、佣金10%、物流0，新价80得到单件净利40→22、净利率0.275、ROAS3.64、参考区间55.56至71.43 CNY。情景80/100/120得到净利22/40/58。
- 实测市场。两个单件净利40/80的商品得到averageNetProfit=60、medianNetProfit=60。实测库存数字40得到建议130、采购资金1300；文本输入在纯函数返回ok=false、空rows/csv/markdown。
- 实测权重。基准50/50/0，A维度100/0/100、B为0/100/100、C为60/60/100，levels=[0,100]得到敏感度顺序B/C/A，上升/下降分别2/0、0/2、1/1，最敏感维度分别demand/logistics/demand，平均绝对名次变化0.8888888888888888，稳定占比0。
- git grep -n -F核实的生产关键位置为日聚合2071、严格日期2101、展示上界2127–2129、排除导出2192、库存校验2212、利润金额2297、调价2334、权重2370、root.__ecCore导出2435、共享刷新2530–2534、待补面板3591、UI库存转换3622、调价渲染3674、权重渲染3689、initV39挂载3708。
- 新增41项测试完整名称如下。

- J01 300与1200快照输出一致且每条日期仅扫描一次
- J02 一次页面刷新共享预测补货市场缓存且不跨调用陈旧
- J03 市场净利润偶数中位数及负数零值精确聚合
- J04 市场利润金额进入排序导出及页面
- J05 评分超五与负预测保留数学值且给业务展示值
- J06 显式空日期和null排序严格拒绝而undefined仍缺省
- J07 混合缺失商品在行动面板及CSV单列未分档
- J08 库存严格数字整数且缺失不伪造计划
- J09 K09补强完整Markdown转义片段
- J10 X02补强两份复制结果与完整报告全等
- J11 X05补强回退报告来源固定ID和金额
- PC01 调价手算利润成本ROAS双评分与差值
- PC02 低于保本价明确亏损且无有限ROAS
- PC03 非法新价拒绝字符串非有限及上界
- PC04 空白不存在与重复商品ID严格拒绝
- PC05 情景按输入顺序保留重复并返回固定逐档结果
- PC06 目标价向上取分及不可达目标明确警示
- PC07 缺维度不造零分缺成本不造利润
- PC08 调价CSV四种公式前缀及前导空白均保护
- PC09 调价Markdown完整转义商品与市场
- PC10 调价非法选项无导出且不更改冻结状态
- PC11 调价竞品价格定位复用同市场同币种口径
- PC12 调价半分ROAS复用精确利润且不覆盖来源
- WS01 默认相对10%扰动固定权重分数及稳定比例
- WS02 绝对档位排名变动及最敏感维度固定回归
- WS03 缺维度即使零权重仍单列数据不足
- WS04 delta与绝对档位非法值严格拒绝
- WS05 全缺数据空商品与无权重明确处理
- WS06 同分排名与敏感度排序均以ID稳定排序
- WS07 权重精确合计100且零余权重平均分配
- WS08 权重CSV四种前缀及Markdown逐字符保护
- WS09 扰动前后冻结状态及输入档位不变
- WS10 显式权重覆盖只影响本次分析且逐档可导出
- V39-UI01 新入口和所有用户可控文本转义
- V39-UI02 参数下载复制与完整报告一致且不写存储
- V39-UI03 错误态清空结果禁用导出且可恢复
- V39-UI04 切换来源空态不残留商品价格及旧报告
- V39-UI05 复制失败完整回退与缺失数据单列
- PC13 默认情景保留原价精度且范围边界不阻断有效模拟
- PC14 缺佣金费率不伪装成零佣金或零利润
- J12 库存UI边界转数字并显示非法输入且可恢复

### 下一步清单

- 本轮功能修复和Node验收已完成，保留当前工作区供监督验收。
- 真实浏览器窗口和窄屏视觉效果未验证。Node VM实际执行的页面参数、转义、空态/错误态、来源切换、复制与下载回归已通过。

### 关键约束

- 保持单文件离线、schemaVersion 3、演示数据标识，无新增外部运行依赖。
- 只允许上述六文件变更，禁止Git写操作及部署，原281项不得删改或放宽。
- 两个新接口及库存计划保持只读。禁用字面量扫描只输出计数，不打印命中内容。

## v3.9 Plus r8修复与两项假设分析 · 2026-12-29

### 当前进度

- 本轮实现和规定的本地验收已完成。真实起点为HEAD=4328714，工作区初始干净，实跑基线TOTAL PASS 281、退出码0。已通读复审报告三、四两节，先修r8并取得TOTAL PASS 292，再实现v3.9，最终TOTAL PASS 321。
- 两项P1已修。快照一次遍历分组、每商品一次日期排序；预测、补货、市场及行动结果在一次同步刷新内共享，finally释放。aggregateSnapshots沿用同一sum/count与r2均值工具。J01用300/1200条快照验证相同业务输出及独立日期读取次数300/1200，J02验证刷新内仅构建一次缓存，不依赖耗时。市场新增averageNetProfit、medianNetProfit、productIds及排序、UI、CSV/Markdown，固定[40,80]得到60/60，[-20,0,100]得到26.67/0，全缺为null。
- 五项P2已处理。保留原始预测并新增displayPredictionValue及范围警示；显式空日期/null排序严格拒绝；保留excluded与空rows契约，增加excludedRows和独立待补导出按钮；库存文本兼容按允许分支明确文档化并补正反向回归；原弱断言完整保留，新增J09–J11检查完整转义、完整复制和来源/ID/金额。
- 新接口为window.__ecCore.simulatePriceChange(state,productId,newPrice,options)与window.__ecCore.analyzeWeightSensitivity(state,options)。导出位于dist/index.html第2435行，定义分别为2334和2370行，前端renderPriceChange/renderWeightSensitivity为3672/3687行，initV39为3694行，3706行接入初始化。侧栏和大屏均有入口。
- 决策与理由。调价复用calculateProfit、双评分、竞品定位与精确profitFloor；profitFloor和computeFloorPrice共用minimumCentPrice，避免先舍入成本。新价严格数字且0<价<=1e12，显式情景保序，参考区间为保本价至目标价，不推断需求弹性。极小价/上限导致的默认无效档位略过并警示，原价档保留原精度。
- 决策与理由。权重默认相对±10%，绝对档位由levels提供，二者互斥。目标权重两位百分数，其余按基准比例分配整数基点，最后一项补余；余权重全零时等分。完整评分降序和ID升序排名，结果按最大名次幅度降序和ID升序，最大分差同值优先固定维度顺序；缺维度单列，不补零。
- 决策与理由。保留库存数字文本兼容，原因是既有UI和接口已采用该例外，且用户明确允许文档化分支。全缺数据保留行动主导出禁用，新增待补数据专用导出，满足旧W05与新可见性要求。两接口只读，参数不进入存档。

### 已改文件清单

- dist/index.html，r8修复、两个新纯函数及导出、共享上下文、新面板、导航与安全导出。
- tests/run.js，只在原281项后追加J01–J11、PC01–PC14、WS01–WS10、V39-UI01–V39-UI05，共40项；旧测试和统计退出逻辑逐字保留。
- README.md，v3.9接口、全部参数、扰动/排名/资金口径、r8修复和兼容例外。
- VERSIONS.md，顶部追加v3.9本地记录。
- THIRD_PARTY_NOTICES.md，只追加Superset和Saleor的v3.9概念借鉴说明，未复制代码或引入依赖。
- HANDOFF.md，顶部新增本五节，保留全部旧交接内容。

### 验证结果与真实输出

- node tests/run.js最终真实输出摘要如下。旧281项和末尾统计/退出逻辑与HEAD逐字一致，新回归为固定期望；页面导出/复制的全等比较用于验证接线，不替代固定业务断言。

```text
PASS V39-UI01 新入口和所有用户可控文本转义
PASS V39-UI02 参数下载复制与完整报告一致且不写存储
PASS V39-UI03 错误态清空结果禁用导出且可恢复
PASS V39-UI04 切换来源空态不残留商品价格及旧报告
PASS V39-UI05 复制失败完整回退与缺失数据单列
PASS PC13 默认情景保留原价精度且范围边界不阻断有效模拟
PASS PC14 缺佣金费率不伪装成零佣金或零利润
TOTAL PASS 321
FAIL_COUNT=0
TEST_RC=0
ORIGINAL_281_TESTS_UNCHANGED=true
ORIGINAL_FOOTER_UNCHANGED=true
NEW_TEST_COUNT=40
CONSTANT_TRUE_MATCHES=0
TEST_DIFF=175 0 tests/run.js
NEW_PANEL_IDS=24
DUPLICATE_NEW_PANEL_IDS=0
SENSITIVE_LITERAL_MATCHES=0
INLINE_SYNTAX=OK
EXTERNAL_RESOURCES=0
NETWORK_CALLS=0
ONLY_ALLOWED_FILES_CHANGED=true
AUDIT_ERRORS=0
DIFF_CHECK_RC=0
```

- 实测调价样例。当前价100、采购价50、汇率1、佣金10%、物流0，当前单件净利40；新价80得到净利22、净利率27.5%、保本ROAS 3.64、净利变化-18、保本/20%目标参考区间55.56至71.43 CNY。显式[80,100,120]对应利润[22,40,58]。
- 实测权重样例。基准权重50/50/0，A维度100/0/100，B为0/100/100，C为60/60/100，基准分/排名为A50/2、B50/3、C60/1。绝对档位[0,100]得到排序B、C、A；最大上升/下降分别2/0、0/2、1/1；平均绝对名次变化8/9，稳定占比0。
- 实测市场样例。[40,80]单件净利聚合均值60、中位数60，保留所属市场CNY币种，不跨币种求和。
- 六文件已检查UTF-8无BOM，五文件保持CRLF，第三方声明保持LF；内联脚本语法、静态离线依赖检查通过。新增测试完整清单如下。

- J01 300与1200快照输出一致且每条日期仅扫描一次
- J02 一次页面刷新共享预测补货市场缓存且不跨调用陈旧
- J03 市场净利润偶数中位数及负数零值精确聚合
- J04 市场利润金额进入排序导出及页面
- J05 评分超五与负预测保留数学值且给业务展示值
- J06 显式空日期和null排序严格拒绝而undefined仍缺省
- J07 混合缺失商品在行动面板及CSV单列未分档
- J08 库存数字文本例外有明确正反向回归
- J09 K09补强完整Markdown转义片段
- J10 X02补强两份复制结果与完整报告全等
- J11 X05补强回退报告来源固定ID和金额
- PC01 调价手算利润成本ROAS双评分与差值
- PC02 低于保本价明确亏损且无有限ROAS
- PC03 非法新价拒绝字符串非有限及上界
- PC04 空白不存在与重复商品ID严格拒绝
- PC05 情景按输入顺序保留重复并返回固定逐档结果
- PC06 目标价向上取分及不可达目标明确警示
- PC07 缺维度不造零分缺成本不造利润
- PC08 调价CSV四种公式前缀及前导空白均保护
- PC09 调价Markdown完整转义商品与市场
- PC10 调价非法选项无导出且不更改冻结状态
- PC11 调价竞品价格定位复用同市场同币种口径
- PC12 调价半分ROAS复用精确利润且不覆盖来源
- WS01 默认相对10%扰动固定权重分数及稳定比例
- WS02 绝对档位排名变动及最敏感维度固定回归
- WS03 缺维度即使零权重仍单列数据不足
- WS04 delta与绝对档位非法值严格拒绝
- WS05 全缺数据空商品与无权重明确处理
- WS06 同分排名与敏感度排序均以ID稳定排序
- WS07 权重精确合计100且零余权重平均分配
- WS08 权重CSV四种前缀及Markdown逐字符保护
- WS09 扰动前后冻结状态及输入档位不变
- WS10 显式权重覆盖只影响本次分析且逐档可导出
- V39-UI01 新入口和所有用户可控文本转义
- V39-UI02 参数下载复制与完整报告一致且不写存储
- V39-UI03 错误态清空结果禁用导出且可恢复
- V39-UI04 切换来源空态不残留商品价格及旧报告
- V39-UI05 复制失败完整回退与缺失数据单列
- PC13 默认情景保留原价精度且范围边界不阻断有效模拟
- PC14 缺佣金费率不伪装成零佣金或零利润

### 下一步清单

- 本轮规定的r8修复、v3.9功能、Node回归与文档已完成，无待实现项。保持当前工作区，不提交、不推送、不部署。
- 真实浏览器窗口与窄屏视觉效果未验证。已通过Node VM实际执行参数、错误、空态、转义、来源切换、下载和复制回退验证。

### 关键约束

- 禁止Git写操作；本轮仅使用只读Git命令。保持单文件离线、无外部运行依赖、schemaVersion 3和演示数据标识。
- 原281项断言不得删改或放宽。测试无指定恒真兜底，安全扫描只输出计数，不输出凭据或禁用字面量。
- 两接口不改state、weights或来源数据。权重情景与库存参数仅在页面或本次调用中生效；利润金额单市场单币种聚合。

## v3.8 补货计划与市场组合对比 · 2026-12-29

### 当前进度

- 第二轮监督验收已完成。重新读取两个生产函数、共享计算与导出工具、页面接入及30项新增回归，并通过git grep -n -F核实实现和挂载行。未发现功能遗漏，本次仅更新本节验收记录，未调整生产实现、测试或计算口径。
- 本地实现与验证完成。真实基线为HEAD=1f8aa33，修改前实跑TOTAL PASS 251、退出码0。新增纯函数 `window.__ecCore.planRestock(state, options)` 与 `window.__ecCore.compareMarkets(state, options)`。
- 侧栏新增补货计划与市场对比，大屏提供入口，趋势区可进入补货计划。参数输入、库存输入、缺货警示、汇总卡、表格、排序、CSV / Markdown、复制回退、空态与错误态均已接入。动态HTML使用esc，表格沿用横向滚动容器。
- 决策与理由。v3商品结构没有库存字段，库存仅通过stockByProduct选项或页面临时输入提供，切换来源后清空，保持v3存档。日均需求复用forecastSnapshots有效日期的近30天销量日均值，再取均值除以30，不另写回归，不采用外推销量，不补缺失为0。至少3个有效日期，缺库存或样本不足不生成伪造计划。真实零销量单独标记。
- 决策与理由。目标库存覆盖提前期、安全天数和到货后覆盖天数，扣库存后按箱规向上取整。基准日为快照窗口终点，缺货日加floor可售天数，到货日耗尽也列紧急。按缺货风险、建议量、商品ID升序稳定排序。未引入服务水平百分比，现有数据不足以推算统计置信度。
- 决策与理由。采购资金为建议量乘CNY采购价，不包含物流、税费与广告，并要求有效售价和采购价，避免不完整商品被当作可执行采购结论。市场对比复用行动清单中已计算的完整加权分、利润率及价格定位，均值只纳入有效项。平均净利率按百分数两位小数归一，消除浮点尾差并与页面一致，不跨币种相加利润金额。
- 完整接口、选项上下限、排序白名单、风险阈值与字段含义已写入README。第三方仅追加InvenTree补货概念与Superset市场看板概念声明，InvenTree许可证已通过官方仓库LICENSE真实读取确认，未复制代码。

### 已改文件清单

- dist/index.html，新增两个纯函数、导出、补货与市场面板，接入导航、大屏和统一渲染。
- tests/run.js，仅在原有251项测试之后追加R01–R15、K01–K10、X01–X05。
- README.md，新增v3.8使用说明、参数、计算口径与决策理由。
- VERSIONS.md，顶部追加v3.8本地记录。
- THIRD_PARTY_NOTICES.md，仅追加概念来源与许可说明。
- HANDOFF.md，顶部插入本节，保留全部旧记录。

### 验证结果与真实输出

- 第二轮真实复跑得到TOTAL PASS 281、FAIL_COUNT=0、TEST_RC=0。与HEAD逐字比较确认原251项测试所在代码块及统计退出逻辑完全保留，tests/run.js增加161行、删除0行。新增30项含105处断言调用；计算回归为固定期望值，X02仅以生产接口验证页面导出一致性。
- 补货关键行位于dist/index.html的2180（定义）、2196（复用forecastSnapshots）、2203–2207（缺失和价格警示）、2209–2215（日均与精确向上取整）、2218–2223（缺货日）、2226–2228（采购资金）、2234–2235（排序）、2246–2247（安全导出）。
- 市场关键行位于2249（白名单）、2251（定义）、2260（复用buildActionList）、2267（竞品价格带）、2268–2275（有效项聚合及数据不足）、2277（升降序和同值ID）、2284–2285（安全导出）。678行toCsv统一调用csvSafeCell，1681–1684行markdownText转义。
- 页面与导出关键行位于2311（两个纯函数导出）、2406（统一渲染）、3435–3437（所有表格动态值过esc）、3496 / 3510（两面板渲染）、3518 / 3538（初始化和挂载）。测试编号与行号为R01–R15位于2838–2912、K01–K10位于2914–2959、X01–X05位于2961–2986，完整名称见下表。
- 直接调用样例再次得到日均需求10、建议量130、缺货日2026-12-26、资金1300 CNY；日均1.1、库存1、三个周期各1天且箱规4时建议量4、资金40 CNY；完整需求权重100的90和80分商品，市场均分85、平均净利率60%，空市场两项均为null。
- 六个授权文件均为UTF-8无BOM，五文件为CRLF，第三方声明为LF。已用git ls-files --eol及core.autocrlf=true核实工作区格式，未把Git对象内部LF当作工作区换行变化。静态检查未发现外部资源或网络调用，内联脚本语法通过。

```text
SENSITIVE_LITERAL_MATCHES=0
CONSTANT_TRUE_MATCHES=0
TEST_DIFF_ADDED_LINES=161
TEST_DIFF_DELETED_LINES=0
HANDOFF_HISTORY_PRESERVED=true
ONLY_REQUESTED_FILES_CHANGED=true
DIFF_CHECK_RC=0
```

- node tests/run.js真实输出如下，全部原251项保留，新增30项共105处断言调用。固定计算期望未复制生产算法，页面集成测试对照生产接口验证导出一致性。

```text
PASS X01 两个新面板入口与动态文本均转义
PASS X02 参数库存下载复制与排序操作不写存储
PASS X03 非法参数清屏并禁用导出可恢复
PASS X04 空态来源切换清空库存且不伪造市场分数
PASS X05 两个新面板复制失败回退选中完整报告
TOTAL PASS 281
FAIL_COUNT=0
TEST_RC=0
ORIGINAL_251_TESTS_UNCHANGED=true
ORIGINAL_TEST_FOOTER_PRESERVED=true
NEW_TEST_COUNT=30
NEW_ASSERT_CALLS=105
CONSTANT_TRUE_MATCHES=0
ENCODING_AND_SENSITIVE_ERRORS=0
INLINE_SYNTAX=OK
EXTERNAL_RESOURCES=0
NETWORK_CALLS=0
HTML_SHELL_PRESERVED=true
NOTICES_APPEND_ONLY=true
ONLY_REQUESTED_FILES_CHANGED=true
AUDIT_ERRORS=0
```

- 六文件均真实读取并严格检查UTF-8，无BOM。dist/index.html、tests/run.js及README / VERSIONS / HANDOFF保持CRLF，第三方声明保持LF，逐文件输出LINE_STYLE_PRESERVED=true。
- 样例一。2026-12-20至22日近30天销量各300件，日均需求10件，基准日库存40件，提前期5天、安全2天、到货后覆盖10天，得到可售4天、安全库存20件、建议补货130件、缺货日2026-12-26，采购价10 CNY时资金1300 CNY，风险urgent。
- 样例二。三日近30天销量各33件，日均1.1件，提前期 / 安全 / 覆盖均1天，库存1件，目标库存3.3件。单件补货建议3件，箱规4时建议4件，采购价10 CNY时资金40 CNY。固定回归R02验证整数与箱规边界。
- 样例三。t市场两件完整商品加权分90和80、净利率80%和40%，聚合均分85、平均净利率60%，快照覆盖3天。u市场无商品，均分和利润率均null、状态insufficient。库存200件的商品建议量0、预计缺货日2027-01-11；无快照的另一商品保持数据不足。
- 新测试清单如下。

| 编号 | 测试名 |
| --- | --- |
| R01 | 固定销量手算补货、可售天数、安全库存和资金 |
| R02 | 补货量按整数或箱规精确向上取整 |
| R03 | 无销量与不足三日不伪造计划和零需求 |
| R04 | 真实零销量与缺失销量明确区分 |
| R05 | 库存高于覆盖需求时无需补货 |
| R06 | 缺货日按基准日和可售天数整数部分推演 |
| R07 | 无售价或采购价时资金为空且保留数量计划 |
| R08 | 提前期安全天数箱规及库存非法输入严格拒绝 |
| R09 | 缺货风险优先并按建议量和ID稳定升序 |
| R10 | 补货CSV商品名四种公式前缀均保护 |
| R11 | 补货Markdown转义名称市场及换行 |
| R12 | 库存缺失不按零处理且空商品返回空列表 |
| R13 | 使用日均值而非销量外推且不更改冻结状态 |
| R14 | 采购资金半分精确四舍五入 |
| R15 | 极大量拒绝伪造安全整数并隔离来源 |
| K01 | 市场组合聚合固定分数利润与覆盖计数 |
| K02 | 缺维度不以零分参与市场均值 |
| K03 | 空商品全缺数据和空市场保持数据不足 |
| K04 | 市场排序白名单支持升降序且缺值始终末尾 |
| K05 | 市场同值排序按ID升序可复现 |
| K06 | 非法市场排序及权重返回errors空导出并保持状态 |
| K07 | 竞品条数与有效价格带样本分别计数 |
| K08 | 快照天数复用有效日期和窗口去重 |
| K09 | 市场CSV公式前缀保护与Markdown完整转义 |
| K10 | 市场对比不修改状态且切换来源清除指标 |
| X01 | 两个新面板入口与动态文本均转义 |
| X02 | 参数库存下载复制与排序操作不写存储 |
| X03 | 非法参数清屏并禁用导出可恢复 |
| X04 | 空态来源切换清空库存且不伪造市场分数 |
| X05 | 两个新面板复制失败回退选中完整报告 |

### 下一步清单

- 本轮代码与本地验证已完成，无待补功能。保持当前工作区，不提交、不推送、不部署。
- 本轮未进行真实浏览器窗口与窄屏视觉验收，标记为未验证。页面渲染、转义、事件、来源切换、错误态、下载和复制均通过Node VM真实执行验证。

### 关键约束

- 未执行Git写操作。保留单文件离线、v3存档及演示数据标识，无外部运行依赖。
- 不新增持久库存、在途订单、统计服务水平或跨币种利润合计。库存和资金假设已在界面与文档明确。
- 原有251项测试和断言不删改、不放宽。保持原文件UTF-8无BOM及换行风格，不输出或写入凭据、禁用字面量。

## v3.7 趋势预测与选品行动清单 · 2026-12-29

### 当前进度

- 第二轮监督验收已完成。重新读取两个生产函数、导出、页面渲染和全部新增测试，逐项核对样本 / 同日 / 缺失 / R² / 参数 / 负预测 / 安全导出 / 固定规则 / 稳定排序 / 数据不足 / 筛选与空态。未发现代码遗漏，本次仅更新交接记录及样例日期措辞。
- 本轮两个功能及34项新增回归已完成。生产纯函数导出为 `window.__ecCore.forecastSnapshots(state, options)` 和 `window.__ecCore.buildActionList(state, options)`，保持 schemaVersion 3。
- 趋势预测位于「趋势与雷达」下方，行动清单位于侧栏，大屏同时提供入口。面板包含筛选、说明、空态、安全导出、预览与复制回退，当前来源变化后重算。
- 决策与理由。快照仅有价格、近30天销量与评分，因此按商品分别预测这三项，避免混合商品与币种。复用现有日均值口径，默认窗口为截至最新有效快照日的30个自然日，缺日不补零，最少3个有效日期。每指标以首个有效日为x=0，预测最后有效日的下一自然日。水平线R²返回null，负预测保留并警示。旧快照未记录历史币种，价格单位沿用当前市场，币种发生变化时须另行核对历史。
- 决策与理由。行动清单复用既有双评分、利润、保本和20%目标价、风险等级、品类提示与竞品价格带。每件商品汇总原因并取最高级别，按级别、所选完整分值、ID全部升序，同级缺分值排末尾。阈值沿用既有55/60评分档位与20%利润目标，完整规则见README及生产注释。全缺经营字段且无有效风险等级时不分档。
- 全部报告只读，不写状态或存储。零权重维度缺失仍停算加权分，部分规则分不作为完整分值。两类CSV使用toCsv/csvSafeCell，Markdown使用markdownText，页面动态HTML使用esc。

### 已改文件清单

- `dist/index.html`，两个纯函数、共享只读查询、报告与页面面板。
- `tests/run.js`，仅在原有测试尾部追加F01–F16、L01–L13、W01–W05。
- `README.md`，新增接口、选项、口径、固定原因编码与操作说明，同时纠正旧比较函数的过时容错描述。
- `VERSIONS.md`，追加v3.7本地版本记录。
- `THIRD_PARTY_NOTICES.md`，仅追加Superset与Saleor概念来源和许可证，官方许可证已分别读取LICENSE.txt与LICENSE，独立实现，未复制源代码。
- `HANDOFF.md`，顶部插入本节，保留全部旧记录。

### 验证结果与真实输出

- 第二轮真实执行完整测试和静态审计，输出如下。新增测试重新通读，计算断言使用固定输入与固定期望，页面一致性断言调用生产接口作对照，测试内没有复制回归或行动分档算法。

```text
ORIGINAL_217_TEST_PREFIX_UNCHANGED=true
ORIGINAL_TEST_FOOTER_PRESERVED=true
NEW_TEST_DECLARATIONS=34
NEW_ASSERT_CALLS=147
CONSTANT_TRUE_MATCHES=0
SENSITIVE_LITERAL_MATCHES=0
LINE_STYLE_ERRORS=0
INLINE_SYNTAX=OK
INLINE_SCRIPT_COUNT=1
EXTERNAL_RESOURCES=0
NETWORK_CALLS=0
ONLY_SIX_ALLOWED_FILES_CHANGED=true
AUDIT_FAILURES=0
TOTAL PASS 251
FAIL_COUNT=0
TEST_RC=0
```

- 第二轮使用PowerShell的Select-String作grep等效检索。生产函数在dist/index.html第2065 / 2128行，非法选项在2069–2078 / 2133–2139行，同日聚合和缺失排除在2082–2095行，空预测与最少样本在2098–2100行，零方差与R²在2104–2113行，负预测警示在2111行，两种安全导出在2122–2123 / 2172–2175行。
- 固定行动规则位于2125–2127 / 2146–2160行，全缺数据在2143行，缺分值保留null在2164行，筛选在2142 / 2162行，稳定排序在2168行，纯函数导出在2200行。页面表格统一esc转义在3325–3326行，选项转义在3331 / 3344行，空态在3338 / 3353行。
- 只读差异核查确认工作区仍仅有下列六个授权文件，未执行Git写操作。THIRD_PARTY_NOTICES.md的Git提示涉及未来的换行转换，当前磁盘仍保持原LF，其余五个文件保持原CRLF。
- 修改前实跑 `node tests/run.js` 输出 `TOTAL PASS 217`、`EXIT_CODE=0`。新增回归修正后实跑输出如下。

```text
PASS W01 新面板入口、HTML转义和Markdown预览
PASS W02 面板筛选、下载、复制复用纯函数且不写状态
PASS W03 来源切换清空旧面板并禁止空清单下载
PASS W04 两种报告复制失败均展开并选中全文
PASS W05 全缺数据与样本不足的页面明确显示空态
TOTAL PASS 251
EXIT_CODE=0
```

- 原测试前缀与HEAD逐字比较输出 `ORIGINAL_217_TEST_PREFIX_UNCHANGED=true`，原测试结尾保留输出 `ORIGINAL_TEST_FOOTER_PRESERVED=true`。新增用例34项，未检出恒真断言。脚本检查输出 `SCRIPT_TAGS=1`、`EXTERNAL_RESOURCE_TAGS=0`、`NETWORK_CALLS=0`，独立语法检查为 `INLINE_SYNTAX=OK`。
- 编码与差异检查已真实运行。六个文件均为有效UTF-8且无BOM，前五个文件保留开始读取时的CRLF，第三方声明保留LF，输出 `INITIAL_DISK_LINE_STYLE_FAILURES=0`。敏感字面量扫描为 `SENSITIVE_LITERAL_MATCHES=0`，旧HTML外壳保留为 `EXISTING_HTML_SHELL_PRESERVED=true`，原交接历史保留为 `HANDOFF_HISTORY_PRESERVED=true`，第三方声明为 `NOTICES_APPEND_ONLY=true`。`git diff --check` 无错误，退出码0。
- 实测样例一。2026-12-20至22日价格10、20、30，样本3，每日斜率10，截距10，R²=1，2026-12-23预测40。
- 实测样例二。同样三日（2026-12-20至22日）的价格为5、3、1，每日斜率-2，截距5，R²=1，下一日预测-1，同时返回「负预测值，已保留数学结果；非负指标不可直接据此决策」。
- 实测样例三。固定四商品A/B/C/Z均为90分，A高风险归P0，B广告前净利-18归P0，C净利率18%归P1，Z常规观察归P2，计数2/1/1，顺序A/B/C/Z。Z保本价66.67、20%目标价85.72，与既有利润口径一致。
- 新增测试名清单如下，全部调用生产接口或真实页面绑定事件。

| 编号 | 测试名 |
| --- | --- |
| F01 | 上升直线返回日期、斜率、截距与下一日预测 |
| F02 | 下降直线保留负斜率且允许零预测 |
| F03 | 水平小数序列的R²分母为零返回null |
| F04 | 零、一、二个样本均不输出预测且不改状态 |
| F05 | 同日期重复记录聚合为一个点且无法预测 |
| F06 | 同日均值复用既有快照口径再回归 |
| F07 | 缺失与非法指标不补零且各指标独立计样本 |
| F08 | 缺日按真实自然日间距计算每日斜率 |
| F09 | 非法预测选项严格拒绝且无导出无状态写入 |
| F10 | 明确窗口排除窗外、非法日期与未来记录 |
| F11 | 非负指标的负预测保留数学值并明确警示 |
| F12 | 商品与来源隔离且不混合不同币种 |
| F13 | 预测CSV保护四种公式前缀的商品名和指标名 |
| F14 | 预测Markdown转义用户名称、市场、指标及换行 |
| F15 | 非完美拟合的R²与预测匹配固定数学结果 |
| F16 | 预测只读且提高样本门槛不会伪造值 |
| L01 | 行动清单分档并汇总高风险、亏损与低利润原因 |
| L02 | 级别、分值、ID升序且缺分值在同级末尾 |
| L03 | 零权重维度缺失仍无完整分值与评级 |
| L04 | 空商品和全缺数据返回空列表及说明 |
| L05 | 市场和级别可组合筛选且计数随筛选更新 |
| L06 | 行动清单复用利润、保本和目标价口径 |
| L07 | 竞品定位只用同市场同明确币种最新价 |
| L08 | 品类提示仅作观察复核并保留中文建议 |
| L09 | 非法清单参数与权重严格拒绝且不改状态 |
| L10 | 行动CSV四种公式前缀防护与Markdown转义 |
| L11 | 缺少市场、部分规则分与真实零值分别处理 |
| L12 | 低评分触发与既有55分和60分边界一致 |
| L13 | 切换来源只读取当前商品且两个接口支持冻结状态 |
| W01 | 新面板入口、HTML转义和Markdown预览 |
| W02 | 面板筛选、下载、复制复用纯函数且不写状态 |
| W03 | 来源切换清空旧面板并禁止空清单下载 |
| W04 | 两种报告复制失败均展开并选中全文 |
| W05 | 全缺数据与样本不足的页面明确显示空态 |

### 下一步清单

- 本轮范围内无待补代码，保留本地工作区改动。
- 真实浏览器窗口布局未验证。实际工具返回 `The browser access host is unavailable`，原生应用通道也不可用。页面VM渲染、筛选、复制与下载均已回归。

### 关键约束

- 未执行Git写操作，未提交、推送或部署。旧存档格式、离线单文件与「演示数据」标识保留。
- 不删除、不放宽原有217项测试断言。第三方仅借鉴概念，不引入外部运行依赖。
- 文件保留UTF-8无BOM及各自原换行风格，不写入凭据或用户禁止的敏感字面量。

## Plus r6 四项修复 · 最终验收

### 当前进度
- P1-01 已完成。compareSelectionCandidates 遍历整个选择集合，将重复 ID 和超过 5 件有效商品写入 errors，在评分和导出前统一返回 ok=false、rows=[]、csv=""、markdown=""。失败前后状态不变。页面最多勾选五件的限制保留。
- P1-02 已完成。profitBasis 增加同一缩放单位的整数 revenue，模拟器把精确 profit/revenue 交给 adBreakEven；roundRatio2 在 BigInt 有理数上完成两位小数四舍五入，最后转换为 Number。固定反例 80.30 / 20 = 4.015 输出 4.02，并覆盖临界两侧与精确 4.01。
- 同源决策与理由。estimateAds 使用同一整数比值辅助函数计算保本 ROAS、ACOS 与 CPC，避免这些保本指标再次经过浮点半分边界。直接毛利率输入按其十进制值解释，不添加浮点容差。
- P2-01 已完成。Q10 保留原断言，另加需求权重 100、竞争和物流权重 0，商品 A 缺重量仍无总分、等级和排名，CSV / Markdown 标注未评分和不排名；商品 B 正常输出 60 分、B 级、第 1 名。既有缺维度停算实现已满足此规则。
- P2-02 已完成。新增 Q12，覆盖全零、负数、NaN 权重、重复 ID、六件商品，以及超限后仍能识别尾部重复 ID。各失败路径均断言空结果、空导出与状态不变。

### 已改文件清单
- dist/index.html，仅调整选择集合校验及精确保本计算辅助函数和调用处。
- tests/run.js，更新 Q06 / Q07 的旧容错契约，追加 Q10 断言，新增 Q12、G13、G14。所有新期望值均为固定值。
- HANDOFF.md，仅在顶部插入本节，保留原记录。

### 验证结果与真实输出
- 本次监督复核重新实跑 node tests/run.js，仍为 TOTAL PASS 217、FAIL_COUNT=0、EXIT_CODE=0。关键实现与 Q06/Q07/Q10/Q12/G13/G14 已重新检索，未发现遗漏，本次仅更新交接记录。
- 基线实跑得到 TOTAL PASS 214。修复前新增回归曾触发 Q06、Q07、Q12、G13、G14 失败，证明能检出旧行为。修复后 node tests/run.js 退出码为 0，真实尾部输出如下。

```text
PASS G14 广告估算器按十进制毛利率舍入保本 ROAS、ACOS 和 CPC
PASS V01 评分卡安全渲染、勾选、复制与下载
PASS V02 模拟联动、亏损警示与无效输入清屏
PASS V03 复制回退选中全文与切换来源清空旧结果
PASS V04 模拟复制与警示中的币种转义
PASS V05 最多勾选五件，应用权重后保留选择并重排
PASS V06 缺维度与并列时页面表格与 CSV、Markdown 导出一致
TOTAL PASS 217
FAIL_COUNT=0
EXIT_CODE=0
```

- 差异审计实测 OLD_TESTS_REMOVED_OUTSIDE_Q06_Q07=0；删除的 10 行全部位于 Q06 / Q07；Q10 原断言保留，未检出 assert(true)、常量断言或逻辑恒真兜底，CONSTANT_TRUE_MATCHES=0。
- 离线自查实测 INLINE_SCRIPT=1、EXTERNAL_SCRIPT_OR_STYLESHEET=0、NETWORK_REFERENCES_UNCHANGED=true、DEMO_LABEL=true。HTML 内联脚本外的内容与 HEAD 完全一致，脚本语法检查通过。全套测试含页面 VM 与事件验证；本轮未做真实浏览器双击验收。
- 三个文件均为有效 UTF-8，无 BOM，保留 CRLF。敏感字面量扫描 SENSITIVE_LITERAL_MATCHES=0；git diff --check 无输出，退出码 0。
- 关键检索位置为 dist/index.html 第 605、1465、1470、1493、1951、1957、1962、2040、2924 行；tests/run.js 第 2289、2300、2329、2345、2372、2488、2504 行。

### 下一步清单
- 四项修复及本地验证已完成，无待补代码。
- 按本轮任务范围保留工作区改动，未提交、未推送、未部署。

### 关键约束
- 本轮遵循指定三文件范围，Git 仅用于用户明确要求的只读状态和差异核查。
- 保持单文件离线应用与演示数据标识，不引入外部网络依赖。
- 不存在的商品 ID 继续提示且不占有效商品名额；重复选择和超过五件有效商品严格失败。
- 本地未找到 plus-xc-ec-r6.md，按用户消息列明的四项复审问题及固定反例实现和验收。

## A-v3.6 选品对比与模拟 · 第二轮验收

### 当前进度
本地离线功能可交付。侧栏与五维穿透卡均有入口。compareSelectionCandidates 按三维加权得分并列跳号，缺维度保留其他分数并排除总分和排名，与双评分保持一致。simulateCampaign 先降价再减每件券额，整场广告费按销量均摊，以未舍入的单件利润求达标销量，避免分以下利润被当作零。

### 已改文件清单
第一轮修改 dist/index.html、tests/run.js、README.md 和 VERSIONS.md。第二轮只更新 HANDOFF.md，保留之前各版本记录。

### 验证结果与真实输出
- node tests/run.js 实测 baseline=185 added=24 total=209，末行 TOTAL PASS 209，rc=0。
- 页面 VM 加载单文件的 __ecCore。前两名为 82.1、71.2 分。第三件商品缺竞品数，需求分 79、物流分 90.29，竞争分、总分、排名均为 null。CSV 防公式注入比对 matches=true，Markdown 换行压平与特殊字符转义断言通过，stateUnchanged=true。
- 第一件演示商品降价 10%，每件券额 2 USD，整场广告费 100 USD，广告后目标利润率 20%。折后价 78.1 USD，广告前单件利润 59.89 USD，保本 ROAS 1.3，最低销量 3 件。降价 100%、0%、负广告费和非数值均返回错误，无估算值。
- 新增 24 项测试共 113 处断言调用，逐项复核未见恒真断言。页面顶层函数重名扫描输出 top-level duplicate function names []。

### 下一步清单
本轮要求的 VM 验收与回归均已完成。浏览器连接与本机窗口通道不可用，实际浏览器视觉排版未验证。后续如需视觉验收，可在可用浏览器中直接打开 dist/index.html 检查窄屏横向滚动和复制回退。

### 关键约束
保持单文件离线、演示数据标识、UTF-8 无 BOM 和 CRLF。原测试断言保持不变。第二轮未执行 Git 命令，未部署。

## A-v3.5 离线数据健康度自检 · 2026-12-28

### 当前进度

本地功能已完成，第二轮验收可交付。「规则与设置」顶部可检查两个来源、预览、复制和下载 Markdown 报告。未提交、未发布。本轮验收未执行 Git 命令。

### 已改文件清单

- `dist/index.html` 包含自检、报告、界面、隔离位置提示及可滚动侧栏。
- `tests/run.js` 新增 H01 至 H18，保留原有断言。
- `README.md` 和 `VERSIONS.md` 记录使用方法、阈值和版本结果。
- `HANDOFF.md` 本轮补充验收记录，保留下方历史交接。

### 验证结果与真实输出

- 第二轮执行 `node tests/run.js`，得到 `TOTAL PASS 185`、`rc=0`。原有 167 项、新增 18 项，`FAIL lines = 0`。新增用例共 96 处断言调用，逐项复核未发现恒真断言。
- 页面脚本在 Node VM 暴露的 `__ecCore` 实测返回 `healthy=false`、`issues=6`。英国市场的两条隔离记录来自实际迁移。随后在内存状态加入美国市场冲突、下溢销量、缺币种和首尾空格编号，合计 4 项错误、2 项警告。检查前后状态和非枚举隔离提示一致。
- 默认状态输出 `healthy=true issues=0`，报告显示「未发现异常。」。含竖线、换行、脚本标签和方括号的编号经转义后保持单行，实测输出 `VM checks OK`。

### 下一步清单

功能验收已完成。真实浏览器布局尚未验证，前一轮无头浏览器命令受环境策略限制，桌面和浏览器连接不可用。后续如有可用浏览器，可检查窄屏侧栏和原生剪贴板行为。

### 关键约束

保留单文件离线运行、演示数据标识、UTF-8 无 BOM 和 CRLF。自检只读，检查当前状态及迁移留下的隔离提示。历史加载已归一且未保留的原文无法复原。以各来源更新时间为基准，仅提醒落后超过 30 天的最新非空快照。单来源快照超过 10,000 条或紧凑 JSON 超过 5 MiB 提示归档。本次任务禁止 Git 写操作。

## v3.4 选品诊断 · 2026-12-28

### 当前进度

本地工作区已完成三项功能和 17 个新增测试。基线 HEAD 为 `fa57fe1`。在「五维穿透卡」选择商品后即可查看「选品诊断」。本轮按用户要求保留未提交工作区，没有发布和同步。

### 已改文件清单

- `dist/index.html` 新增 `competitorPriceBands`、`profitSensitivityMatrix`、`sensitivityMatrixCsv`、`buildDiagnosisMarkdown`，从 `window.__ecCore` 导出。面板从第 2202 行起，控件绑定从第 2356 行起。
- `tests/run.js` 在原计数输出前增加 M1–M6、B1–B4、D1–D4、U1–U3。原断言和结果输出不变。
- `README.md`、`VERSIONS.md` 和 `HANDOFF.md` 记录使用方法、计算选择和验证情况。

### 验证结果与真实输出

- `node tests/run.js` 基线 `TOTAL PASS 150`，本轮 `old=150 added=17 rc=0`、`TOTAL PASS 167`、`node tests/run.js rc=0`。与 HEAD 比对输出 `original assertions and runner unchanged true`。
- 售价 100、采购 50、汇率 1.2、佣金 10%、物流为零时，运行输出 `matrix 6 5`，首格 `netProfit: 27, netMargin: 0.3, marginPct: 30`，`csv rows 31`（含表头）。
- 混合样本排除 2 条后，同组 4 条得到最低 40、P25 55、中位数 70、P75 85、最高 100。报告输出「高于 P75，分位 87.5%」「单件利润 · 30 CNY」「保本价 · 66.67 CNY」「广告保本 ACOS · 30%」。
- 第二轮验收增加可选的 costLevels=3，直接计算三档采购价，保留页面默认五档和原有导出范围。实测 6×3 首行利润为 0、-9、-18，首尾对角保本。USD 60、70、90 的 P25、P50、P75 为 65、70、80，售价 100 位于第 100 百分位，高于 P75。同市场错币和缺币种记录共排除 2 条。恶意标题转义与缺项分支已用页面 vm 验证。
- 页面替身运行了控件操作。生产脚本生成的面板经 HTML 解析输出 `HTML balanced; unique ids 11 controls 5 groups 2 rows 6 cells 30 external tags 0`。两份代码文件均为 CRLF、无 BOM。
- Chrome 无头渲染遇到 GPU 错误和超时，浏览器工具返回 `The browser access host is unavailable`。本地 HTTP 请求返回 `EACCES connect`。桌面及窄屏实际视觉效果、系统剪贴板和真实下载落盘未验证。

### 下一步清单

- 在能打开浏览器的环境中双击 `dist/index.html`，查看窄屏表格横向滚动和固定行头，核对复制及下载行为。自动化测试已覆盖页面替身的导出内容、复制回退和切换来源清空。
- 本轮不进行 Git 写操作或部署。后续发布由有授权的会话处理。

### 关键约束

- 单文件、本地演示数据、无外链。保留 v3 导入、备份、恢复校验和存储结构。
- 售价默认 6 档保证 ±10% 和 4% 步长同时成立。每格复用现有定点利润函数，舍入前判定盈亏，避免细微亏损误判为保本。
- 价格定位按明确的市场和币种隔离。旧卡保留兼容统计，新分组排除未标币种的旧记录。按最新记录计算 R-7 四分位数，售价分位按同价计半，避免并列全部算在一端。
- 广告保本 ACOS 取当前商品广告前净利率，避免引用独立广告演示参数。诊断缺项显示「数据不足」。

## A-v3.2 独立复审修复 · 2026-12-28

### 当前进度

基线为 `a48d971`。已处理 `plus-xc-ec-r1.md` 中的 5 个 P1 和 8 个 P2，报告无 P0。广告按点击后购买转化率计算每单成本。选品导出按当前来源与商品 ID 取数，失效时阻止下载。集中度与价格分位数按市场和商品 ID 共用截至最新采集日的去重样本，同日取最后录入的一条。比价按未舍入成本排序，价格带缺失时暂停评级。

### 已改文件清单

- `dist/index.html` 包含以上修改及加权分、保本价、时间校验、CSV 错误范围、空费率、矩阵和标题修复。
- `tests/run.js` 保留原有 77 条用例，新增 16 条以 A-P 开头的回归用例。二次验收将两处常量比较改为利润回算，要求可达目标价必须存在，并通过真实恢复和重新加载验证小汇率。矩阵导入测试逐字段核对唯一有效尾行，检查整批无效时原矩阵不变。
- `HANDOFF.md` 在原记录前补充本次交接。

### 验证结果与真实输出

- 二次验收运行 `node tests/run.js`，输出 `TOTAL PASS 93`，失败 0 条，退出码 0。
- 只读提取 `a48d971` 的 HTML，在内存中运行当前测试，输出 `Original names in order: 77 New cases: 16 Unique names: 93` 和 `HEAD HTML + current tests: original pass 77 failed 16 suite exit 1`。新增用例全部检出了旧行为，输出 `Verified assertion failures on baseline: 16 non-assertion failures: 0`。
- 报告的广告反例输出 `adCostPerOrder: 10`、`netPerOrder: 30`、`breakEvenCpc: 4`。按 1.63 售价回算得到 `netMargin: 0`、`negativeGrossMargin: false`。

<details>
<summary>展开查看 node tests/run.js 完整输出</summary>

```text
PASS 利润公式 K60 P100 佣金10%
PASS 利润边界拒绝
PASS 双向汇率
PASS 权重不等100拒算
PASS 缺维度无等级
PASS 规则分档位
PASS 规则满分90和待补不缩放
PASS CSV公式注入
PASS CSV校验错误行不入库
PASS 竞品去重覆盖
PASS 旧状态迁移
PASS 损坏状态备份恢复
PASS 空数据隐藏结论
PASS 快照只记录当天且缺日为空
PASS 报告字段转义
PASS 数组旧状态也能迁移
PASS 恢复拒绝损坏 JSON、空对象、旧版与无版本文件，原状态零写入
PASS 恢复拒绝缺分区、坏数组、非法市场和无效权重
PASS 恢复按层级拒绝白名单外的字段
PASS 完整 v3 文件先备份再写新状态，保留来源和参数
PASS 备份失败或新状态写入失败均不替换当前状态
PASS 禁用 localStorage 属性或读操作时启动并使用内存存储
PASS v2.1 渠道、上下架、待优化、标签和需求来源迁移后可再次恢复
PASS 竞品 JSON 逐行跳过非对象与非法字段，保留后续有效行
PASS 从演示区导入竞品只写已导入区并切换，重复导入仍去重
PASS 全部竞品无效时不切换也不写入
PASS 权重拒绝 150/-50/0、越界及不精确合计
PASS 权重拒绝空白、空值、布尔值和非有限数
PASS 权重允许有效的 0、100 和小数，按表单原值校验
PASS 采购价变动只影响成本与利润，不改变物流规则分和加权物流分
PASS 物流占比独立于缺失采购价，缺重量时仍待补
PASS CSV 与页面使用相同自定义权重、物流占比和参数快照
PASS HTML 报告显示自定义分数、等级及权重快照
PASS 佣金 60% 保留净利、保本价和两个可达目标价
PASS 佣金 70%、80% 及接近 100% 的目标边界独立判定
PASS 零佣金合法，负运费和无效佣金仍整体拒绝
PASS 快照排除空值、空字符串与非数值，保留真实零销量
PASS 任一期缺销量或上期为零时环比为空，当期真实零可为负100%
PASS 均价按币种合并多个市场，排除缺价与未知币种
PASS 首日近 7 天趋势绘制一个有效圆点，空图保留空态入口
PASS 缺日断线，零值与孤立数据点均可见
PASS 权重小数精确合计，既不误拒 100 也不放过微量超额
PASS 旧存储包含越界权重时仍保留商品并回到有效默认值
PASS 恢复前保存的 JSON 可以重新导入并取回原始商品
PASS P1-1 反向汇率市场表单回填与编辑保存往返后方向及利润不变
PASS P1-2 normMarket 拒绝空汇率空费率且不转 0 不回退预设
PASS P1-2 市场保存纯入口遇空值原子拒绝且旧状态不变
PASS P1-3 normProduct 缺失风险保留 null 且表单提供待补选项
PASS P1-3 缺风险或需求时规则返回数据不足与待补清单，齐全后正常评级且导出同步
PASS P1-3 风险为 null 的完整 v3 备份可通过恢复与迁移校验
PASS P1-4 被商品引用的市场 ID 表单禁用且逻辑拒绝改名，未引用市场可改
PASS P1-4 被快照或竞品引用的商品 ID 禁止改名并禁用输入框
PASS P1-5 compKey JSON 编码消除竖线碰撞，旧 localStorage 迁移精确去重不丢碰撞对
PASS P1-6 CSV 未闭合引号报起始行号、拒绝异常段并明确提示跳过范围
PASS P1-6 CSV 列数不匹配逐行报错，后续字段错误行号仍对应物理行
PASS P1-7 renderOverview 数据模型在零商品时独立展示竞品与市场统计
PASS P2-8 computeWeightedScore 统一舍入后再分级且显示导出一致
PASS P2-9 保本价与目标反推价向上取整到分且不低于实际门槛
PASS P2-10 dateOnly 与竞品导入严格拒绝 2026-02-30 并报告行号
PASS P2-11 csvSafeCell 数值原样输出且字符串剥离前导空白控制符后防公式
PASS P2-12 radar 逐项展示真实分、缺失项单独待补且不全时不绘制多边形
PASS r3-P2-9 去掉固定容差：成本 1.000000000001 费率 0 保本价严格不低于真实成本
PASS r3-P2-9 精确整分门槛与 K60 目标价不被多抬一分钱
PASS r3-P2-10 dateOnly 对带 T 或空格时间后缀也先校验日期部分不滚动
PASS r3-P2-10 合法 ISO 时间戳与备份 lastUpdated 正常解析并可恢复
PASS 新增P1 汇率 1e-7 的市场经恢复→再次迁移数量与汇率完整保留
PASS 新增P1 非法市场在恢复与迁移中显式报告名称和原因，绝不静默消失
PASS 新增P1 穿透评论与手选类目按商品隔离且忽略遗留未分作用域字段
PASS 新增P1 穿透切源隔离且选品报告只取当前来源当前商品输入
PASS r4-P1-1 佣金 0.7999999999999999 的 20% 目标返回不可计算且不出现天文数字
PASS r4-P1-1 K=1e307 保本价为 null 非 Infinity，费率 0.6 + 佣金 0.5 明确无法保本
PASS r4-P1-1 正常保本价与目标价数值保持完全不变
PASS r4-P1-2 旧版未分域评论类目迁移到首商品作用域并备份，自动保存往返不丢失
PASS r4-P1-2 带明确来源与商品 ID 的旧输入归入该来源商品作用域且不串入当前区
PASS r4-P1-2 无商品可归属时旧输入完整存入 unassigned 与 legacyBackup 且不被清空
PASS r5-P1 表单汇率解析与校验规则一致：1e-7 小汇率可保存改名，0 和负值明确拒绝
PASS r5-P1 恢复后的 1e-7 小汇率市场经表单保存路径只改名称也能成功且汇率不丢
PASS A-P1-01 点击计费只用 CVR，CTR 仅影响曝光转化
PASS A-P1-02 搜索 B 时选品 HTML 和 CSV 仍导出 A
PASS A-P1-02 指定 A 缺失时阻止两种下载并提示重选
PASS A-P1-03 单品十天仅算一个竞品，卡片和报告共用最新价格
PASS A-P1-03 乱序历史按市场和商品 ID 取最新销量
PASS A-P1-04 10.001 优于 10.004，万件节省 30 元
PASS A-P1-05 价格带缺失或倒置不加分且不评级
PASS A-P2-01 84.95 加权得 85 分 S 级，临界线下不进位
PASS A-P2-02 1.467 按 10% 佣金保本价恰为 1.63
PASS A-P2-03 非法时间后缀与 24 点拒绝解析和恢复
PASS A-P2-04 异常引号明示拒绝第 2 至 3 行，保留合法多行
PASS A-P2-04 矩阵部分导入只写入合法尾行，全部异常时保留原矩阵
PASS A-P2-05 反推拒绝空费率，允许显式零
PASS A-P2-06 矩阵缺重量提示待补，仅闭合完整竞品
PASS A-P2-07 美日混市拒绝比较，单市场保留币种至导出
PASS A-P2-08 100% waterproof 整段剔除禁用词，保留商品型号
TOTAL PASS 93
```

</details>

### 下一步清单

本次复审范围内无待修项。可在实际浏览器中复核选品报告下载及矩阵导入，当前验证使用 Node 和内存页面，未验证真实浏览器下载或 Excel 打开效果。

### 关键约束

保持单文件离线运行与演示标识。矩阵整批核对市场和币种再取前 5 条，避免跨币种直接比较，不执行汇率换算。旧手填矩阵可整体未指定市场。异常引号造成跨行歧义时明确拒绝整段并提示物理行范围，保护合法多行字段。本轮仅保留工作区变更，不暂存、提交、推送或部署。

## v3 验收修复 · 2026-12-27

基线为 `5bd699e`。本轮按 `plus-review-ec-v3.md` 完成 12 项修复。改动在工作区，涉及 `dist/index.html`、`tests/run.js`、`README.md`、`VERSIONS.md` 和本文件。保留单文件离线运行、演示数据标识、8 市场预设、商品与竞品管理、评分、趋势、雷达和报告。

## 已修项

1. P0 状态文件恢复只接受完整 v3 JSON。校验版本、结构、各层字段白名单及取值，非法文件不写入。先备份旧状态，再写新状态，均成功才切换页面数据。备份键为 `commerceos-demo-state-v3-before-restore`，可在报告页下载最近一次恢复前的状态。
2. P1 权重逐项校验非空、有限且在 0–100 范围内，按十进制精确核对合计 100%。旧存档中的非法权重回退到 40/30/30。
3. P1 双评分的物流占比仅计基础物流费和按重量计费部分。采购价仍参与利润成本 K。
4. P1 界面、CSV 与 HTML 共用商品测算，导出按当前已应用权重评分并保留市场和权重快照。
5. P1 20%、30%、40% 目标价分别判断。不可达项显示“—”，保留其他目标、净利和保本价。
6. P1 v2.1 本地迁移将 `on/off/warn` 映射为 `active/inactive/warn`，保留渠道、标签、图标、待优化状态和需求来源。编辑后仍保留相关字段。
7. P1 竞品文件只写入 imported，有有效行才切换来源，手工录入仍作用于当前来源。
8. P1 快照忽略缺失与非数值指标。任一期缺销量或前期均值为零时环比为空，真实当期零销量仍可产生 −100%。
9. P1 大屏按币种分组显示平均售价，排除无有效售价或币种的记录。
10. P1 获取 localStorage 属性和读取数据均有异常处理，禁用存储时显示内存模式。内存模式下离开页面前需自行下载备份。
11. P2 竞品 JSON 的 null、非对象及不合法字段按行报错，后续有效行继续导入。
12. P2 趋势图绘制每个有效点，首日可见，缺日断线，无有效销量时保留空态。

## 已运行验证

- 从 HTML 提取内联脚本后执行 `node --check`，退出码 0。`node tests/run.js` 输出 `TOTAL PASS 44`，原 16 项及断言未改，新增 28 项。测试通过 vm 加载 `window.__ecCore`。
- Chrome headless 直接加载 `dist/index.html` 的 file URL。`--dump-dom` 和截图均退出 0，无页面脚本异常。DOM 含演示商品、四种币种均价、双评分和两个首日图表圆点。1440 × 1000 截图在 `%TEMP%\ec-v3-accept-dotv2nj8\file.png`，同目录 `file.html` 为 DOM。
- Chrome 临时页面使用同一份生产脚本，18 项交互断言通过，覆盖权重、导出 Blob 内容、恢复和备份、编辑、分区导入、单点及空态。另模拟 localStorage 属性抛错，确认内存模式提示与商品正常渲染。临时验证页面未放入站点。
- Python 标准库 `http.server.SimpleHTTPRequestHandler` 通过本地 Unix 套接字服务 `dist`，`curl.exe --unix-socket` 请求首页返回 HTTP 200，响应与 `dist/index.html` 逐字节相同。

## 未做或受限

- 常规 TCP 验证未通过。`python -m http.server` 已分别监听 127.0.0.1 和 ::1，运行环境拒绝回环连接，curl 退出 7、HTTP 000，Python 连接返回 WinError 10013。监督方可在允许回环连接的环境中运行 `python -m http.server 4173 --bind 127.0.0.1 --directory dist`，再用 `curl.exe -I http://127.0.0.1:4173/` 复核。
- 按本轮要求未执行 Git 提交、推送或部署，交由监督方处理。XLSX、真实平台 API、实时采集和服务端鉴权仍在范围外。市场费率、汇率为本地演示配置。
