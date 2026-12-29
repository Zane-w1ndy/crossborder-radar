# 跨境雷达 · CommerceOS v4.3

离线单文件跨境电商决策工作台。`dist/index.html` 内联 CSS/JS，可直接双击打开，无外部依赖。数据保存在 localStorage，页面显示当前数据来源和更新时间。浏览器禁止访问存储时会提示内存模式，关闭页面前请导出 JSON。

## v4.3 定价优化与保本销量

侧栏与大屏新增两张面板，均按当前来源重算，提供 CSV 下载/复制与 Markdown 复制，输入或来源变化使旧复制请求失效，空态、错误态与迟到响应保护与 v4.2 一致。

- `optimizePrice(state, options)`：候选价按步长生成并取分去重，需求弹性模型 `units = baseDailyUnits × (p/p0)^(−elasticity)`，复用 `profitBasis` 精确口径计算日净利；最大日净利并列取更接近原价、再取更低价。返回 `rows`（含最优价、档位、提升额/提升率、方向、状态）、`summary`、`csv`、`markdown`。
- `analyzeBreakEven(state, options)`：按 `fixedCostByMarket`、`targetProfitCny`、`promoDiscountPct` 计算保本与目标销量（向上取整）及对应收入；基线亏损单列 `unprofitable`，促销状态独立判定。返回 `rows`、`summary`、`csv`、`markdown`。

## v4.2 压力测试与清仓计划

从侧栏或数据大屏进入。两张面板都按当前来源重算，提供 CSV 下载与复制、Markdown 复制和全文预览。输入或来源变化会使先前的复制请求失效。参数与库存只保留在当前页面。空来源或输入错误会清除旧结果，无法计算的商品会列出原因。窗口较窄时可在表内横向滚动。

两项函数均挂在 `window.__ecCore`，只读当前来源和选项。返回值包含 `ok`、`errors`、`rows`、`summary`、`warnings`、`csv` 和 `markdown`。省略整个选项参数时使用默认配置。显式提供参数时必须传入对象，仅读取自有字段。两个接口都拒绝显式传入的 `undefined` 选项对象。四项压力变动、库存映射、目标天数、折扣上限和弹性只有在字段缺省时才使用默认值。预测窗口参数继续沿用 `forecastSnapshots` 语义。未知键和非法值会返回错误与空报告。CSV 沿用 `toCsv` 与 `csvSafeCell`，Markdown 表格经 `markdownText` 转义。金额沿用 `profitBasis` 和 `cnyFraction`。单项越界时隔离该商品，合计无法安全表示时返回空值并给出警示。

### runStressTest(state, options)

四项相对变动均为有限数字，默认 0，范围为 −90 至 500，包含端点。每件商品使用其所属市场的本地售价。

| 参数 | 变动对象 |
| --- | --- |
| `fxPct` | 市场保存的 `exchangeRate` |
| `costPct` | 人民币采购价 |
| `logisticsPct` | 基础运费和每公斤运费同步变化 |
| `commissionPct` | 佣金率，例如 10% 的佣金上调 10% 后为 11% |

- **汇率方向**　按 `exchangeRate × (1 + fxPct / 100)` 调整原始报价，保留既有换算方向。`CNY_TO_LOCAL` 报价上升时，同价折回的人民币收入减少。`LOCAL_TO_CNY` 报价上升时，人民币收入增加。美国演示报价由 0.139 调至 0.1529 时，89 USD 对应收入由 640.29 降至 582.08 CNY。
- **计算与排序**　先对两种情景的收入和净利分别换汇取分，再计算差额。净利率沿用定价矩阵的两位百分数，利率差以百分点表示。每种商品各计一件，按净利变化、市场 ID、商品 ID 升序排列。没有下降时 `worstProduct` 为 `null`。
- **风险标记**　`loss_new` 表示新亏损，`loss_deepen` 表示亏损扩大，`worsened` 表示净利下降且仍非负，`improved` 表示上升，`unchanged` 表示持平。`worsenedCount` 只统计同名标记。缺失项和越界项进入 `skipped` 并标明 `unavailable` 与原因，15 列 CSV 在可计算项后附上跳过项。
- **佣金上限**　以精确分数判断变动后的佣金率是否超出 [0, 1]。冲击恰好达到 100% 时只计算利润，不反推保本价。常规市场和原有利润接口继续要求佣金率低于 100%。

美国演示商品 `SKU-DEMO-001` 的基线净利为 501.42 CNY。按上表顺序分别单独上调 10%，净利依次为 454.20、499.62、495.74、495.02 CNY。四项同时上调 10% 后净利为 441.42 CNY，净利率由 78.31% 降至 75.83%。

### planClearance(state, options)

清仓计划与补货计划共享临时库存。来源切换时库存清空，删除商品时移除相应库存。清仓按未填库存为 0 处理，补货仍将留空视为缺数据。首次打开若只有当天快照，需要先积累足够的销量快照。

| 选项 | 默认值 | 范围与意义 |
| --- | --- | --- |
| `stockByProduct` | 空对象 | 键为当前来源的商品 ID，值为非负安全整数 |
| `targetDays` | 14 | 1 至 180 的整数 |
| `maxDiscountPct` | 30 | 1 至 90 的整数，表示最高降价百分比 |
| `elasticity` | 1.5 | 0 至 10 的有限数字，0 表示降价不增加日销量 |
| `days`、`minSamples`、`endDate` | 30、3、最新有效快照日 | 沿用 `forecastSnapshots` 的自然日窗口、有效日期数与截止日期 |

1. 按销量指标的下一日预测值除以 30 得到日均销量。库存为零、预测不足或非正、库存覆盖天数不超过目标时，分别列入 `excluded` 的 `NO_STOCK`、`SALES_INSUFFICIENT`、`NO_OVERSTOCK`。比较时保留分数，覆盖天数显示两位小数。超储行按覆盖天数降序、商品 ID 升序排列。
2. 从 0%、10%、20% 和最高降价中去重，筛出上限内的档位并升序排列。`campaignPrice` 将当地售价精确舍入到分。低于有效售价的档位列出原因。清仓天数为库存除以调整后日销量再向上取整，日销量乘数为 `1 + elasticity × discountPct / 100`。
3. 以未取整的单件净利判定是否严格盈利。整批利润先乘库存再换汇取分，避免逐件舍入累积误差。`baselineScenario` 为零折扣档，`recommended` 为价格有效、按期清完且盈利的最小折扣档。无解时推荐为 `null`，`reason` 为 `NO_FEASIBLE_DISCOUNT`。`reasonCode` 优先标明 `NO_CLEAR_WITHIN_TARGET`，有档位按期清完却无有效盈利方案时为 `NO_PROFITABLE_SCENARIO`。
4. 基线利润与库存合计覆盖全部可计算超储商品，推荐利润只计有推荐方案的商品。17 列 CSV 每个商品每档一行，含可行与推荐标记。Markdown 另列排除原因。

