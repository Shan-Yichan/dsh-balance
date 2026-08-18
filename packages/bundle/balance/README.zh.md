# @yc-ai/dsh-balance

[English](README.md) | 中文

这是由社区维护的 DeepSeek Harness 插件，发布在 `@yc-ai` npm scope 下，并非 DeepSeek 官方 package。

DeepSeek 账户余额能力，以可安装的 profile bundle 形态分发：来自 [`@yc-ai/dsh-llm-balance`](../../llm/llm-balance) 的 `ctx.balance` 服务与 `/balance` 人机命令，加上来自 [`@yc-ai/dsh-client-ui-balance`](../../client/ui-balance) 的侧边栏余额小组件。bundle 通过 `balance/fetch` Typert Remote 挂载两行，因此无需核心 apiproxy 条目——堆叠了本 bundle 的 profile 即可获得完整能力。

## 安装

在已经带有 Typert Remote 客户端（`ctx.remote.$mount`）的现成 `dsh` 上，把三个打包好的 tarball 加进 web profile——先加两个实现包，再加本 bundle，这样 pnpm 会从本地文件解析 bundle 被改写后的依赖，而不是去 registry 找：

```sh
dsh plugin --profile web add ./yc-ai-dsh-llm-balance-<version>.tgz
dsh plugin --profile web add ./yc-ai-dsh-client-ui-balance-<version>.tgz
dsh plugin --profile web add ./yc-ai-dsh-balance-<version>.tgz
```

重启 `dsh --profile web` 并强制刷新浏览器。侧边栏底部出现余额操作项，任意会话可用 `/balance`。余额跟随 profile 自身的 `llm-deepseek` 端点与 key 配置。核心 api-remotes 装配不需要打过补丁的重建。

在本仓库里，把 bundle 列入 profile 的 `dsh.profile.bundles` 再 `pnpm install` 效果相同：

```json
{
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@yc-ai/dsh-balance"
      ]
    }
  }
}
```

## Model Experience

None, as this package is a static patch-list carrier; it mounts rows whose owning packages register no prompt, message, schema, stream, or tool result.

#### KV Cache effect

bundle 不挂载任何模型请求，因此不贡献请求 token，也永远不会使任何 provider 缓存复用失效。

## Known Limitations and Deferred Work

- **每次安装需显式加 profile 一步** — 想要余额能力的 profile 必须显式列出本 bundle；base 不再默认携带。
