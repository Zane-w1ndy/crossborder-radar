# HANDOFF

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