固定样例使用美国演示商品和另设的三天销量快照，每天记录的近 30 天销量均为 300。库存 200 件时日均 10 件，覆盖 20 天。默认四档分别需要 20、18、16、14 天，推荐降价 30%，整批净利为 65709.35 CNY。所有情景使用本地数据和输入假设，未接入真实平台 API。

第二轮本地执行 `node tests/run.js` 得到 `TOTAL PASS 520`，失败 0。原 450 项保持不变，新增 25 项压力测试、30 项清仓测试、15 项界面测试。逐项断言与实测输出见 [HANDOFF.md](HANDOFF.md)。

## v4.1 促销模拟与多市场定价矩阵

新增侧栏与数据大屏入口「促销模拟」「定价矩阵」。两个面板支持参数、结果卡片、情景表、安全CSV下载/复制和Markdown复制，空数据或非法输入立即清除旧报告并禁用导出；动态用户字段通过esc和既有decisionTable，表格沿用横向滚动容器。复制沿用面板修订号与请求序号，来源或参数改回原值仍使旧请求失效。数据仍为本地演示/导入数据，未接入真实平台API。

### simulatePromotion(state, marketId, productId, options)

挂在window.__ecCore。discountPct必填，严格接受1至95的有限数字；durationDays必填，1至90的数字整数。adSpend默认0，严格数字范围[0,1e9]；elasticity默认1.5，严格数字范围[0,10]，0表示无销量增量。数字字符串、null、非有限值、非法范围及未知选项均拒绝，返回ok:false、errors与空rows/csv/markdown。缺市场、商品、成本、正售价、汇率或至少3日的正销量预测均给明确原因。

- 促销价直接复用campaignPrice，现价乘折后比例后按十进制精确舍入到分；折后不足0.01时拒绝。
- 决策与理由：沿用allocateBudget的forecastSnapshots日均口径，dailyBaseline=下一自然日近30天销量预测值/30。baselineUnits=ceil(日均×天数)，promoUnits=ceil(日均×天数×(1+elasticity×discountPct/100))；两者均按整件向上取整，弹性为0时销量完全相同。整数有理数完成乘法与取整，不从显示值反推。
- 采购、物流、平台佣金和单件精确利润复用profitBasis。整场金额在精确单件金额乘件数后统一舍入到分，分项单独显示时可能出现尾差；广告费及所有促销输出金额均为所选市场当地币，不额外折CNY。
- baselineProfit为同天数、不促销、无广告的利润；promoProfit包含广告费；incrementalProfit为两种精确利润之差再舍入。roi=精确incrementalProfit/adSpend，为倍数，广告费0时null。
- breakEvenAdSpend以无广告促销利润减基线利润求得，向下取分；差额为负时null，表示不存在能使增量保本的非负广告费。该边界衡量增量利润，不以整场总利润代替增量。verdict按未舍入增量利润判断值得投放/保本/不建议，全部派生数字检查有限性，件数超安全整数则明确失败。
- 返回promoPrice、dailyBaseline、baselineUnits、promoUnits、revenue、procurementCost、shippingCost、commissionCost、totalCost、promoProfit、baselineProfit、incrementalProfit、roi、breakEvenAdSpend、verdict、warnings、基线/促销rows和安全导出；确定、只读，不写state。

固定样例：现价100、采购50、佣金10%、汇率1、物流0、三日近30天销量均30；折扣10%、10天、弹性10、广告100，得到促销价90、基线10件、促销20件、收入1800、总成本1280、促销利润520、基线利润400、增量120、ROI=1.2、增量保本广告费220。广告费219.99/220/220.01分别对应增量0.01/0/-0.01。

### buildPricingMatrix(state, productId, options)

挂在window.__ecCore。当前来源商品ID须唯一；商品显式币种须与原市场配置匹配，错配时返回明确错误与空报告；options仅接受targetMarginPct，默认20，严格数字区间[0,100)。对state.markets全部市场逐行复用profitBasis、calculateProfit、competitorPriceBands及buildPricingAdvice；同币种竞品只归属自身市场，缺项保留null和原因。

- 决策与理由：同一商品只有原市场售价，因此先按既有双向汇率将原价还原CNY，再换算到目标市场并舍入到分；原市场保留原价。采购价始终为CNY，目标市场采用自己的物流及佣金配置，所有情景以浅副本传入既有函数，不改原市场或商品。
- 每行包含marketId、market、currency、exchangeRate及exchangeDirection、costCny（采购加物流，不含佣金）、priceLocal、priceCny、netProfitCny、netMarginPct、competitorSamples、bandLocal、adviceLow/High、position、status、reasons和warnings。汇率字段保留原配置及其方向；成本/利润统一CNY，竞品价格带与建议区间始终为该行当地币。
- status为可定价/数据不足/缺汇率/缺成本。可定价表示成本利润可计算；建议区间仍可能不可行，此时端点null并给原因。无竞品仍可参考成本目标区间并警示，不伪造样本。缺原市场汇率时不把原价当成别的市场币种。
- 排序使用未舍入的精确利润率降序，完全同值按marketId升序；显示百分数同为40也不会掩盖真实高低，缺值排末尾。summary包含marketCount、priceableCount和bestMarketId；没有有效利润市场时最优为null。亏损市场保留负值。
- CSV通过toCsv/csvSafeCell，Markdown通过markdownText处理竖线、方括号、HTML和换行；所有派生数值有限性检查，确定、只读。

### Plus r10修复与兼容

