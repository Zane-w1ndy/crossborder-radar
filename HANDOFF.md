# HANDOFF

## 总目标与验收标准

升级为离线单文件 v3，所有数字由本地状态计算，演示数据与导入数据隔离，生产核心可由纯 Node 测试调用。

## 已完成改动

dist/index.html 完成状态迁移、8 市场配置、利润、双评分、竞品导入和 CRUD、每日快照、雷达、CSV/HTML/JSON 导出。tests/run.js、README.md、VERSIONS.md、THIRD_PARTY_NOTICES.md 已更新。

## 已运行验证与真实结果

node --check 内联脚本通过。node tests/run.js 实际结果为 16 个 PASS。Chrome headless 直接加载 file URL，DOM 含 v3、双评分、演示商品和真实计算结果，截图已生成到临时目录。Edge 未安装。受限运行器中 python http.server 启动后无法被另一进程连接，因此未记录 curl 200。

## 未完成事项与下一步第一条指令

XLSX、平台实时抓取、服务端鉴权和部署上线属于范围外。部署与 GitHub 推送按项目约定交由后续链路处理。

## 关键约束与排雷结论

不混合 demo/imported，不生成随机历史快照，CSV 对 = + - @ 前缀加单引号，HTML 用户字段统一经过 esc()。市场参数为本地演示配置，不代表官方费率或实时汇率。