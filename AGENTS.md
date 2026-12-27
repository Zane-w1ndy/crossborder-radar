# 项目约定：跨境雷达 · CommerceOS（Orca Site 项目）

本文件适用于在 `crossborder-radar` 站点目录中运行的 Codex / 工作代理会话（free.pirten.com）。

## 项目要点
- 当前为纯前端单文件原型：`dist/index.html`（内联 CSS/JS，无外链、无需构建）；`dist/index.html` 必须保持可直接双击打开。
- 数据全部是本地演示数据（localStorage），不得声称已接入真实平台 API；界面需保留「演示数据」标识。
- 站点部署：在 Orca 会话中通过 sites 工具推送并部署，部署后必须给出访问地址与 commit SHA；GitHub 同步到私有库 `Zane-w1ndy/crossborder-radar`。
- 每完成一代版本：更新 `VERSIONS.md`、`README.md` → git commit → 重新部署并验证 → 推 GitHub。
- UTF-8 读写（Windows 读文件时显式指定 UTF-8 编码）。

## 高通过率与多 Agent 避坑规则（来自 free.pirten 官方守则，必须遵守）
1. **在同一会话里完成开发和验证**：从改代码到跑测试，至少 2 轮用户对话；助手回复和工具调用合计至少 15 轮。单轮问答、只查一行或不用工具的短话留在主会话；不要开只有一两轮就结束的短会话。
2. **多 Agent 分工不重叠**：每个会话负责独立模块或子任务；同一道题或相同的提示词不要重复派发，重复任务不计入通过奖励。
3. **不压缩上下文、不中途换模型**：关闭客户端自动压缩，也不要手动 /compact；同一会话不要切到非本站模型继续开发。
4. **用官方编程客户端接入**：Codex CLI 等；`config.toml` 顶层设置 `approvals_reviewer = "user"`，停用 `codex-auto-review`；`[model_providers.pirten]` 保持 `supports_websockets = true`。
5. **保护密钥、凭据和私有代码**：提示词、命令行输出、日志、单元测试中不要出现真实 API Key、Token、PEM 私钥、个人敏感信息、公司私仓或客户保密代码；只用隔离启动脚本开放项目目录。
6. **提前交接，别误点撤回**：接近 78~80 轮或上下文接近 180K~200K tokens 时，先写好 `HANDOFF.md` 再开新会话，避免 100 次调用上限；在「我的质量」页，已通过或待定的会话一旦撤回会直接拉低通过率，绝不主动中止/撤回。