- 安全百分数统一由safePercent转换后校验。行动清单与市场对比遇百分数溢出返回明确计算范围错误和空导出；通用报告、穿透报告、评分证据及利润敏感度同步封闭同类导出路径，缺失百分数明确说明。
- competitorPriceBands增加exact分位数，分子/分母为十进制整数字符串；区间取分、价格位置及保本底线比较直接使用精确值，最后才转Number展示。样例[75,75.00000000000001,75.00000000000001]的精确P25为75.000000000000005，下限75.01大于上限75，因此不可执行。
- 理论保本价与理论目标价允许0；可执行建议下限至少0.01，无竞品且目标0时区间为[0.01,0.01]并提示最小有效售价。全部feasible:true端点经既有calculateProfit售价校验回归。
- allocateBudget在报告顶层新增budgetCents、allocatedCents、remainingCents安全整数分，严格满足allocatedCents+remainingCents===budgetCents；保留旧totals结构。residualBudgetExact与remainingBudgetExact以{n,d}整数字符串保存余厘及完整余额；原budget减去投入的精确关系用有理数交叉相乘断言。页面余额直接显示原始精度，与Markdown一致，60.009投入60后显示0.009。
- 定价目标率统一[0,100)，HTML移除99.99的过严上界，由JS严格校验并用setCustomValidity同步控件；99.999有效，100无效。

第二轮实跑node tests/run.js：TOTAL PASS 450，退出码0；原371项及第一轮448项逐字保留，相对HEAD仅新增79项（R10-01至R10-15、PM01至PM26、MX01至MX22、V41-UI01至V41-UI16）。包括真实Promise子进程迟到/跨格式复制验证。完整名称和关键实测输出见HANDOFF.md顶部。真实浏览器窄屏视觉、系统剪贴板与真实下载未验证；DOM替身事件、滚动结构、转义、空态和错误态已验证。

## v4.0 预算组合与竞品定价建议

侧栏和数据大屏新增「预算分配」「定价建议」。预算可输入CNY金额、查看汇总及排除原因、下载或复制CSV、复制Markdown。定价可选择市场、商品和目标利润率，查看区间来源及警示，下载CSV或复制Markdown。输入错误时清空旧报告并禁用导出，切换来源或删除商品后重新计算。复制使用页面修订号和面板请求序号，参数或来源改回原值、切换CSV/Markdown时旧请求仍失效。迟到成功不覆盖提示，迟到失败不打开旧预览。已提交给浏览器的剪贴板写入本身无法取消，保护范围为页面提示、预览和回退。表格沿用横向滚动，侧栏增加独立纵向滚动，全部用户文本复用esc。数据仍为本地演示或用户导入，未接入平台接口。

### 预算接口与工程决策

导出为 window.__ecCore.allocateBudget(state, options)。budget必填，严格接受大于0且不超过1e12的有限数字。0、负数、数字字符串、空值、非有限数均拒绝。另支持days、minSamples、endDate，直接复用forecastSnapshots的默认窗口和严格校验，拒绝未知选项。非法参数返回ok=false、errors、空rows/csv/markdown。

- 决策与理由。跨市场预算必须使用统一币种，因此budget、unitCost、cost、预计利润和totals均为CNY。单位投入采用profitBasis的采购加物流成本，再计提按当前售价计算的佣金，使用已有双向汇率还原CNY。单位投入向上取到分，预算参与分配部分向下取到分，余厘原样保留在remainingBudget，保证不会透支。
- 月需求采用forecastSnapshots中sales的下一自然日数学预测值。sales原始指标是近30天销量，因此dailyDemand=predictionValue/30，monthlySales为同一值乘30还原的月销量情景。至少3个有效日期，缺日不补零，样本不足、预测非正、缺价格或成本均进入excluded，不用当前商品销量补历史。
- 候选整月利润采用精确单件利润乘monthlySales，再折算CNY。排序回报率roi为该候选整月利润除以分币单位投入，用整数有理数比较降序，同值按商品ID升序。贪心一次购买floor(剩余分币预算/单位分币成本)件，继续用余款尝试后续更便宜商品，不设置额外采购上限。
- 决策与理由。为避免购买件数重复放大同一月需求，已分配行的expectedSales=min(units, monthlySales)，每件最多售出一次，expectedMonthlyProfit采用精确单件利润乘expectedSales；超出预测月需求的库存给占款警示。candidateMonthlyProfit保留排序所用的整月需求利润，roi是排序指标，组合实际资金回报应使用行预计利润除以cost。paybackDays=cost/该行精确月利润×30，只是恒定月利润假设下的静态估算，无法表示时为null，不代表销售、收益或交期承诺。
- 零或负单件利润、零投入无法计算回报率、成本或利润超出范围均有排除原因。rows只含实际分配行，包含productId、name、unitCost、units、cost、expectedMonthlyProfit、roi、paybackDays、expectedSales、monthlySales、dailyDemand、candidateMonthlyProfit和currency。totals提供allocatedCost、remainingBudget、expectedMonthlyProfit、itemCount，其中itemCount为配置总件数。空商品正常返回空列表、预算全额余额和说明。
- CSV包含分配与排除行，通过toCsv/csvSafeCell。Markdown包含汇总、明细、排除原因与模型警示，用户字段通过markdownText。不修改state、权重或快照，没有随机源或当前时间依赖，所有参数仅在页面或本次调用中生效。

固定样例为售价100、采购价50、佣金10%、汇率1、物流0、三日sales均30。预算600对应单位投入60、10件、资金600、预计月利润400、排序roi=20、静态回本45天。预算6000对应100件，月利润只计30件可售数量即1200，并警示库存占款。

### 定价接口与区间规则

导出为 window.__ecCore.buildPricingAdvice(state, marketId, productId, options)。市场和商品必须存在且匹配、商品ID唯一；缺价格、采购价、物流参数、佣金或汇率均返回明确errors和空导出。options仅接受targetMarginPct，默认20，严格数字范围为[0,100)。

