# @yc-ai/dsh-llm-balance

[English](README.md) | 中文

这是由社区维护的 DeepSeek Harness 插件，发布在 `@yc-ai` npm scope 下，并非 DeepSeek 官方 package。

DeepSeek 账户余额展示能力：`ctx.balance` 服务调用 `GET {baseURL}/user/balance`，`/balance` 人机命令把快照渲染为文本。端点与凭据解析跟随 `deepseek-official` provider 自身的接缝——先读同一个 `llm-deepseek` 设置段，再回退 `$DEEPSEEK_BASE_URL`，最后回退官方端点——因此部署在自定义网关后面的部署看到的是自己网关的余额。

## Config

```yaml
- id: llm-balance
  name: '@yc-ai/dsh-llm-balance'
  config:
    apiKeyEnv: DEEPSEEK_API_KEY
    baseURL: https://api.deepseek.com
```

两个字段都可选；每次解析先回退到已组合的 `llm-deepseek` 段，因此用户配置的 provider 端点无需重复声明即可生效。没有凭据接缝时，key 从启动环境解析。

## Service

`ctx.balance.fetch(signal?)` 返回规范化 `BalanceSnapshot`（`isAvailable` + 每种币别的 `totalBalance`/`grantedBalance`/`toppedUpBalance`）。失败抛出 `LlmError`，错误码为 `MISSING_CREDENTIAL`、`TRANSPORT`、`AUTH`、`INVALID_RESPONSE` 或其他 HTTP 状态的 `httpErrorCode` 映射。连接与凭据事实每次调用重新解析，key 或端点变更无需重启即可生效。

`BalanceService` 扩展 `TypertRemoteService`，`fetch` 携带 `@Remote` 标记，因此本包也会交付生成的 `balance/fetch` Remote（导出 `./remote`、`./types` 与 `./typert`）。浏览器客户端通过 api-remotes 客户端装配调用 `ctx.remote.balance.fetch()`，不涉及核心 apiproxy RPC 条目。业务失败会折叠为 carrier 的 `internal` code，并保留服务自身的消息文本。

`/balance` 命令仅在组合了命令注册表（`ctx.commands`）时注册，返回格式化快照或失败消息。

## Model Experience

None, as this package touches no prompt, message, schema, stream, or tool result; the balance is fetched for a human command or the web widget, never placed in a model request.

#### KV Cache effect

余额获取完全不发起模型请求，因此不贡献任何请求 token，也永远不会使任何 provider 缓存复用失效。

## Known Limitations and Deferred Work

- **单一 provider 族** — 服务只讲 DeepSeek `user/balance` wire 格式，继承 `deepseek-official` 的端点/key 配置。其他 provider 的余额面需要自己的适配器；目前没有多 provider 余额接缝。
- **无自动轮询** — Web 小组件在挂载与点击时刷新；后台不会轮询余额端点。需要固定节奏的部署应自行加调度消费者。
