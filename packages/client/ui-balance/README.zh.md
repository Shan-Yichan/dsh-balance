# @yc-ai/dsh-client-ui-balance

[English](README.md) | 中文

这是由社区维护的 DeepSeek Harness 插件，发布在 `@yc-ai` npm scope 下，并非 DeepSeek 官方 package。

dsh Web GUI 的侧边栏余额操作项：在侧边栏底部（`sidebar.footer.action`）以一个紧凑的、宽度随内容走的金额小胶囊显示 DeepSeek 账户余额——没有图标，只占自身文本宽度，不会挤压同一行的其他底部 UI——点击即可刷新。折叠后的 56px rail 窄栏放不下金额文本，胶囊在窄栏下隐藏。数据走 `balance/fetch` Typert Remote；本插件自行把生成的 `@yc-ai/dsh-llm-balance/remote` 贡献挂到 `ctx.remote` 上，因此把可选的余额 bundle 叠进 profile 时，不需要核心 api-remotes 装配列出该命名空间。小组件除本地请求生命周期外不持有任何状态。

当 provider 报告余额不足以调用 API 时，金额文本变为警告色；标签区分缺失 API Key（`MISSING_CREDENTIAL`）与瞬时失败。刷新进行中胶囊保持既有文本（禁用、轻微变暗），宽度不会跳动。

`./client` export 是交给 DSH 浏览器 `__ModuleLoader__` 执行的 CommonJS 形态 factory artifact，并不是普通 Node.js CommonJS 入口。package 本身仍是 ESM；consumer 应让 DSH loader 执行这个浏览器 artifact。

## Model Experience

None, as this package renders the host-computed `balance/fetch` value for a human and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

小组件不发起任何模型请求，因此不贡献请求 token，也永远不会使任何 provider 缓存复用失效。

## Known Limitations and Deferred Work

- **底部仅显示总额** — 操作项按币种显示总余额；赠额与充值拆分不在 Web UI 中呈现（`/balance` 命令文本携带它们）。明细弹层是未来的可能增强。
- **无自动轮询** — 在挂载与点击时刷新；后台不会轮询余额端点。