- 复用competitorPriceBands的同市场同明确币种、每独立竞品最新记录及R-7分位数口径，保留sampleCount、p25、median、p75。样本少于3个时ok仍为true，但status=insufficient并警示暂定参考。无竞品位置为「无竞品」。
- 复用profitBasis/profitFloor和minimumCentPrice计算保本价、目标价。建议下限为max(0.01,保本价,P25)并按精确分位数向上取分，上限优先采用P75并向下取分；无竞品时回退到目标价。lowerSource和upperSource明确记录「保本价/竞品P25」与「目标价/竞品P75」。目标价是独立利润参考，不在已有市场带上沿之外额外扩大区间。
- 下限大于上限或没有可计算上限时feasible=false、suggestedRange两端均为null，原lowerBound/upperBound仍保留供核查并明确警示。保本价本身不可计算时返回ok=false，避免给出虚假成本底线。
- 当前位置独立依据市场带判定。低于P25为「低于下限」，P25至P50含端点为「带内低位」，高于P50至P75含上端点为「带内高位」，高于P75为「高于上限」。该位置描述市场位置，建议区间另受成本底线约束。
- 返回商品、市场、币种、当前价、价格带、保本价、目标价、区间、来源、位置、状态、warnings及rows/csv/markdown。CSV与Markdown复用现有安全工具。函数确定、只读，不替代合规核查或真实需求验证。

固定竞品[60,80,100,120]给出P25=75、中位数90、P75=105。上述成本商品建议75至105，当前价100为带内高位；采购价80时保本价88.89，建议88.89至105；采购价100时成本底线超过市场上沿，返回无可行交集。

### Plus r9修复

- 调价在生成报告前递归校验所有派生数值、净利率百分数及差值。1e-305这类溢出返回计算范围错误；原利润无法表示时保持null并提示数据不足，CSV/Markdown/页面均使用安全结果。
- 情景与档位先检查长度上限再Array.from展开空槽，稀疏数组严格失败，无BigInt异常。
- profitStatus依据精确整数利润返回亏损/保本/盈利，独立保留分币保本价警示，并同步页面、CSV、Markdown。即使保本价超上限仍提示精确亏损。
- 敏感性CSV独立列出最敏感维度、本次扰动维度、情景编号、需求/竞争/物流权重；绝对档位与相对扰动都用decimalUnits整数有理数四舍五入到基点。
- 市场profitCount采用profits.length，missingProfits给出商品ID及缺价格/采购价/物流/佣金/汇率等原因，页面、CSV和Markdown显示实际有效分母与排除原因。

本轮真实运行node tests/run.js得到TOTAL PASS 371、FAIL_COUNT=0、退出码0，原322项断言完整保留，新增Z01–Z10、B01–B15、PA01–PA12、V40-UI01–V40-UI12，共49项。完整名称和验收输出见HANDOFF顶部。真实浏览器窄屏视觉效果未验证，Node VM页面交互和静态滚动样式已验证。

## v3.9 调价模拟与权重敏感性

侧栏与大屏新增「调价模拟」「权重敏感性」。两面板均支持参数、结果表、错误与空态、安全CSV、完整Markdown复制及复制受限时的全文选中回退，切换来源后按当前数据重算。所有参数只在当前页面使用，不写入v3存档。表格沿用横向滚动容器，用户文本通过esc转义。

### 调价情景模拟接口

导出为 window.__ecCore.simulatePriceChange(state, productId, newPrice, options)。商品必须存在于当前来源且ID唯一，当前售价必须可用，市场和币种必须匹配。newPrice严格接受大于0且不超过1e12的有限数字，数字字符串、空值、非有限值均拒绝。非法参数返回ok=false、errors、空rows/csv/markdown。

- options.scenarioPrices可传0至21项售价，逐项执行相同价格校验，保持输入顺序和重复项。省略时按当前价的90%、95%、原价、105%、110%生成情景，变化价按既有促销金额口径舍入到分，原价档保持原始精度。默认档位因极小价或上限而无效时略过并明确警示，仍保留有效原价；显式输入的非法档位严格报错。
- options.targetMarginPct默认20，严格接受[0,100)内的数字百分数；weights省略时沿用当前已应用权重，显式权重须为三项非负数字且合计100%。
- current和simulated包含售价、采购及物流成本landedCost、物流成本、平台佣金、单件净利润、净利率、保本ROAS、保本价、目标价、盈亏判断、加权分、完整规则分、竞争维度分、竞品价格定位与警示。difference返回对应数值变化，缺任一侧时为null。利润率变化按百分点两位小数后以比例返回。
- scenarios是输入顺序的逐档结果；rows按当前、模拟、情景顺序用于导出。suggestedRange.min为保本价，max为目标价。目标因佣金与目标率之和过高而不可达时max为null并警示。低于保本分币价时提示风险；非正利润无有限保本ROAS。此区间是成本目标参考，不代表最优定价。
- 复用evaluateProduct内的calculateProfit、完整双评分与competitorPriceBands。保本及目标反推走既有profitBasis/profitFloor，与computeFloorPrice共用minimumCentPrice，保留原始整数成本而不先舍入K。ROAS复用adBreakEven的精确整数利润，80.30÷20仍为4.02。
- 售价会影响物流成本占比和竞品价格定位，需求热度、竞品数、销量等保持现有值，不推断需求弹性。缺维度不计完整分数；缺成本或佣金时相应利润、费用为null，保留数据不足提示。币种来自所属市场，仅包含现有采购、物流及佣金口径，没有虚构广告或额外平台费用。

### 权重敏感性接口

导出为 window.__ecCore.analyzeWeightSensitivity(state, options)。复用evaluateProduct取得基准维度，逐情景调用computeWeightedScore；缺维度商品单列unscored，baseScore/baseRank为null，即使该维度权重为0也不参与排名。空商品返回空结果及说明，无有效权重严格报错。

| 选项 | 口径 |
| --- | --- |
| delta | 默认0.1，严格接受0.01至1的数字比例，表示每个维度基准权重分别相对减少和增加该比例。 |
| levels | 可选1至21项0至100的数字百分数，为每个维度依次设置的绝对权重档位；与显式delta互斥。 |
| weights | 默认使用state.settings.weights，须为三项有效数字且合计100%。 |
| topN | 默认5，1至100的整数，仅影响最敏感商品汇总数量。 |

- 固定情景顺序为需求、竞争、物流，每维先减后增，或按levels输入顺序。目标权重限制到[0,100]并保留百分数两位小数，其余权重按基准比例分配剩余基点，最后一项补余，合计精确为100。其余两项基准均为0时等分余量，奇数基点先给固定维度顺序中的第一项。零权重的相对扰动仍为0，重复情景保留。
- 基准与各情景均按完整分值降序、商品ID升序赋连续排名，同分按ID决定顺序。每商品返回baseScore、baseRank、maximumRise、maximumDrop、rankChangeMagnitude、maxScoreChange、mostSensitiveDimension及按输入顺序排列的cases。最大排名幅度取最大上升和最大下降中的较大值；最敏感维度取相对基准最大绝对分差，分差相同时保留固定维度顺序中的第一项，全无分差时为null。
- rows按排名变动幅度降序、ID升序稳定排序。summary.mostSensitive返回Top N；averageRankChange为全部有效商品、全部情景的绝对名次变化均值；stableRatio为所有情景均无排名变化的商品占比；isStable表示该占比是否为100%。无有效评分时这三项为null，不伪装为零变动。
- CSV包含商品汇总、逐情景分值与排名、缺失商品原因；Markdown同时列出权重、商品汇总、逐情景详情与数据不足清单。两种导出复用toCsv/csvSafeCell及markdownText。

### Plus r8修复与兼容说明

- 快照改为一次遍历建立商品、日期聚合Map，各指标独立sum/count并沿用同日r2均值；每个商品只排序一次日期。forecastSnapshots、planRestock、compareMarkets及buildActionList的同步调用链共用上下文，renderAll在一次刷新中共享日聚合、预测和行动结果，finally释放，不跨刷新保存陈旧结果。aggregateSnapshots本身也改为每次调用单次扫描，继续复用同一均值工具。长快照回归检查结果与扫描次数，不使用绝对耗时阈值。
- compareMarkets新增averageNetProfit、medianNetProfit、可追溯productIds；只在单市场、单币种内聚合有效单件净利润，保留0和负值。均值和偶数中位数复用精确十进制舍入到分，无样本返回null；两个金额字段加入排序白名单、页面、CSV和Markdown。[40,80]对应60/60，[-20,0,100]对应26.67/0。
- forecastSnapshots保留原始predictionValue，新增displayPredictionValue。价格、销量展示下限为0，评分展示在[0,5]内，超界明确警示，页面和两种导出同时表达数学值与展示值。
- 显式空字符串、null或非规范endDate均拒绝；市场排序字段与方向仅undefined使用默认，null严格拒绝。
- buildActionList继续保持rows不包含全缺数据商品与excluded计数，另返回excludedRows。行动面板显示待补数量和清单；混合数据CSV包含排除原因，全缺数据时保留主导出禁用契约，可用新增「导出待补数据 CSV」入口导出。
- stockByProduct严格接受非负安全整数数字，数字字符串、负数、非整数、非有限数和布尔值均拒绝；null、undefined、空字符串约定为库存缺失。页面在调用纯函数前用现有parseCountValue转换有效输入文本，非法文本保留并报错，留空仍表示缺失。决策与理由为执行第二轮验收的严格类型要求，并保持输入框可用；提前期、安全天数、覆盖天数、箱规维持严格数字整数。
- K09、X02、X05原断言完整保留，追加J09–J11检查完整转义片段、完整报告相等及回退报告的来源、固定商品ID和金额。

第二轮实跑node tests/run.js得到TOTAL PASS 322、FAIL_COUNT=0、退出码0。原281项测试代码与退出逻辑逐字保留，新增41项，测试文件仅追加182行。J01–J12覆盖r8，PC01–PC14覆盖调价，WS01–WS10覆盖权重，V39-UI01–V39-UI05覆盖页面。完整名称与真实输出见HANDOFF顶部。真实浏览器窄屏视觉效果未验证，Node VM页面事件、转义、空态与来源切换已验证。

## v3.8 补货计划与市场组合对比

侧栏新增「补货计划」和「市场对比」，数据大屏提供两个入口，趋势区也可进入补货计划。补货面板可填提前期、安全天数、到货后覆盖天数、箱规和逐商品库存，显示缺货警示、汇总卡、列表、CSV 下载与 Markdown 复制。市场面板提供表格、排序切换、下载及复制。窄屏表格沿用横向滚动容器，动态文本统一转义，非法参数清空结果并禁用导出。

### 补货计划接口与口径

`window.__ecCore.planRestock(state, options)` 复用 `forecastSnapshots` 的有效日均值 `points`，不重新实现回归。快照的 `sales` 是近30天销量，因此日均需求取有效日期的近30天销量均值再除以30，采用已观测均值，不使用外推值。各商品至少有3个有效日期，同日只算一个点，缺指标不补零。无快照、销量不足或库存缺失时返回数据不足行，建议量、缺货日期和资金保持null。真实观测全为0时明确标记 `no_demand`，建议量0，可售天数和缺货日期为null。

| 选项 | 默认值与校验 |
| --- | --- |
| `leadDays` | 14，0至3660的整数，允许即时到货。 |
| `safetyDays` | 7，0至3660的整数。 |
| `coverageDays` | 30，1至3660的整数，表示到货后目标覆盖期。 |
| `packSize` | 1，1至1,000,000的整数，1表示按单件补货。 |
| `stockByProduct` | 商品ID到非负安全整数数字的映射，数字字符串拒绝；null、undefined、空字符串表示缺失，未知ID或非法库存严格报错。页面边界转换有效数字文本。 |
| `days` / `minSamples` / `endDate` | 直接复用预测接口的窗口、最少有效日期数和基准日校验，默认30天 / 3个日期 / 最近有效快照日。 |

**决策与理由** 现有v3商品结构没有库存字段，库存仅通过本次选项或页面临时输入提供，切换来源后清空，不扩展备份格式。不提供服务水平百分比，现有数据不足以推算统计置信度。安全天数是明确的经营假设。

- 目标库存 = 日均需求 ×（提前期 + 安全天数 + 到货后覆盖天数）。建议量 = 向上取整到箱规倍数的 max（目标库存 − 当前库存，0）。安全库存件数 = ceil（日均需求 × 安全天数）。数量判断采用既有十进制整数工具，避免浮点边界多进一件。
- 可售天数 = 库存 ÷ 日均需求。库存视为计划基准日库存，从该日开始消耗，预计缺货日 = 基准日 + floor（可售天数）个自然日。可售天数小于等于提前期列为 `urgent`，小于等于提前期加安全天数列为 `watch`，其余为 `normal`，数据不足为 `unknown`。这是恒定需求情景，不包含在途库存、季节性和交期波动。
- 采购资金 = 建议量 × 采购价，币种统一为CNY，复用精确两位小数舍入工具，不包含物流、税费和广告。缺少有效售价或采购价时资金为null并警示，数量仍可独立计算。这里额外要求有效售价，以免不完整商品被误读为可直接执行的采购决策。
- 按风险 `urgent → watch → normal → unknown`、建议量升序、商品ID升序稳定排序，缺建议量在同级末尾。超出安全整数或金额 / 日期表示范围时返回空指标并警示。
- 成功返回 `rows`、`summary`、`source`、`asOfDate`、说明及两种导出。行含样本数、日均需求、库存、可售天数、安全天数 / 库存、提前期、覆盖期、箱规、建议量、缺货日期、资金、风险、状态和警示。汇总含商品 / 已知计划 / 数据不足 / 超范围 / 紧急 / 需补货计数，以及已知数量和已知资金合计。没有可计算项时合计为null，部分资金可得时仅汇总已知项，并返回 `knownFundsCount`。非法选项返回 `ok=false`、`errors`、空行及空导出。

### 市场对比接口与口径

`window.__ecCore.compareMarkets(state, options)` 返回每个已配置市场的商品数、有评分数、平均加权分、有效利润数、平均净利率、竞品条数、有效价格样本数、价格带覆盖率、风险 / 合规提醒商品数和快照覆盖天数。复用行动清单提供的完整评分和既有利润结果，不复制评分或利润公式。空市场 / 全缺数据的均分和利润率为null，附数据不足说明。

- `sortBy` 白名单为 `marketId`、`productCount`、`scoredCount`、`averageWeightedScore`、`averageNetMargin`、`competitorCount`、`competitorPriceCount`、`priceBandCoverage`、`riskWarningCount`、`complianceWarningCount`、`snapshotDays`、`averageNetProfit`、`medianNetProfit`。默认按平均加权分排序，`direction` 默认 `desc`，也接受 `asc`。缺值始终末尾，同值按市场ID升序。非法排序字段和方向严格报错并返回空导出。
- `weights` 省略时沿用当前已应用权重；`days`、`endDate` 复用快照预测的窗口校验。重复市场ID严格拒绝，无法归属已配置市场的商品仅计入汇总 `unassignedProductCount`。
- 加权均分只使用维度完整的评分，缺任一维度即使权重为0也不计分。利润均值只使用既有利润计算成功项。均分保留两位小数，平均净利率按百分数保留两位小数后以比例返回，与页面展示精度一致。不同币种不相加利润金额。
- 竞品条数统计匹配市场的当前来源原始记录；有效价格样本复用 `competitorPriceBands` 的最新记录、同明确币种、有效价格规则。价格带覆盖率 = 可得到既有价格定位的商品数 ÷ 本市场全部商品数，空市场返回null。
- 风险计数为 `medium` / `high` 商品数；合规提醒计数复用类别关键词与通用提示，按非通用品类商品数计，不代表违规认定。快照覆盖天数为预测窗口内、归属商品至少有一个有效指标的不同日期数，重复同日不累加，缺日不补。默认窗口截至当前来源最近有效快照日的30个自然日。
- 返回 `rows`、`summary`、来源、排序字段、方向、基准日、说明、`csv` 和 `markdown`。汇总提供市场 / 商品 / 有评分 / 有利润 / 数据不足市场 / 未归属商品计数。无市场时返回空列表与说明。

两接口均只读，CSV复用 `toCsv` / `csvSafeCell`，Markdown复用 `markdownText`，HTML文本复用 `esc`。v3存档、演示数据标识和离线运行均保持。运行 `node tests/run.js` 实测 `TOTAL PASS 281`、退出码0，原251项断言保留，新增R01–R15、K01–K10、X01–X05共30项。完整测试名称与实测样例见HANDOFF顶部。

## v3.7 趋势预测与选品行动清单

数据大屏的「趋势与行动」卡可进入两个新面板。「趋势与雷达」下方新增「趋势预测」，支持商品和周期筛选、CSV 下载、Markdown 预览与复制。侧栏新增「行动清单」，包含 P0 / P1 / P2 计数、市场与级别筛选、排序分值选择、CSV 下载与 Markdown 复制。计数和导出跟随筛选。复制受限时展开并选中全文。切换演示 / 已导入来源后重新计算，两类报告和筛选均不写入业务存档。

### 快照趋势预测

生产入口为 `window.__ecCore.forecastSnapshots(state, options)`。成功返回 `ok`、`errors`、`source`、`days`、`minSamples`、`endDate`、`rows`、`warnings`、`message`、`csv` 和 `markdown`。无商品时返回空 `rows` 与说明。非法选项或重复商品 ID 返回 `ok=false`、错误说明、空 `rows` 和空导出。

| 选项 | 口径 |
| --- | --- |
| `days` | 窗口自然日数，默认 30，接受 1 至 3660 的整数。 |
| `minSamples` | 每指标最少有效日期数，默认 3，接受 3 至 3660 的整数。 |
| `productId` | 默认空字符串，逐商品分别预测全部当前来源商品。指定 ID 时只计算该商品。 |
| `endDate` | 可选的有效 `YYYY-MM-DD` 日期。省略时取所选商品最新有效快照日。窗口含终点及之前 `days-1` 个自然日。 |
| `metricLabels` | 可选显示名称映射，仅允许 `price`、`sales`、`rating` 的非空文本，不改变指标含义。 |

- 只预测既有快照字段 `price`、`sales`、`rating`。其中 `sales` 是当日记录的近 30 天销量，同日聚合为均值。先用既有严格数字 / 计数 / 日期解析排除非法值，再复用 `aggregateSnapshots` 的两位小数日均值。缺指标和缺日不补零，不借用商品当前值填补历史。
- 逐商品、逐指标拟合。价格保持原值，不跨商品或币种混算，不换汇。价格单位沿用当前商品市场配置。旧快照未记录历史币种，市场币种发生变化时需另行核对历史记录。
- `rows` 每项包含商品 / 市场 / 指标、`sampleCount`、有效日期范围、有效日均值 `points`、每日 `slope`、`intercept`、`rSquared`、`predictionDate`、`predictionValue`、`status`、说明和警示。x 为距该指标首个有效日的自然日数，截距对应 x=0。按最小二乘计算，预测该指标最后有效观测日的下一自然日，缺日保留真实日期间距。
- 少于 `minSamples` 个有效日期时 `status=insufficient`，系数及预测均为 `null`。同日重复记录只算一个点，因此无法凑足样本。x 方差为零时也不预测。水平序列仍可预测常量，但 R² 分母为零，返回 `null`。数值或日期超界返回 `status=unavailable` 与空预测。
- 负预测保留数学值，并在结果、CSV、Markdown 和页面明确警示。回归系数和预测返回未额外舍入的数值，页面复用 `fmtNum` 展示。线性外推只反映已有快照趋势。

### 选品行动清单

生产入口为 `window.__ecCore.buildActionList(state, options)`。可选 `marketId` 和 `level`（空字符串表示全部，级别限 P0 / P1 / P2），`scoreMode` 默认为 `weighted`，也可设为 `rule`。`weights` 省略时读取当前已应用权重，沿用三项 0–100 且总和恰好 100 的校验。非法权重或选项严格返回空结果与空导出。

成功返回 `rows`、筛选后 `counts`、全缺经营字段的未分档数量 `excluded`、`scoreMode`、说明及两种导出。每行包含商品 ID / 名称、市场、币种、最高级别、完整分值及档位、两种评分、净利 / 净利率、保本价、20% 目标价、竞品定位、`reasonCodes`、带中文说明的 `reasons` 及 `actions`。

每件商品汇总全部触发原因，取其中最高优先级。下表顺序同时作为每行原因的固定顺序。

| 级别 | 原因编码 | 固定触发规则与建议 |
| --- | --- | --- |
| P0 高优先 | `HIGH_RISK` | 现有 `riskLevel=high`，优先核实风险与准入材料。 |
| P0 高优先 | `NEGATIVE_PROFIT` | 既有利润计算判断广告前亏损，核实成本并参考保本 / 目标价。 |
| P1 关注 | `DATA_INSUFFICIENT` | 利润、加权分或完整规则分任一不可得，列出待补项并重算。 |
| P1 关注 | `LOW_MARGIN` | 可计算且未亏损，广告前净利率低于 20%，参考 20% 目标价。 |
| P1 关注 | `LOW_WEIGHTED_SCORE` | 完整加权分低于既有 B 级下限 55，复核三维。 |
| P1 关注 | `LOW_RULE_SCORE` | 完整规则分低于既有谨慎考虑下限 60，控制测款规模。 |
| P1 关注 | `MEDIUM_RISK` | 现有 `riskLevel=medium`，补充证据并复核。 |
| P1 关注 | `ABOVE_PRICE_BAND` | 既有 `competitorPriceBands` 判断售价高于同市场同明确币种 P75，核实定位。 |
| P2 观察 | `COMPLIANCE_REVIEW` | 既有关键词识别为非通用品类，复用通用认证提示安排复核，不认定违规。 |
| P2 观察 | `ROUTINE_REVIEW` | 没有其他触发原因，持续记录与复核。 |

**决策与理由** 规则阈值复用既有评分档位及 20% 利润目标，避免引入新的评分公式。按级别、所选完整分值、ID 全部升序排列，同级缺分值排末尾，ID 按字符串码位比较，保持结果可复现。部分规则分不作为完整分值，缺任一维度即使该维权重为零也无加权总分。缺竞品价时定位标为数据不足，不把缺价当低价。全缺经营字段且无有效风险等级的商品不分档，空商品 / 全缺数据返回空列表与说明。

两类 CSV 均复用生产 `toCsv` / `csvSafeCell`，用户文本的四种公式前缀均受保护。Markdown 复用 `markdownText` 压平换行并转义特殊字符，页面动态表格与选项复用 `esc`。所有计算均在本机完成，保留 schemaVersion 3 与「演示数据」标识。

验证命令为 `node tests/run.js`。本版新增 F01–F16、L01–L13、W01–W05 共 34 项固定回归，原有 217 项断言逐字保留，实跑合计 `TOTAL PASS 251`、退出码 0。新测试名称与验证记录见 HANDOFF.md。

## v3.6 选品对比与模拟

从侧栏或「五维穿透卡」打开「选品对比与模拟」。评分卡初始勾选当前来源的前 3 件商品（不足 3 件时全部勾选），可以改选 2 至 5 件。在「双评分」应用权重后，评分卡会重新排名。点击「模拟此商品」可将该商品带入下方的情景模拟。临时选择和情景参数不写入备份，切换模拟商品会重置参数，避免将券额和广告费沿用到其他币种。

- `window.__ecCore.compareSelectionCandidates(state, productIds, weights)` 默认读取 `state.settings.weights`。结果的 `rows` 包含商品编号、名称、市场、原始指标 `raw`、维度分 `dims`、缺失项 `missing`、总分 `score`、等级 `grade` 和排名 `rank`。三维依次为需求热度、竞品数、物流成本占售价的比例。总分按一位小数降序，同分并列跳号（1、1、3），并列商品按 ID 升序显示。缺任一维度时保留其他维度分，总分、等级、排名均为 `null`。重复 ID、超过 5 件有效商品或不足 2 件均严格拒绝，返回空结果与空导出；不存在的 ID 提示并跳过。可导出防公式注入的 `csv` 或复制转义后的 `markdown`。
- `window.__ecCore.simulateCampaign(state, productId, params)` 接受降价百分比 `discountPct`（大于 0、小于 100）、每件券额 `coupon`、整场广告费 `adSpend`、广告后目标利润率百分数 `targetMarginPct`（0 至小于 100）。后三项省略时取 0，显式空值或非法参数会返回 `ok: false` 与 `errors`，不输出估算值。金额使用商品市场币种。先降价再减券，折后价四舍五入到分。
- 模拟的 `netProfit`、`netMargin` 和 `targetPrice` 为广告前口径。利润率以比例返回，`breakEvenAcos` 以百分数返回。固定广告费由整场销量分摊，按未舍入的利润计算满足目标的最小正整数销量 `minUnits`，并给出该销量下的广告后单件利润 `afterAdProfit` 和利润率 `afterAdMargin`。目标填 0 可查看保本销量。无法达标时查看 `gap` 和 `warnings`。结果支持复制，浏览器拒绝自动复制时会选中全文。

## v3.5 离线数据健康度自检

打开「规则与设置」顶部的「离线数据健康度自检」，同时查看演示数据和已导入数据。面板按错误、警告排序，显示前 20 项和对应的来源、记录编号、数组索引及字段。展开预览可查看完整 Markdown，也可复制或下载报告。浏览器拒绝自动复制时会选中全文。修正数据后可点击「重新检查」。

- 自检只读取当前状态和本次加载时的隔离提示，不会修改记录、补零、换算币种或写入本地存储。已隔离记录的位置指向隔离前的存档。加载时已经归一的字段无法从当前状态还原原始拼写。
- 检查市场 ID、配置冲突、商品与竞品的市场引用、竞品币种、重复别名、编号首尾空格、计数、价格和权重。商品售价须大于零，采购价和竞品价格可为零。计数须为非负安全整数。选填指标缺失列为警告，非法数值列为错误。
- 同一来源内检查快照与商品的对应关系。首次使用时的空列表正常。有商品且来源已更新但没有快照，或单条快照没有任何指标时会提示。以来源更新时间为基准，仅在一件商品的最新非空快照落后超过 30 天时提醒，避免对历史记录逐条报警。
- 单个来源的快照超过 10,000 条或其紧凑 JSON 的 UTF-8 体积超过 5 MiB 时，建议先备份再归档。体积只统计该来源的快照，完整备份还包含其他数据。

`window.__ecCore.diagnoseDataHealth(state)` 返回 `{issues, counts, healthy}`。每项包含 `code`、`severity`、`message`、`location`、`suggestion`。`counts` 汇总市场、商品、竞品、快照数及错误、警告、总问题数。将结果传入 `window.__ecCore.healthReportMarkdown(report)` 可生成分组报告，无问题时显示「未发现异常」。

## v3.4 选品诊断

在「五维穿透卡」选择商品，页面上方的「选品诊断」随当前来源、商品和已应用权重更新。切换到没有商品的来源时隐藏面板。步长仅在本次页面中生效。所有计算在本机完成，保留原有 v3 备份格式。

- **利润敏感性矩阵**按售价分行、采购价分列。默认售价变化为 −10%、−6%、−2%、+2%、+6%、+10%，采购价变化为 −10%、−5%、0、+5%、+10%。可调整两轴步长，导出每个组合一行的 CSV。采购价用 CNY，售价和单件利润用市场币种。毛利率按现有商品利润口径计算，扣除采购、物流、平台佣金，未扣广告费。盈亏看舍入前的利润符号。
- **竞品价格带**只使用当前来源中币种明确、匹配市场配置的记录，按市场与商品 ID 取最新记录，同日取后录入的一条，再剔除非正价。每组独立计算 R-7 线性插值四分位数。售价分位为（低价样本数 + 0.5 × 同价样本数）÷ 样本数，P25 和 P75 均算带内。只有匹配商品市场和币种的分组显示定位。下方原有分布卡保留未标币种旧档的历史统计。
- **Markdown 诊断**可预览、复制或下载。广告保本 ACOS 采用当前商品广告前净利率，亏损时提示没有可用预算。未引用独立广告估算器的示例参数。浏览器拒绝自动复制时会选中原文，可手动复制。

生产函数从 `window.__ecCore` 调用。

| 函数 | 入参与结果 |
| --- | --- |
| `profitSensitivityMatrix(product, market, options)` | 可选的 `priceLevels` 默认为 6，也接受 1 至 11 的奇数。`costLevels` 默认为 5，可设为 3 以计算低、中、高三档采购价。`priceStepPct`、`costStepPct` 默认为 4 和 5。成功返回 `rows[].cells` 与 `columns`，失败返回 `ok: false`、错误码、提示和空网格。 |
| `sensitivityMatrixCsv(matrix)` | 接收成功的矩阵，按现有 CSV 防公式注入规则输出文本。 |
| `competitorPriceBands(rows, product, markets)` | 返回 `groups`、当前匹配组 `current` 和排除数 `excluded`。无匹配样本时 `current` 为 null。 |
| `buildDiagnosisMarkdown({product, markets, competitors, weights, source})` | 返回 Markdown 原文。缺失的指标显示「数据不足」。 |

## v3 功能

- 启动时自动迁移 v2.1 本地存档，保留渠道、上下架状态、待优化标记、标签和需求来源。旧商品进入演示区，损坏 JSON 先备份再重置。
- 演示区与已导入区分开，商品空数据不伪造结论，大屏商品与竞品指标各自独立空态（无商品但有竞品时照常显示竞品统计）。导出范围跟随当前来源和筛选，大屏按币种计算平均售价。
- 8 个可编辑市场预设，包含币种、汇率方向、佣金率、基础物流费、每 kg 费用、价格区间和生效日期。
- 利润使用 K = 采购价 × 有效汇率 + 物流基础费 + 重量kg × 每kg费用。净利、净利率和保本价可独立查看，20% / 30% / 40% 目标价分别判断，不可达项显示“—”。
- 规则评分 8 项满分 90。两套评分的物流占比均为（基础物流费 + 重量kg × 每kg费用）÷ 售价。需求、竞争、物流权重均须填写 0–100 的数字，合计恰好 100%。
- 竞品文件支持 CSV / JSON，逐行校验并提示错误。有效行只写入已导入区并自动切换来源，重复记录按市场、商品 ID 和采集日期覆盖。手工操作作用于当前区。
- 趋势仅聚合每日快照，首次使用以圆点展示当天数据，缺日断线。任一周期缺销量或前期均值为 0 时环比显示“—”。雷达绑定实际维度并提供表格。
- CSV 与 HTML 报告使用当前已应用权重，包含评分、利润、各项目标价、来源、市场及权重快照。
- v3 保持离线，不连接平台 API，不执行抓取。XLSX、服务端鉴权和实时授权采集留待后续版本。

## 使用

直接双击 `dist/index.html`，或运行 `python -m http.server 4173 --bind 127.0.0.1 --directory dist`。回归测试运行 `node tests/run.js`。

在「报告与备份」中可导出全部状态 JSON。文件恢复仅接受完整 v3 备份，校验版本、结构、字段和取值后，先保存当前状态，再写入新状态。校验或写入失败时保留原状态。恢复成功后可通过「下载恢复前备份」取回上一份状态。再次恢复会更新这份备份，内存模式下备份仅在当前页面有效。
